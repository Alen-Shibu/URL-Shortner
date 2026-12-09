import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import { nanoid } from 'nanoid'
import ClickEvent from '../models/clickEvent.js'

const redisMock = vi.hoisted(() => ({
    status: 'ready',
    values: new Map()
}))
const analyticsQueueMock = vi.hoisted(() => ({ jobs: [] }))

vi.mock('../config/redis.js', () => ({
    cacheTtlSeconds: 300,
    redisClient: {
        get: async (key) => redisMock.values.get(key) ?? null,
        del: async (...keys) => keys.reduce((deleted, key) => deleted + Number(redisMock.values.delete(key)), 0),
        eval: async (script, _numberOfKeys, cacheKey, versionKey, ...args) => {
            if (script.includes("redis.call('INCR'")) {
                redisMock.values.set(versionKey, String(Number(redisMock.values.get(versionKey) || 0) + 1))
                return Number(redisMock.values.delete(cacheKey))
            }

            const expectedVersion = args[0]
            if (String(redisMock.values.get(versionKey) || '0') !== expectedVersion) return 0
            redisMock.values.set(cacheKey, args[1])
            return 'OK'
        },
        scanStream: () => ({ async *[Symbol.asyncIterator]() { yield [] } }),
        on: () => {},
        get status() { return redisMock.status }
    }
}))

vi.mock('../queues/clickAnalyticsQueue.js', () => ({
    enqueueClickAnalytics: async (event) => {
        analyticsQueueMock.jobs.push(event)
        return { id: event.eventId }
    }
}))

import app from '../app.js'
import Url from '../models/Url.js'

// Mock NanoID so we can deliberately test ID collisions.
vi.mock('nanoid', () => ({
    nanoid: vi.fn()
}))

describe('URL Shortener API', () => {

    beforeAll(async () => {
        const testUri = process.env.MONGO_TEST_URI

        if (!testUri || !testUri.includes('/urlshortener_test')) {
            throw new Error('MONGO_TEST_URI must point to urlshortener_test')
        }

        await mongoose.connect(testUri)
    })

    beforeEach(async () => {
        // Remove test records and click events before each test - or else they could ya know prev one will affect this one
        await Url.deleteMany({})
        await ClickEvent.deleteMany({})
        redisMock.status = 'ready'
        redisMock.values.clear()
        analyticsQueueMock.jobs.length = 0

        nanoid.mockReset()
        nanoid.mockReturnValue('test123')
    })

    afterAll(async () => {
        await mongoose.disconnect()
    })

    it('creates a short URL from a valid URL', async () => {
        const response = await request(app)
            .post('/shorten')
            .send({ originalUrl: 'https://www.google.com' })

        expect(response.status).toBe(200)
        expect(response.body.shortId).toBe('test123')
        expect(response.body.shortUrl).toBe(
            `${process.env.BASE_URL}/test123`
        )

        const savedUrl = await Url.findOne({ shortId: 'test123' })
        expect(savedUrl.originalUrl).toBe('https://www.google.com')
    })

    it('rejects a request without a URL', async () => {
        const response = await request(app)
            .post('/shorten')
            .send({})

        expect(response.status).toBe(400)
        expect(response.body.error).toBe('Please provide a URL')
    })

    it('rejects a malformed URL', async () => {
        const response = await request(app)
            .post('/shorten')
            .send({ originalUrl: 'not-a-valid-url' })

        expect(response.status).toBe(400)
        expect(response.body.error).toBe('Please enter a valid URL')
    })

    it('rejects protocols other than HTTP and HTTPS', async () => {
        const response = await request(app)
            .post('/shorten')
            .send({ originalUrl: 'ftp://example.com' })

        expect(response.status).toBe(400)
        expect(response.body.error).toBe(
            'Please enter a valid HTTP or HTTPS URL'
        )
    })

    it('retries when a generated short ID already exists', async () => {
        await Url.create({
            originalUrl: 'https://existing.com',
            shortId: 'collide'
        })

        nanoid
            .mockReturnValueOnce('collide')
            .mockReturnValueOnce('freshid')

        const response = await request(app)
            .post('/shorten')
            .send({ originalUrl: 'https://newsite.com' })

        expect(response.status).toBe(200)
        expect(response.body.shortId).toBe('freshid')

        const savedUrl = await Url.findOne({ shortId: 'freshid' })
        expect(savedUrl.originalUrl).toBe('https://newsite.com')
    })

    it('redirects to the original URL', async () => {
        await Url.create({
            originalUrl: 'https://www.google.com',
            shortId: 'click12'
        })

        const response = await request(app).get('/click12')

        expect(response.status).toBe(302)
        expect(response.headers.location).toBe('https://www.google.com')
    })

    it('serves a cache hit without querying MongoDB for the destination', async () => {
        await Url.create({ originalUrl: 'https://destination.test', shortId: 'cache12' })
        await request(app).get('/cache12')

        const findOne = vi.spyOn(Url, 'findOne')
        const findOneAndUpdate = vi.spyOn(Url, 'findOneAndUpdate')
        const response = await request(app).get('/cache12')

        expect(response.status).toBe(302)
        expect(response.headers.location).toBe('https://destination.test')
        expect(findOne).not.toHaveBeenCalled()
        expect(findOneAndUpdate).not.toHaveBeenCalled()
        findOne.mockRestore()
        findOneAndUpdate.mockRestore()
        const savedUrl = await Url.findOne({ shortId: 'cache12' })
        expect(savedUrl.clicks).toBe(2)
    })

    it('caches a MongoDB result after a cache miss', async () => {
        await Url.create({ originalUrl: 'https://destination.test', shortId: 'miss123' })

        const response = await request(app).get('/miss123')

        expect(response.status).toBe(302)
        expect(redisMock.values.has('url:v1:miss123')).toBe(true)
    })

    it('invalidates the cached destination after an edit', async () => {
        await Url.create({ originalUrl: 'https://old.test', shortId: 'edit123' })
        await request(app).get('/edit123')

        await Url.findOneAndUpdate({ shortId: 'edit123' }, { $set: { originalUrl: 'https://new.test' } })

        expect(redisMock.values.has('url:v1:edit123')).toBe(false)
        const response = await request(app).get('/edit123')
        expect(response.headers.location).toBe('https://new.test')
    })

    it('invalidates the cached destination after deletion', async () => {
        await Url.create({ originalUrl: 'https://destination.test', shortId: 'delete1' })
        await request(app).get('/delete1')

        await Url.deleteOne({ shortId: 'delete1' })

        expect(redisMock.values.has('url:v1:delete1')).toBe(false)
        const response = await request(app).get('/delete1')
        expect(response.status).toBe(404)
    })

    it('invalidates and stops redirecting a deactivated URL', async () => {
        await Url.create({ originalUrl: 'https://destination.test', shortId: 'inactive1' })
        await request(app).get('/inactive1')

        await Url.findOneAndUpdate({ shortId: 'inactive1' }, { $set: { isActive: false } })

        expect(redisMock.values.has('url:v1:inactive1')).toBe(false)
        const response = await request(app).get('/inactive1')
        expect(response.status).toBe(410)
        expect(response.body.error).toBe('This short link is inactive')
    })

    it('keeps Phase 3 analytics available with cached redirects', async () => {
        await Url.create({ originalUrl: 'https://destination.test', shortId: 'analytic1' })
        await request(app).get('/analytic1')
        await request(app).get('/analytic1')

        const response = await request(app).get('/analytic1/analytics')
        expect(response.status).toBe(200)
        expect(response.body.totalClicks).toBe(2)
    })

    it('returns 404 for a nonexistent short ID', async () => {
        const response = await request(app).get('/unknown')

        expect(response.status).toBe(404)
        expect(response.body.error).toBe('URL not found')
    })


    it('records clicks and click events correctly under concurrent redirects', async () => {
        await Url.create({
            originalUrl: 'https://www.google.com',
            shortId: 'click12',
            clicks: 0
        })

        const numberOfRequests = 20

        const responses = await Promise.all(
            Array.from(
                { length: numberOfRequests },
                () => request(app).get('/click12')
            )
        )

        expect(responses.every(response => response.status === 302)).toBe(true)

        // Verify aggregate click counter
        const savedUrl = await Url.findOne({ shortId: 'click12' })

        expect(savedUrl.clicks).toBe(numberOfRequests)

        // Redirect requests enqueue events; MongoDB persistence is handled by the worker.
        expect(analyticsQueueMock.jobs).toHaveLength(numberOfRequests)
        expect(new Set(analyticsQueueMock.jobs.map((event) => event.eventId)).size).toBe(numberOfRequests)
        expect(analyticsQueueMock.jobs[0]).toMatchObject({
            urlId: String(savedUrl._id),
            browser: expect.any(String),
            device: expect.any(String),
            countryCode: null
        })
        expect(await ClickEvent.countDocuments({ urlId: savedUrl._id })).toBe(0)
    })

    it('returns 410 for an expired URL without incrementing clicks', async () => {
    await Url.create({
        originalUrl: 'https://www.google.com',
        shortId: 'expired1',
        clicks: 0,
        expiresAt: new Date(Date.now() - 1000)
    });

    redisMock.values.set('url:v1:expired1', JSON.stringify({
        id: 'unused',
        originalUrl: 'https://stale.test',
        expiresAt: new Date(Date.now() - 1000).toISOString()
    }));

    const response = await request(app).get('/expired1');

    expect(response.status).toBe(410);
    expect(response.body.error).toBe('This short link has expired');

    const savedUrl = await Url.findOne({ shortId: 'expired1' });
    expect(savedUrl.clicks).toBe(0);
    expect(redisMock.values.has('url:v1:expired1')).toBe(false);
});

it('redirects successfully when the URL has not expired', async () => {
    await Url.create({
        originalUrl: 'https://www.google.com',
        shortId: 'future1',
        clicks: 0,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });

    const response = await request(app).get('/future1');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('https://www.google.com');

    const savedUrl = await Url.findOne({ shortId: 'future1' });
    expect(savedUrl.clicks).toBe(1);
});

it('falls back to MongoDB when Redis is unavailable', async () => {
    await Url.create({ originalUrl: 'https://destination.test', shortId: 'offline1' })
    redisMock.status = 'end'

    const response = await request(app).get('/offline1')

    expect(response.status).toBe(302)
    expect(response.headers.location).toBe('https://destination.test')
});
})

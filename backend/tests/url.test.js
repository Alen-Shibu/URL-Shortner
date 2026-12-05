import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import { nanoid } from 'nanoid'
import ClickEvent from '../models/clickEvent.js'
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

        // Verify individual click events
        const eventCount = await ClickEvent.countDocuments({
            urlId: savedUrl._id
        })

        expect(eventCount).toBe(numberOfRequests)
    })

    it('returns 410 for an expired URL without incrementing clicks', async () => {
    await Url.create({
        originalUrl: 'https://www.google.com',
        shortId: 'expired1',
        clicks: 0,
        expiresAt: new Date(Date.now() - 1000)
    });

    const response = await request(app).get('/expired1');

    expect(response.status).toBe(410);
    expect(response.body.error).toBe('This short link has expired');

    const savedUrl = await Url.findOne({ shortId: 'expired1' });
    expect(savedUrl.clicks).toBe(0);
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
})

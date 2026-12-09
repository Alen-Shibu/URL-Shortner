import { beforeEach, describe, expect, it, vi } from 'vitest'

const redisMock = vi.hoisted(() => ({
    status: 'ready',
    values: new Map(),
    ttls: new Map(),
    invalidateBetweenGetAndSet: false
}))

vi.mock('../config/redis.js', () => ({
    cacheTtlSeconds: 60,
    redisClient: {
        get: async (key) => {
            const value = redisMock.values.get(key) ?? null
            if (key.startsWith('url:v1:version:') && redisMock.invalidateBetweenGetAndSet) {
                redisMock.invalidateBetweenGetAndSet = false
                redisMock.values.set(key, String(Number(value || 0) + 1))
            }
            return value
        },
        del: async (...keys) => keys.reduce((deleted, key) => deleted + Number(redisMock.values.delete(key)), 0),
        eval: async (script, _numberOfKeys, key, generationKey, ...args) => {
            if (script.includes("redis.call('INCR'")) {
                redisMock.values.set(generationKey, String(Number(redisMock.values.get(generationKey) || 0) + 1))
                return Number(redisMock.values.delete(key))
            }

            if (String(redisMock.values.get(generationKey) || '0') !== args[0]) return 0
            redisMock.values.set(key, args[1])
            redisMock.ttls.set(key, Number(args[2]))
            return 'OK'
        },
        scanStream: () => ({ async *[Symbol.asyncIterator]() { yield [] } }),
        on: () => {},
        get status() { return redisMock.status }
    }
}))

const { cacheUrl, getCachedUrl, invalidateUrlCache } = await import('../services/urlCache.js')

describe('URL Redis cache', () => {
    beforeEach(() => {
        redisMock.status = 'ready'
        redisMock.values.clear()
        redisMock.ttls.clear()
        redisMock.invalidateBetweenGetAndSet = false
    })

    it('stores and retrieves URL destination metadata', async () => {
        const url = { _id: 'mongo-id', originalUrl: 'https://destination.test' }

        expect(await cacheUrl('short1', url)).toBe(true)
        await expect(getCachedUrl('short1')).resolves.toEqual({
            available: true,
            value: { id: 'mongo-id', originalUrl: 'https://destination.test', expiresAt: null }
        })
    })

    it('caps a cached entry TTL at the URL expiration', async () => {
        const expiration = new Date(Date.now() + 5000)

        await cacheUrl('short2', { _id: 'mongo-id', originalUrl: 'https://destination.test' }, expiration)

        expect(redisMock.ttls.get('url:v1:short2')).toBeLessThanOrEqual(5)
        expect(redisMock.ttls.get('url:v1:short2')).toBeGreaterThan(0)
    })

    it('invalidates an entry and blocks a stale in-flight cache write', async () => {
        redisMock.values.set('url:v1:short3', JSON.stringify({ originalUrl: 'https://old.test' }))
        redisMock.invalidateBetweenGetAndSet = true

        expect(await cacheUrl('short3', { _id: 'mongo-id', originalUrl: 'https://stale.test' })).toBe(false)
        await invalidateUrlCache('short3')

        await expect(getCachedUrl('short3')).resolves.toEqual({ available: true, value: null })
    })

    it('reports Redis unavailable so callers can fall back to MongoDB', async () => {
        redisMock.status = 'end'

        await expect(getCachedUrl('short4')).resolves.toEqual({ available: false, value: null })
        expect(await cacheUrl('short4', { _id: 'mongo-id', originalUrl: 'https://destination.test' })).toBe(false)
        await expect(invalidateUrlCache('short4')).rejects.toThrow('Redis cache is unavailable')
    })
})

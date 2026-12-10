import { describe, expect, it } from 'vitest'
import { loadConfig } from '../config/env.js'
import { getUrlCreationRateLimit } from '../config/urlCreationRateLimit.js'

const baseEnvironment = {
    NODE_ENV: 'production',
    MONGO_URI: 'mongodb://user:pass@mongo:27017/urlshortener?authSource=admin',
    BASE_URL: 'https://short.example/',
    FRONTEND_URL: 'https://app.example',
    REDIS_URL: 'rediss://cache.example:6380',
    REDIS_CACHE_TTL_SECONDS: '300',
    PORT: '5000'
}

describe('production environment validation', () => {
    it('loads valid production settings without changing public URL paths', () => {
        const config = loadConfig(baseEnvironment)

        expect(config.nodeEnv).toBe('production')
        expect(config.port).toBe(5000)
        expect(config.baseUrl).toBe('https://short.example')
        expect(config.frontendOrigins).toEqual(['https://app.example'])
    })

    it('reports missing required settings without printing configured values', () => {
        expect(() => loadConfig({ NODE_ENV: 'production' }))
            .toThrow(/MONGO_URI is required.*BASE_URL is required.*FRONTEND_URL is required/)
    })

    it('rejects insecure public production URLs', () => {
        expect(() => loadConfig({
            ...baseEnvironment,
            BASE_URL: 'http://short.example',
            FRONTEND_URL: 'http://app.example'
        })).toThrow(/must use HTTPS in production/)
    })

    it('allows HTTP for local development URLs', () => {
        const config = loadConfig({
            MONGO_URI: 'mongodb://localhost:27017/urlshortener',
            BASE_URL: 'http://localhost:5000',
            FRONTEND_URL: 'http://localhost:5173'
        })

        expect(config.nodeEnv).toBe('development')
    })

    it('rejects unsupported log levels', () => {
        expect(() => loadConfig({ ...baseEnvironment, LOG_LEVEL: 'verbose' }))
            .toThrow('LOG_LEVEL must be debug, info, warn, or error')
    })
})
const performanceEnvironment = {
    NODE_ENV: 'development',
    MONGO_URI: 'mongodb://perfuser:perfredis123@mongo:27017/urlshortener_perf?authSource=admin',
    BASE_URL: 'http://localhost:5000',
    FRONTEND_URL: 'http://localhost:8080',
    REDIS_URL: 'redis://:perfredis123@redis:6379',
    PERFORMANCE_TEST_MODE: 'true',
    PERFORMANCE_TEST_RATE_LIMIT: '1000000'
}

describe('local performance test safeguards', () => {
    it('accepts only the dedicated local Compose services and database', () => {
        const config = loadConfig(performanceEnvironment)
        expect(config.performanceTestMode).toBe(true)
    })

    it('rejects benchmark mode in production', () => {
        expect(() => loadConfig({
            ...performanceEnvironment,
            NODE_ENV: 'production'
        })).toThrow(/PERFORMANCE_TEST_MODE is allowed only in development/)
    })

    it('rejects a non-local MongoDB host or another database', () => {
        expect(() => loadConfig({
            ...performanceEnvironment,
            MONGO_URI: 'mongodb+srv://db.example.test/urlshortener_perf'
        })).toThrow(/requires the local mongo service and urlshortener_perf database/)

        expect(() => loadConfig({
            ...performanceEnvironment,
            MONGO_URI: 'mongodb://mongo:27017/production'
        })).toThrow(/requires the local mongo service and urlshortener_perf database/)
    })

    it('rejects a non-local Redis service', () => {
        expect(() => loadConfig({
            ...performanceEnvironment,
            REDIS_URL: 'rediss://redis.example.test:6380'
        })).toThrow(/requires the local redis service/)
    })

    it('keeps the production creation limit at 10 despite benchmark variables', () => {
        expect(getUrlCreationRateLimit({
            NODE_ENV: 'production',
            PERFORMANCE_TEST_MODE: 'true',
            PERFORMANCE_TEST_RATE_LIMIT: '1000000'
        })).toBe(10)
    })

    it('uses the high limit only when explicitly enabled outside production', () => {
        expect(getUrlCreationRateLimit(performanceEnvironment)).toBe(1000000)
        expect(getUrlCreationRateLimit({ NODE_ENV: 'development' })).toBe(10)
    })
})

import { describe, expect, it } from 'vitest'
import { loadConfig } from '../config/env.js'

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

import { describe, expect, it } from 'vitest'
import { isSafeTestDatabaseUri } from './testDatabase.js'

describe('test database URI safety', () => {
    it.each([
        'mongodb://localhost:27017/urlshortener_test',
        'mongodb://127.0.0.1:27017/urlshortener_test?authSource=admin'
    ])('allows a local test database URI: %s', (uri) => {
        expect(isSafeTestDatabaseUri(uri)).toBe(true)
    })

    it.each([
        'mongodb://example.com:27017/urlshortener_test',
        'mongodb://localhost:27017/urlshortener',
        'mongodb://localhost:27017/urlshortener_test_backup',
        'mongodb+srv://localhost/urlshortener_test',
        'not-a-mongodb-uri',
        '',
        undefined
    ])('rejects an unsafe test database URI: %s', (uri) => {
        expect(isSafeTestDatabaseUri(uri)).toBe(false)
    })
})
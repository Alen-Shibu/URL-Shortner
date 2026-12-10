export function isSafeTestDatabaseUri(uri) {
    if (!uri) return false

    try {
        const parsed = new URL(uri)
        const database = parsed.pathname.startsWith('/')
            ? decodeURIComponent(parsed.pathname.slice(1))
            : ''

        return parsed.protocol === 'mongodb:' &&
            ['localhost', '127.0.0.1'].includes(parsed.hostname) &&
            database === 'urlshortener_test'
    } catch {
        return false
    }
}
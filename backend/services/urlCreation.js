import { nanoid } from 'nanoid'
import Url from '../models/Url.js'

function parseExpiration(expiresAt) {
    if (expiresAt === undefined || expiresAt === null || expiresAt === '') {
        return { value: null }
    }

    const date = new Date(expiresAt)
    if (Number.isNaN(date.getTime())) {
        return { error: 'Invalid expiration date' }
    }
    if (date <= new Date()) {
        return { error: 'You really wanna make the link expire in the past?' }
    }
    return { value: date }
}

function parseCustomAlias(customAlias) {
    if (customAlias === undefined || customAlias === null) return { value: null }
    if (typeof customAlias !== 'string') return { error: 'Custom alias must be a string' }

    const alias = customAlias.trim()
    if (!alias) return { value: null }
    if (alias.length < 3 || alias.length > 30) {
        return { error: 'Custom alias must be between 3 and 30 characters' }
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(alias)) {
        return { error: 'Alias can only contain letters, numbers, hyphens and underscores' }
    }
    return { value: alias.toLowerCase() }
}

function validateOriginalUrl(originalUrl) {
    if (!originalUrl) return 'Please provide a URL'

    let parsedUrl
    try {
        parsedUrl = new URL(originalUrl)
    } catch {
        return 'Please enter a valid URL'
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return 'Please enter a valid HTTP or HTTPS URL'
    }
    return null
}

async function createWithAlias(originalUrl, shortId, expiresAt) {
    try {
        return await Url.create({ originalUrl, shortId, expiresAt })
    } catch (error) {
        if (error.code === 11000) {
            return { error: 'This custom alias is already taken', status: 409 }
        }
        throw error
    }
}

async function createWithGeneratedId(originalUrl, expiresAt) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const shortId = nanoid(7)

        try {
            return await Url.create({ originalUrl, shortId, expiresAt })
        } catch (error) {
            const shortIdCollision = error.code === 11000 && error.keyPattern?.shortId
            if (!shortIdCollision) throw error
        }
    }

    return { error: 'Could not generate a unique short ID. Please try again.', status: 503 }
}

// Returns either the saved URL or a small { error, status } response object.
export async function createShortUrl({ originalUrl, customAlias, expiresAt }) {
    if (!originalUrl) return { error: 'Please provide a URL', status: 400 }

    const expiration = parseExpiration(expiresAt)
    if (expiration.error) return { error: expiration.error, status: 400 }

    const alias = parseCustomAlias(customAlias)
    if (alias.error) return { error: alias.error, status: 400 }

    const urlError = validateOriginalUrl(originalUrl)
    if (urlError) return { error: urlError, status: 400 }

    if (alias.value) {
        return createWithAlias(originalUrl, alias.value, expiration.value)
    }
    return createWithGeneratedId(originalUrl, expiration.value)
}

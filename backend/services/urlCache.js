import { cacheTtlSeconds, redisClient } from '../config/redis.js';
import { logger, safeErrorFields } from '../utils/logger.js';

const KEY_PREFIX = 'url:v1:';
const VERSION_TTL_SECONDS = 86400;
// Allows controlled cache-off benchmarks while keeping the shared Redis
// connection (and BullMQ analytics queue) available.
const cacheEnabled = process.env.REDIRECT_CACHE_ENABLED !== 'false';
let cacheReady = redisClient?.status === 'ready';
let readyWork = Promise.resolve();

const cacheKey = (shortId) => `${KEY_PREFIX}${shortId}`;
const versionKey = (shortId) => `${KEY_PREFIX}version:${shortId}`;

async function clearUrlCache() {
    if (!redisClient || redisClient.status !== 'ready') return;

    const keys = [];
    const stream = redisClient.scanStream({ match: `${KEY_PREFIX}*`, count: 100 });

    for await (const batch of stream) keys.push(...batch);
    if (keys.length) await redisClient.del(...keys);
}

if (redisClient) {
    redisClient.on('ready', () => {
        cacheReady = false;
        readyWork = clearUrlCache()
            .then(() => { cacheReady = true; })
            .catch((error) => {
                logger.error('Could not clear URL cache after Redis reconnect', safeErrorFields(error));
            });
    });

    for (const event of ['close', 'end', 'reconnecting']) {
        redisClient.on(event, () => { cacheReady = false; });
    }
}

async function getReadyClient() {
    if (!redisClient || redisClient.status !== 'ready' || !cacheReady) return null;
    await readyWork;
    return cacheReady && redisClient.status === 'ready' ? redisClient : null;
}

export async function getCachedUrl(shortId) {
    if (!cacheEnabled) return { available: false, value: null };
    const client = await getReadyClient();
    if (!client) return { available: false, value: null };

    try {
        const raw = await client.get(cacheKey(shortId));
        if (!raw) return { available: true, value: null };

        try {
            return { available: true, value: JSON.parse(raw) };
        } catch {
            await client.del(cacheKey(shortId));
            return { available: true, value: null };
        }
    } catch (error) {
        logger.warn('Redis cache read failed; using MongoDB', safeErrorFields(error));
        return { available: false, value: null };
    }
}

export async function cacheUrl(shortId, url, expiresAt = null) {
    if (!cacheEnabled) return false;
    const client = await getReadyClient();
    if (!client) return false;

    let ttl = cacheTtlSeconds;
    if (expiresAt) {
        ttl = Math.min(ttl, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
    }
    if (ttl <= 0) return false;

    const value = JSON.stringify({
        id: String(url._id),
        originalUrl: url.originalUrl,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null
    });

    try {
        const version = await client.get(versionKey(shortId)) || '0';
        const result = await client.eval(
            "if (redis.call('GET', KEYS[2]) or '0') == ARGV[1] then return redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]) else return 0 end",
            2,
            cacheKey(shortId),
            versionKey(shortId),
            version,
            value,
            String(ttl)
        );
        return result === 'OK';
    } catch (error) {
        logger.warn('Redis cache write failed', safeErrorFields(error));
        return false;
    }
}

export async function invalidateUrlCache(shortId) {
    if (!shortId) return;
    const client = await getReadyClient();
    if (!client) throw new Error('Redis cache is unavailable for invalidation');

    await client.eval(
        "redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], ARGV[1]); return redis.call('DEL', KEYS[1])",
        2,
        cacheKey(shortId),
        versionKey(shortId),
        String(VERSION_TTL_SECONDS)
    );
}

export function disableUrlCacheUntilReconnect() {
    cacheReady = false;
    if (!redisClient || redisClient.status !== 'ready') return;

    redisClient.disconnect();
    void redisClient.connect().catch((error) => {
        logger.error('Could not reconnect Redis after invalidation failure', safeErrorFields(error));
    });
}

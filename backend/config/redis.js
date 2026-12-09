import Redis from 'ioredis';
import { logger, safeErrorFields } from '../utils/logger.js';

export const redisUrl = process.env.REDIS_URL;
const configuredTtl = Number.parseInt(process.env.REDIS_CACHE_TTL_SECONDS || '300', 10);

export const cacheTtlSeconds = Number.isFinite(configuredTtl) && configuredTtl > 0
    ? configuredTtl
    : 300;

export const redisClient = redisUrl
    ? new Redis(redisUrl, {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        retryStrategy: (attempt) => Math.min(attempt * 500, 2000)
    })
    : null;

if (redisClient) {
    redisClient.on('error', (error) => {
        logger.error('Redis connection error', safeErrorFields(error));
    });
}

export async function connectRedis() {
    if (!redisClient || redisClient.status === 'ready') return;

    try {
        await redisClient.connect();
    } catch (error) {
        logger.warn('Redis unavailable; cache and queue fallback paths remain active', safeErrorFields(error));
    }
}

export async function disconnectRedis() {
    if (!redisClient || redisClient.status === 'end') return;
    if (redisClient.status !== 'ready') {
        redisClient.disconnect();
        return;
    }

    try {
        await redisClient.quit();
    } catch (error) {
        logger.warn('Could not close Redis connection cleanly', safeErrorFields(error));
        redisClient.disconnect();
    }
}

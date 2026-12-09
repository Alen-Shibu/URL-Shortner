import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { redisUrl } from '../config/redis.js';
import { logger, safeErrorFields } from '../utils/logger.js';

export const CLICK_ANALYTICS_QUEUE = 'click-analytics';

const defaultJobOptions = {
    attempts: 5,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 86400, count: 1000 },
    removeOnFail: { age: 604800, count: 5000 }
};
const ENQUEUE_TIMEOUT_MS = 2000;

let queue;
let connection;

function getQueue() {
    if (!redisUrl) throw new Error('REDIS_URL is not configured for click analytics');

    if (!queue) {
        connection = new Redis(redisUrl, {
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
            connectTimeout: 1500,
            retryStrategy: (attempt) => Math.min(attempt * 500, 2000)
        });
        connection.on('error', (error) => {
            logger.error('Click analytics queue Redis error', safeErrorFields(error));
        });

        queue = new Queue(CLICK_ANALYTICS_QUEUE, {
            connection,
            defaultJobOptions
        });
        queue.on('error', (error) => {
            logger.error('Click analytics queue error', safeErrorFields(error));
        });
    }

    return queue;
}

export async function enqueueClickAnalytics(event) {
    let timeout;
    try {
        return await Promise.race([
            getQueue().add('persist-click-event', event, { jobId: event.eventId }),
            new Promise((_, reject) => {
                timeout = setTimeout(() => reject(new Error('Click analytics queue submission timed out')), ENQUEUE_TIMEOUT_MS);
            })
        ]);
    } finally {
        clearTimeout(timeout);
    }
}

export async function closeClickAnalyticsQueue() {
    if (queue) {
        await queue.close();
        queue = undefined;
    }

    if (connection && connection.status !== 'end') {
        try {
            await connection.quit();
        } catch {
            connection.disconnect();
        }
    }
    connection = undefined;
}

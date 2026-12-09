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

export async function getClickAnalyticsQueueMetrics({ since = null } = {}) {
    try {
        const activeQueue = getQueue();
        const counts = await activeQueue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed');
        const retainedCompletedJobs = await activeQueue.getJobs(['completed'], 0, 999, false);
        const retainedFailedJobs = await activeQueue.getJobs(['failed'], 0, 999, false);
        const completedJobs = since === null
            ? retainedCompletedJobs
            : retainedCompletedJobs.filter((job) => job.timestamp >= since);
        const failedJobs = since === null
            ? retainedFailedJobs
            : retainedFailedJobs.filter((job) => job.timestamp >= since);
        const completedDurations = completedJobs
            .filter((job) => Number.isFinite(job.finishedOn) && Number.isFinite(job.timestamp))
            .map((job) => Math.max(0, job.finishedOn - job.timestamp))
            .sort((a, b) => a - b);
        const percentile = (rank) => completedDurations.length
            ? completedDurations[Math.ceil(completedDurations.length * rank) - 1]
            : null;

        return {
            available: true,
            waiting: counts.waiting || 0,
            active: counts.active || 0,
            delayed: counts.delayed || 0,
            failed: counts.failed || 0,
            completed: counts.completed || 0,
            sampledRetriedJobs: [...completedJobs, ...failedJobs]
                .filter((job) => job.attemptsMade > 1).length,
            sampledCompletedJobs: completedDurations.length,
            averageEnqueueToPersistenceMs: completedDurations.length
                ? completedDurations.reduce((sum, duration) => sum + duration, 0) / completedDurations.length
                : null,
            p95EnqueueToPersistenceMs: percentile(0.95),
            p99EnqueueToPersistenceMs: percentile(0.99)
        };
    } catch {
        return { available: false };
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

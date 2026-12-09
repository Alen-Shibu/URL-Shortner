import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { redisUrl } from '../config/redis.js';
import { CLICK_ANALYTICS_QUEUE } from '../queues/clickAnalyticsQueue.js';
import { processClickAnalyticsJob } from '../services/clickAnalytics.js';
import { recordAnalyticsJob } from '../services/redirectMetrics.js';
import { logger, safeErrorFields } from '../utils/logger.js';

let worker;
let workerStatus = 'not_started';

export function startClickAnalyticsWorker() {
    if (!redisUrl) {
        workerStatus = 'disabled';
        logger.warn('REDIS_URL is not configured; click analytics will use direct-write fallback');
        return null;
    }
    if (worker) return worker;

    let connection;
    try {
        connection = new Redis(redisUrl, {
            maxRetriesPerRequest: null,
            connectTimeout: 5000,
            retryStrategy: (attempt) => Math.min(attempt * 500, 2000)
        });

        worker = new Worker(CLICK_ANALYTICS_QUEUE, processClickAnalyticsJob, {
            connection,
            concurrency: 10
        });

        workerStatus = 'starting';
        worker.on('ready', () => {
            workerStatus = 'ready';
            logger.info('Click analytics worker is ready');
        });
        worker.on('error', (error) => {
            workerStatus = 'unavailable';
            logger.error('Click analytics worker error', safeErrorFields(error));
        });
        worker.on('failed', (job, error) => {
            recordAnalyticsJob(false);
            logger.error('Click analytics job failed', { jobId: job?.id || 'unknown', ...safeErrorFields(error) });
        });
    } catch (error) {
        workerStatus = 'unavailable';
        logger.error('Could not start click analytics worker; queue fallback remains active', safeErrorFields(error));
        connection?.disconnect();
        worker = undefined;
    }

    return worker;
}

export async function closeClickAnalyticsWorker() {
    if (!worker) {
        workerStatus = 'stopped';
        return;
    }
    const currentWorker = worker;
    worker = undefined;
    await currentWorker.close();
    workerStatus = 'stopped';
}

export function getClickAnalyticsWorkerStatus() {
    return workerStatus;
}

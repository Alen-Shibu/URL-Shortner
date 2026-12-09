import { redisClient } from '../config/redis.js';
import { getClickAnalyticsQueueMetrics } from '../queues/clickAnalyticsQueue.js';

const METRICS_KEY = 'metrics:v1:application';
const latencyBounds = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
const localMetrics = Object.create(null);
const pendingMetrics = Object.create(null);

function incrementLocal(field, amount) {
    localMetrics[field] = (localMetrics[field] || 0) + amount;
}

function keepPending(entries) {
    for (const [field, amount] of entries) {
        pendingMetrics[field] = (pendingMetrics[field] || 0) + amount;
    }
}

function increment(fields) {
    const entries = Object.entries(fields);
    for (const [field, amount] of entries) incrementLocal(field, amount);

    if (!redisClient || redisClient.status !== 'ready' || typeof redisClient.pipeline !== 'function') {
        keepPending(entries);
        return;
    }
    try {
        const pipeline = redisClient.pipeline();
        for (const [field, amount] of entries) pipeline.hincrby(METRICS_KEY, field, amount);
        void pipeline.exec().catch(() => keepPending(entries));
    } catch {
        keepPending(entries);
    }
}

function latencyBucket(durationMs) {
    const index = latencyBounds.findIndex((bound) => durationMs <= bound);
    return index < 0 ? latencyBounds.length : index;
}

function recordLatency(kind, durationMs) {
    const safeDuration = Math.max(0, Math.round(durationMs));
    const prefix = kind === 'http' ? 'http' : 'redirect';
    const fields = {
        [`${prefix}LatencyMsTotal`]: safeDuration,
        [`${prefix}LatencySamples`]: 1,
        [`${prefix}LatencyBucket${latencyBucket(safeDuration)}`]: 1
    };
    if (kind === 'http') fields.httpRequests = 1;
    increment(fields);
}

export function recordCacheResult(hit) {
    increment({ [hit ? 'cacheHits' : 'cacheMisses']: 1 });
}

export function recordRedirectAttempt() {
    increment({ redirectAttempts: 1 });
}

export function recordSuccessfulRedirect(latencyMs) {
    increment({ successfulRedirects: 1 });
    recordLatency('redirect', latencyMs);
}

export function recordFailedRedirect() {
    increment({ failedRedirects: 1 });
}

export function recordQueueSubmission(success) {
    increment({ [success ? 'analyticsEnqueued' : 'analyticsQueueSubmissionFailures']: 1 });
}

export function recordAnalyticsJob(success) {
    increment({ [success ? 'analyticsJobsProcessed' : 'analyticsJobFailures']: 1 });
}

export function recordApiError() {
    increment({ apiErrors: 1 });
}

export function recordHttpRequest(durationMs) {
    recordLatency('http', durationMs);
}

function readMetric(values, name) {
    return Number(values[name] || 0);
}

function percentile(values, prefix, sampleCount, rank) {
    if (!sampleCount) return null;
    const target = Math.ceil(sampleCount * rank);
    let seen = 0;

    for (let index = 0; index <= latencyBounds.length; index += 1) {
        seen += readMetric(values, `${prefix}LatencyBucket${index}`);
        if (seen >= target) return index === latencyBounds.length ? `>${latencyBounds.at(-1)} ms` : latencyBounds[index];
    }
    return null;
}

async function readMetrics() {
    if (redisClient?.status === 'ready' && typeof redisClient.hgetall === 'function') {
        try {
            const pending = Object.entries(pendingMetrics);
            if (pending.length && typeof redisClient.pipeline === 'function') {
                const pipeline = redisClient.pipeline();
                for (const [field, amount] of pending) pipeline.hincrby(METRICS_KEY, field, amount);
                await pipeline.exec();
                for (const [field, amount] of pending) {
                    pendingMetrics[field] -= amount;
                    if (!pendingMetrics[field]) delete pendingMetrics[field];
                }
            }

            const persisted = await redisClient.hgetall(METRICS_KEY);
            if (Object.keys(persisted).length) {
                const pendingRemainder = Object.entries(pendingMetrics);
                for (const [field, amount] of pendingRemainder) {
                    persisted[field] = String(Number(persisted[field] || 0) + amount);
                }
                return { values: persisted, source: pendingRemainder.length ? 'redis+memory' : 'redis' };
            }
            return {
                values: localMetrics,
                source: Object.keys(pendingMetrics).length ? 'memory' : 'redis'
            };
        } catch {
            // Redis is optional; report this process's counters while it is unavailable.
        }
    }
    return { values: localMetrics, source: 'memory' };
}

export async function getApplicationMetrics({ queueSince = null } = {}) {
    const { values, source } = await readMetrics();
    const clickAnalyticsQueue = process.env.ENABLE_BENCHMARK_QUEUE_METRICS === 'true'
        ? await getClickAnalyticsQueueMetrics({ since: queueSince })
        : { available: false, enabled: false };
    const cacheHits = readMetric(values, 'cacheHits');
    const cacheMisses = readMetric(values, 'cacheMisses');
    const cacheLookups = cacheHits + cacheMisses;
    const redirectLatencySamples = readMetric(values, 'redirectLatencySamples');
    const httpLatencySamples = readMetric(values, 'httpLatencySamples');

    return {
        source,
        clickAnalyticsQueue,
        redirectAttempts: readMetric(values, 'redirectAttempts'),
        totalRedirects: readMetric(values, 'successfulRedirects'),
        successfulRedirects: readMetric(values, 'successfulRedirects'),
        failedRedirects: readMetric(values, 'failedRedirects'),
        cacheHits,
        cacheMisses,
        cacheHitRatio: cacheLookups ? cacheHits / cacheLookups : null,
        analyticsEnqueued: readMetric(values, 'analyticsEnqueued'),
        analyticsQueueSubmissionFailures: readMetric(values, 'analyticsQueueSubmissionFailures'),
        analyticsJobsProcessed: readMetric(values, 'analyticsJobsProcessed'),
        analyticsJobFailures: readMetric(values, 'analyticsJobFailures'),
        apiErrors: readMetric(values, 'apiErrors'),
        httpRequests: readMetric(values, 'httpRequests'),
        averageHttpLatencyMs: httpLatencySamples
            ? readMetric(values, 'httpLatencyMsTotal') / httpLatencySamples
            : null,
        p95HttpLatencyMs: percentile(values, 'http', httpLatencySamples, 0.95),
        p99HttpLatencyMs: percentile(values, 'http', httpLatencySamples, 0.99),
        redirectLatencySampleCount: redirectLatencySamples,
        averageSuccessfulRedirectLatencyMs: redirectLatencySamples
            ? readMetric(values, 'redirectLatencyMsTotal') / redirectLatencySamples
            : null,
        p95SuccessfulRedirectLatencyMs: percentile(values, 'redirect', redirectLatencySamples, 0.95),
        p99SuccessfulRedirectLatencyMs: percentile(values, 'redirect', redirectLatencySamples, 0.99)
    };
}

export const getRedirectMetrics = getApplicationMetrics;

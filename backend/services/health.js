export function getReadiness({ mongoReady, redisStatus, workerStatus }) {
    const ready = Boolean(mongoReady);
    const degraded = ready && (redisStatus !== 'ready' || workerStatus !== 'ready');

    return {
        ready,
        status: !ready ? 'not_ready' : degraded ? 'degraded' : 'ready',
        dependencies: {
            mongodb: mongoReady ? 'ready' : 'unavailable',
            redis: redisStatus,
            clickAnalyticsWorker: workerStatus
        }
    };
}

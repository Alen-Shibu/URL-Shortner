import 'dotenv/config';

const validEnvironments = new Set(['development', 'test', 'production']);

function isLocalPerformanceMongoUri(uri) {
    try {
        const parsed = new URL(uri);
        const database = decodeURIComponent(parsed.pathname.slice(1));
        return parsed.protocol === 'mongodb:' &&
            parsed.hostname === 'mongo' &&
            (parsed.port || '27017') === '27017' &&
            database === 'urlshortener_perf';
    } catch {
        return false;
    }
}

export function loadConfig(env = process.env) {
    const nodeEnv = env.NODE_ENV || 'development';
    const errors = [];

    if (!validEnvironments.has(nodeEnv)) errors.push('NODE_ENV must be development, test, or production');

    const performanceTestMode = env.PERFORMANCE_TEST_MODE === 'true';
    if (env.PERFORMANCE_TEST_MODE && !['true', 'false'].includes(env.PERFORMANCE_TEST_MODE)) {
        errors.push('PERFORMANCE_TEST_MODE must be true or false');
    }
    if (performanceTestMode) {
        if (nodeEnv !== 'development') errors.push('PERFORMANCE_TEST_MODE is allowed only in development');
        if (!isLocalPerformanceMongoUri(env.MONGO_URI)) {
            errors.push('PERFORMANCE_TEST_MODE requires the local mongo service and urlshortener_perf database');
        }
        try {
            const baseUrl = new URL(env.BASE_URL);
            if (baseUrl.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(baseUrl.hostname)) {
                errors.push('PERFORMANCE_TEST_MODE requires a local HTTP BASE_URL');
            }
        } catch {
            errors.push('PERFORMANCE_TEST_MODE requires a valid local HTTP BASE_URL');
        }
        try {
            const redisUrl = new URL(env.REDIS_URL);
            if (!['redis:', 'rediss:'].includes(redisUrl.protocol) ||
                redisUrl.hostname !== 'redis' ||
                (redisUrl.port || '6379') !== '6379') {
                errors.push('PERFORMANCE_TEST_MODE requires the local redis service');
            }
        } catch {
            errors.push('PERFORMANCE_TEST_MODE requires the local redis service');
        }
        const benchmarkLimit = Number(env.PERFORMANCE_TEST_RATE_LIMIT || 1000000);
        if (!Number.isSafeInteger(benchmarkLimit) || benchmarkLimit < 10000) {
            errors.push('PERFORMANCE_TEST_RATE_LIMIT must be an integer of at least 10000');
        }
    }

    for (const name of ['MONGO_URI', 'BASE_URL']) {
        if (!env[name]?.trim()) errors.push(`${name} is required`);
    }

    const port = Number(env.PORT || 5000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        errors.push('PORT must be an integer between 1 and 65535');
    }

    if (env.MONGO_URI) {
        try {
            const mongoUrl = new URL(env.MONGO_URI);
            if (!['mongodb:', 'mongodb+srv:'].includes(mongoUrl.protocol)) errors.push('MONGO_URI must use mongodb:// or mongodb+srv://');
        } catch {
            errors.push('MONGO_URI must be a valid MongoDB connection URL');
        }
    }

    let baseUrl;
    if (env.BASE_URL) {
        try {
            baseUrl = new URL(env.BASE_URL);
            if (!['http:', 'https:'].includes(baseUrl.protocol)) errors.push('BASE_URL must use HTTP or HTTPS');
            if (nodeEnv === 'production' && baseUrl.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(baseUrl.hostname)) {
                errors.push('BASE_URL must use HTTPS in production outside localhost');
            }
        } catch {
            errors.push('BASE_URL must be a valid HTTP or HTTPS URL');
        }
    }

    const frontendOrigins = (env.FRONTEND_URL || '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);

    if (nodeEnv === 'production' && !frontendOrigins.length) errors.push('FRONTEND_URL is required in production');
    for (const origin of frontendOrigins) {
        try {
            const parsed = new URL(origin);
            if (!['http:', 'https:'].includes(parsed.protocol)) errors.push('FRONTEND_URL entries must use HTTP or HTTPS');
            if (nodeEnv === 'production' && parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
                errors.push('FRONTEND_URL entries must use HTTPS in production outside localhost');
            }
        } catch {
            errors.push('FRONTEND_URL must be a comma-separated list of valid origins');
        }
    }

    if (env.REDIS_URL) {
        try {
            const redis = new URL(env.REDIS_URL);
            if (!['redis:', 'rediss:'].includes(redis.protocol)) errors.push('REDIS_URL must use redis:// or rediss://');
        } catch {
            errors.push('REDIS_URL must be a valid Redis connection URL');
        }
    }

    const cacheTtlSeconds = Number(env.REDIS_CACHE_TTL_SECONDS || 300);
    if (!Number.isInteger(cacheTtlSeconds) || cacheTtlSeconds < 1) errors.push('REDIS_CACHE_TTL_SECONDS must be a positive integer');
    if (env.LOG_LEVEL && !['debug', 'info', 'warn', 'error'].includes(env.LOG_LEVEL)) {
        errors.push('LOG_LEVEL must be debug, info, warn, or error');
    }

    if (errors.length) {
        const error = new Error(`Invalid configuration: ${errors.join('; ')}`);
        error.name = 'ConfigurationError';
        error.configurationErrors = errors;
        throw error;
    }

    return {
        nodeEnv,
        port,
        mongoUri: env.MONGO_URI,
        baseUrl: env.BASE_URL?.replace(/\/+$/, ''),
        frontendOrigins,
        redisUrl: env.REDIS_URL,
        redisCacheTtlSeconds: cacheTtlSeconds,
        performanceTestMode,
        logLevel: env.LOG_LEVEL || (nodeEnv === 'production' ? 'info' : 'debug')
    };
}

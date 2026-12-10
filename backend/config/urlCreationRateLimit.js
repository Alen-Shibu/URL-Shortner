const DEFAULT_CREATE_LIMIT = 10
const DEFAULT_BENCHMARK_LIMIT = 1000000

export function getUrlCreationRateLimit(env = process.env) {
    if (env.NODE_ENV === 'production') return DEFAULT_CREATE_LIMIT

    if (env.PERFORMANCE_TEST_MODE === 'true') {
        return Number(env.PERFORMANCE_TEST_RATE_LIMIT || DEFAULT_BENCHMARK_LIMIT)
    }

    return DEFAULT_CREATE_LIMIT
}
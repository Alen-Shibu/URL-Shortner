import { beforeEach, describe, expect, it, vi } from 'vitest'

const redisState = vi.hoisted(() => ({
    status: 'ready',
    values: Object.create(null),
    pending: []
}))

vi.mock('../config/redis.js', () => ({
    redisClient: {
        get status() { return redisState.status },
        pipeline() {
            return {
                hincrby(_key, field, amount) {
                    redisState.pending.push([field, amount])
                    return this
                },
                async exec() {
                    for (const [field, amount] of redisState.pending.splice(0)) {
                        redisState.values[field] = String(Number(redisState.values[field] || 0) + amount)
                    }
                }
            }
        },
        async hgetall() { return { ...redisState.values } }
    }
}))

import {
    getApplicationMetrics,
    recordApiError,
    recordCacheResult,
    recordHttpRequest,
    recordQueueSubmission,
    recordRedirectAttempt,
    recordSuccessfulRedirect
} from '../services/redirectMetrics.js'

describe('application metrics', () => {
    beforeEach(() => {
        redisState.status = 'ready'
        redisState.values = Object.create(null)
        redisState.pending = []
    })

    it('persists redirect, cache, queue, API error and latency counters to Redis', async () => {
        recordRedirectAttempt()
        recordCacheResult(true)
        recordCacheResult(false)
        recordSuccessfulRedirect(45)
        recordQueueSubmission(true)
        recordApiError()
        recordHttpRequest(80)
        await new Promise((resolve) => setTimeout(resolve, 0))

        const metrics = await getApplicationMetrics()

        expect(metrics.source).toBe('redis')
        expect(metrics.totalRedirects).toBe(1)
        expect(metrics.cacheHitRatio).toBe(0.5)
        expect(metrics.analyticsEnqueued).toBe(1)
        expect(metrics.apiErrors).toBe(1)
        expect(metrics.averageSuccessfulRedirectLatencyMs).toBe(45)
        expect(metrics.averageHttpLatencyMs).toBe(80)
    })

    it('flushes counters collected during a Redis outage after Redis returns', async () => {
        redisState.status = 'end'
        recordRedirectAttempt()
        redisState.status = 'ready'

        const metrics = await getApplicationMetrics()

        expect(metrics.source).toBe('redis')
        expect(redisState.values.redirectAttempts).toBe('1')
    })
})

import { describe, expect, it } from 'vitest'
import { getReadiness } from '../services/health.js'

describe('readiness status', () => {
    it('requires MongoDB and reports optional Redis/worker degradation', () => {
        expect(getReadiness({ mongoReady: true, redisStatus: 'unavailable', workerStatus: 'unavailable' }))
            .toEqual({
                ready: true,
                status: 'degraded',
                dependencies: {
                    mongodb: 'ready',
                    redis: 'unavailable',
                    clickAnalyticsWorker: 'unavailable'
                }
            })
    })

    it('returns not ready when MongoDB is disconnected', () => {
        expect(getReadiness({ mongoReady: false, redisStatus: 'ready', workerStatus: 'ready' }))
            .toMatchObject({ ready: false, status: 'not_ready' })
    })
})

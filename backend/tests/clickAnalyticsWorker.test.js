import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
    workerCount: 0,
    queueName: null,
    processor: null,
    options: null,
    redisOptions: null,
    worker: null
}))

vi.mock('bullmq', () => ({
    Worker: class FakeWorker {
        constructor(name, processor, options) {
            state.workerCount += 1
            state.queueName = name
            state.processor = processor
            state.options = options
            state.worker = this
        }
        on() {}
        async close() { this.closed = true }
    }
}))

vi.mock('ioredis', () => ({
    default: class FakeRedis {
        constructor(_url, options) { state.redisOptions = options }
    }
}))

vi.mock('../config/redis.js', () => ({ redisUrl: 'redis://test' }))
vi.mock('../queues/clickAnalyticsQueue.js', () => ({ CLICK_ANALYTICS_QUEUE: 'click-analytics' }))
vi.mock('../services/clickAnalytics.js', () => ({
    processClickAnalyticsJob: vi.fn(async () => {})
}))

import { processClickAnalyticsJob } from '../services/clickAnalytics.js'
import { closeClickAnalyticsWorker, startClickAnalyticsWorker } from '../workers/clickAnalyticsWorker.js'

describe('click analytics worker', () => {
    beforeEach(async () => {
        await closeClickAnalyticsWorker()
        state.workerCount = 0
        state.queueName = null
        state.processor = null
        state.options = null
        state.redisOptions = null
        state.worker = null
    })

    it('starts one worker with a durable blocking Redis connection', async () => {
        const first = startClickAnalyticsWorker()
        const second = startClickAnalyticsWorker()

        expect(second).toBe(first)
        expect(state.workerCount).toBe(1)
        expect(state.queueName).toBe('click-analytics')
        expect(state.options.concurrency).toBe(10)
        expect(state.redisOptions.maxRetriesPerRequest).toBeNull()

        await state.processor({ data: { eventId: 'evt-1' } })
        expect(processClickAnalyticsJob).toHaveBeenCalledWith({ data: { eventId: 'evt-1' } })

        await closeClickAnalyticsWorker()
        expect(state.worker.closed).toBe(true)
    })
})

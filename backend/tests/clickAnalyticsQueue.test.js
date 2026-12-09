import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
    queueName: null,
    queueOptions: null,
    addArgs: null,
    closed: false,
    redisOptions: null
}))

vi.mock('bullmq', () => ({
    Queue: class FakeQueue {
        constructor(name, options) {
            state.queueName = name
            state.queueOptions = options
        }
        on() {}
        async add(...args) {
            state.addArgs = args
            return { id: args[2].jobId }
        }
        async close() { state.closed = true }
    }
}))

vi.mock('ioredis', () => ({
    default: class FakeRedis {
        constructor(_url, options) {
            state.redisOptions = options
            this.status = 'ready'
        }
        on() {}
        async quit() { this.status = 'end' }
        disconnect() { this.status = 'end' }
    }
}))

vi.mock('../config/redis.js', () => ({ redisUrl: 'redis://test' }))

import { closeClickAnalyticsQueue, enqueueClickAnalytics } from '../queues/clickAnalyticsQueue.js'

describe('click analytics queue setup', () => {
    beforeEach(async () => {
        await closeClickAnalyticsQueue()
        state.queueName = null
        state.queueOptions = null
        state.addArgs = null
        state.closed = false
        state.redisOptions = null
    })

    it('adds events with stable IDs, retries, exponential backoff and retention', async () => {
        await enqueueClickAnalytics({ eventId: 'event-456', urlId: 'url-id' })

        expect(state.queueName).toBe('click-analytics')
        expect(state.addArgs).toEqual([
            'persist-click-event',
            { eventId: 'event-456', urlId: 'url-id' },
            { jobId: 'event-456' }
        ])
        expect(state.queueOptions.defaultJobOptions).toEqual({
            attempts: 5,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: { age: 86400, count: 1000 },
            removeOnFail: { age: 604800, count: 5000 }
        })
        expect(state.redisOptions.maxRetriesPerRequest).toBe(1)
        await closeClickAnalyticsQueue()
        expect(state.closed).toBe(true)
    })
})

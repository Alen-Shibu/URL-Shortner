import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    enqueue: vi.fn(),
    updateOne: vi.fn(),
    exists: vi.fn()
}))

vi.mock('../queues/clickAnalyticsQueue.js', () => ({
    enqueueClickAnalytics: mocks.enqueue
}))

vi.mock('../models/clickEvent.js', () => ({
    default: {
        updateOne: mocks.updateOne,
        exists: mocks.exists
    }
}))

import {
    persistClickEventOnce,
    processClickAnalyticsJob,
    recordClickAnalytics
} from '../services/clickAnalytics.js'

const event = {
    eventId: 'event-123',
    urlId: '507f1f77bcf86cd799439011',
    clickedAt: '2026-12-09T12:00:00.000Z',
    referrer: 'example.com',
    browser: 'Chrome',
    device: 'Desktop',
    countryCode: null
}

describe('click analytics processing', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.enqueue.mockResolvedValue({ id: event.eventId })
        mocks.updateOne.mockResolvedValue({ upsertedCount: 1 })
        mocks.exists.mockResolvedValue(null)
    })

    it('sends redirect analytics to the queue', async () => {
        await expect(recordClickAnalytics(event)).resolves.toBe('queued')
        expect(mocks.enqueue).toHaveBeenCalledWith(event)
        expect(mocks.updateOne).not.toHaveBeenCalled()
    })

    it('persists analytics through the worker using an idempotent upsert', async () => {
        const job = { data: event }

        await processClickAnalyticsJob(job)
        await processClickAnalyticsJob(job)

        expect(mocks.updateOne).toHaveBeenCalledTimes(2)
        expect(mocks.updateOne).toHaveBeenCalledWith(
            { eventId: event.eventId },
            { $setOnInsert: expect.objectContaining({
                eventId: event.eventId,
                urlId: event.urlId,
                browser: 'Chrome',
                device: 'Desktop'
            }) },
            { upsert: true, runValidators: true }
        )
    })

    it('treats a duplicate key race as an already persisted event', async () => {
        mocks.updateOne.mockRejectedValueOnce({ code: 11000, keyPattern: { eventId: 1 } })
        mocks.exists.mockResolvedValueOnce({ _id: 'existing-event' })

        await expect(persistClickEventOnce(event)).resolves.toBeUndefined()
        expect(mocks.exists).toHaveBeenCalledWith({ eventId: event.eventId })
    })

    it('writes directly to MongoDB when queue submission fails', async () => {
        mocks.enqueue.mockRejectedValueOnce(new Error('Redis unavailable'))

        await expect(recordClickAnalytics(event)).resolves.toBe('persisted-fallback')
        expect(mocks.updateOne).toHaveBeenCalledWith(
            { eventId: event.eventId },
            { $setOnInsert: expect.objectContaining({ eventId: event.eventId }) },
            { upsert: true, runValidators: true }
        )
    })

    it('does not fail the redirect path if both queue and fallback persistence fail', async () => {
        mocks.enqueue.mockRejectedValueOnce(new Error('Redis unavailable'))
        mocks.updateOne.mockRejectedValueOnce(new Error('MongoDB unavailable'))

        await expect(recordClickAnalytics(event)).resolves.toBe('failed')
    })
})

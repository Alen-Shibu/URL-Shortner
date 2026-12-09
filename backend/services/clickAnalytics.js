import ClickEvent from '../models/clickEvent.js';
import { enqueueClickAnalytics } from '../queues/clickAnalyticsQueue.js';
import { recordAnalyticsJob, recordQueueSubmission } from './redirectMetrics.js';
import { logger, safeErrorFields } from '../utils/logger.js';

export async function persistClickEventOnce(event) {
    const eventDocument = {
        eventId: event.eventId,
        urlId: event.urlId,
        clickedAt: new Date(event.clickedAt),
        referrer: event.referrer ?? null,
        browser: event.browser || 'Unknown',
        device: event.device || 'Unknown',
        countryCode: event.countryCode ?? null
    };

    try {
        await ClickEvent.updateOne(
            { eventId: event.eventId },
            { $setOnInsert: eventDocument },
            { upsert: true, runValidators: true }
        );
    } catch (error) {
        // Concurrent retries can race while inserting the same unique eventId.
        if (error.code === 11000 && (error.keyPattern?.eventId || error.keyValue?.eventId)) {
            const existing = await ClickEvent.exists({ eventId: event.eventId });
            if (existing) return;
        }
        throw error;
    }
}

export async function processClickAnalyticsJob(job) {
    await persistClickEventOnce(job.data);
    recordAnalyticsJob(true);
}

export async function recordClickAnalytics(event) {
    try {
        await enqueueClickAnalytics(event);
        recordQueueSubmission(true);
        return 'queued';
    } catch (queueError) {
        recordQueueSubmission(false);
        logger.warn('Click analytics queue submission failed; trying direct persistence', safeErrorFields(queueError));

        try {
            await persistClickEventOnce(event);
            return 'persisted-fallback';
        } catch (databaseError) {
            // Analytics storage failure must not turn a valid short link into a failed redirect.
            logger.error('Click analytics fallback write failed', safeErrorFields(databaseError));
            return 'failed';
        }
    }
}

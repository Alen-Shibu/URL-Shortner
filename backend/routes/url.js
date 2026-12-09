import express from 'express'
import Url from '../models/Url.js'
import { rateLimit } from 'express-rate-limit';
import ClickEvent from '../models/clickEvent.js'
import { UAParser } from 'ua-parser-js'
import { randomUUID } from 'node:crypto'
import { cacheUrl, getCachedUrl, invalidateUrlCache } from '../services/urlCache.js'
import { recordClickAnalytics } from '../services/clickAnalytics.js'
import {
    getRedirectMetrics,
    recordCacheResult,
    recordFailedRedirect,
    recordRedirectAttempt,
    recordSuccessfulRedirect
} from '../services/redirectMetrics.js'
import { logger, safeErrorFields } from '../utils/logger.js'
import { createShortUrl } from '../services/urlCreation.js'

const router = express.Router();

const createUrlLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    limit: 10,

    standardHeaders: true,
    legacyHeaders: false,

    message: {
        error: "You've created too many short links. Please wait a minute before trying again."
    }
});

router.post('/shorten', createUrlLimiter, async (req, res) => {
    try {
        const url = await createShortUrl(req.body)
        if (url.error) return res.status(url.status).json({ error: url.error })

        return res.status(200).json({
            shortId: url.shortId,
            shortUrl: `${process.env.BASE_URL}/${url.shortId}`
        })
    } catch (error) {
        logger.error('URL creation failed', { requestId: req.requestId, ...safeErrorFields(error) })
        return res.status(500).json({ message: 'Internal server error' })
    }
})

router.get('/:shortId/analytics', async (req, res) => {
    try {
        const { shortId } = req.params;

        const url = await Url.findOne({ shortId });

        if (!url) {
            return res.status(404).json({
                error: 'URL not found'
            });
        }

        return res.status(200).json({
            shortId: url.shortId,
            totalClicks: url.clicks
        });

    } catch (error) {
        logger.error('Analytics query failed', { requestId: req.requestId, ...safeErrorFields(error) });

        return res.status(500).json({
            error: 'Internal server error'
        });
    }
});

router.get('/:shortId/analytics/daily', async (req, res) => {
    try {
        const { shortId } = req.params;

        // Find the URL
        const url = await Url.findOne({ shortId });

        if (!url) {
            return res.status(404).json({
                error: 'URL not found'
            });
        }

        // Summarize click events by day
        const dailyClicks = await ClickEvent.aggregate([
            {
                $match: {
                    urlId: url._id
                }
            },
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: '%Y-%m-%d',
                            date: '$clickedAt',
                            timezone: 'UTC'
                        }
                    },
                    clicks: {
                        $sum: 1
                    }
                }
            },
            {
                $sort: {
                    _id: 1
                }
            }
        ]);

        return res.status(200).json({
            shortId: url.shortId,
            dailyClicks
        });

    } catch (error) {
        logger.error('Daily analytics query failed', { requestId: req.requestId, ...safeErrorFields(error) });

        return res.status(500).json({
            error: 'Internal server error'
        });
    }
});

router.get('/:shortId/analytics/:type', async (req, res) => {
    try {
        const { shortId, type } = req.params;

        // Only allow supported analytics fields
        const analyticsFields = {
            browsers: 'browser',
            devices: 'device',
            referrers: 'referrer'
        };

        const field = analyticsFields[type];

        if (!field) {
            return res.status(400).json({
                error: 'Invalid analytics type'
            });
        }

        const url = await Url.findOne({ shortId });

        if (!url) {
            return res.status(404).json({
                error: 'URL not found'
            });
        }

        const stats = await ClickEvent.aggregate([
            {
                $match: {
                    urlId: url._id
                }
            },
            {
                $group: {
                    _id: `$${field}`,
                    clicks: { $sum: 1 }
                }
            },
            {
                $sort: {
                    clicks: -1
                }
            }
        ]);

        return res.status(200).json({
            shortId: url.shortId,
            type,
            stats
        });

    } catch (error) {
        logger.error('Analytics breakdown query failed', { requestId: req.requestId, ...safeErrorFields(error) });

        return res.status(500).json({
            error: 'Internal server error'
        });
    }
});

router.get('/metrics/redirects', async (req, res) => {
    return res.status(200).json(await getRedirectMetrics())
})

router.get('/:shortId', async (req, res) => {
    const startedAt = performance.now()
    recordRedirectAttempt()
    res.on('finish', () => {
        if (res.statusCode !== 302) recordFailedRedirect()
    })

    try {
        const { shortId } = req.params;
        const now = new Date();
        const cached = await getCachedUrl(shortId)
        const cachedValue = cached.value
        const cacheHit = Boolean(
            cachedValue &&
            (!cachedValue.expiresAt || new Date(cachedValue.expiresAt) > now)
        )
        recordCacheResult(cacheHit)

        if (cachedValue && !cacheHit) {
            try { await invalidateUrlCache(shortId) } catch (error) {
                logger.warn('Could not remove expired redirect cache entry', safeErrorFields(error))
            }
        }

        let urlId
        let originalUrl

        const activeExpirationFilter = {
            shortId,
            isActive: { $ne: false },
            $or: [
                { expiresAt: null },
                { expiresAt: { $exists: false } },
                { expiresAt: { $gt: now } }
            ]
        }

        if (cacheHit) {
            const updateResult = await Url.updateOne(activeExpirationFilter, { $inc: { clicks: 1 } })

            if (!updateResult.matchedCount) {
                try { await invalidateUrlCache(shortId) } catch (error) {
                    logger.warn('Could not invalidate unavailable redirect cache', safeErrorFields(error))
                }
                const existingUrl = await Url.findOne({ shortId })

                if (existingUrl) {
                    return res.status(410).json({
                        error: existingUrl.isActive === false
                            ? 'This short link is inactive'
                            : 'This short link has expired'
                    })
                }
                return res.status(404).json({ error: 'URL not found' })
            }

            urlId = cachedValue.id
            originalUrl = cachedValue.originalUrl
        } else {
            const url = await Url.findOneAndUpdate(
                activeExpirationFilter,
                { $inc: { clicks: 1 } },
                { returnDocument: 'after' }
            )

            if (!url) {
                const existingUrl = await Url.findOne({ shortId })

                if (existingUrl) {
                    return res.status(410).json({
                        error: existingUrl.isActive === false
                            ? 'This short link is inactive'
                            : 'This short link has expired'
                    })
                }
                return res.status(404).json({ error: 'URL not found' })
            }

            urlId = url._id
            originalUrl = url.originalUrl
            await cacheUrl(shortId, url, url.expiresAt)
        }

        // Extract the referring website
        let referrer = null;
        const refererHeader = req.get('referer');

        if (refererHeader) {
            try {
                referrer = new URL(refererHeader).hostname;
            } catch {
                referrer = null;
            }
        }

        const parser = new UAParser(req.headers['user-agent'] || '')
        const userAgent = parser.getResult()

        const browser = userAgent.browser.name || 'Unknown'

        const device = userAgent.device.type || (
            userAgent.browser.name || userAgent.os.name
                ? 'Desktop'
                : 'Unknown'
        )
        
        await recordClickAnalytics({
            eventId: randomUUID(),
            urlId: String(urlId),
            clickedAt: new Date().toISOString(),
            referrer,
            browser,
            device,
            countryCode: null
        })

        recordSuccessfulRedirect(performance.now() - startedAt)
        return res.redirect(originalUrl);

    } catch (error) {
        logger.error('Redirect request failed', { requestId: req.requestId, ...safeErrorFields(error) });

        return res.status(500).json({
            message: "Internal server error"
        });
    }
});





export default router;

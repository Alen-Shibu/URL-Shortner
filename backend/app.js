import express from 'express'
import 'dotenv/config'
import cors from 'cors'
import helmet from 'helmet'
import mongoose from 'mongoose'
import urlRoutes from './routes/url.js'
import { redisClient } from './config/redis.js'
import { getApplicationMetrics, recordApiError, recordHttpRequest } from './services/redirectMetrics.js'
import { getReadiness } from './services/health.js'
import { getClickAnalyticsWorkerStatus } from './workers/clickAnalyticsWorker.js'
import { logger, safeErrorFields } from './utils/logger.js'
import { randomUUID } from 'node:crypto'

const app = express()
const configuredOrigins = (process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
        try { return new URL(origin).origin } catch { return null }
    })
    .filter(Boolean)

app.use((req, res, next) => {
    req.requestId = randomUUID()
    res.setHeader('X-Request-Id', req.requestId)
    const startedAt = performance.now()

    res.on('finish', () => {
        const durationMs = performance.now() - startedAt
        recordHttpRequest(durationMs)
        if (res.statusCode >= 400) recordApiError()
        logger.info('HTTP request completed', {
            requestId: req.requestId,
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Number(durationMs.toFixed(2))
        })
    })
    next()
})

app.use(helmet())
app.use(express.json({ limit: '20kb' }))

app.use(cors({
    origin(origin, callback) {
        if (!origin || configuredOrigins.includes(origin)) return callback(null, true)
        return callback(null, false)
    },
    methods: ['GET', 'POST'],
}))

app.get(['/health', '/health/live'], (_, res) => {
    res.status(200).json({ status: 'alive' })
})

app.get('/health/ready', (req, res) => {
    const health = getReadiness({
        mongoReady: mongoose.connection.readyState === 1,
        redisStatus: !redisClient ? 'disabled' : redisClient.status === 'ready' ? 'ready' : 'unavailable',
        workerStatus: getClickAnalyticsWorkerStatus()
    })
    return res.status(health.ready ? 200 : 503).json(health)
})

app.get('/metrics', async (req, res) => {
    const requestedSince = Number(req.query.since)
    const queueSince = Number.isSafeInteger(requestedSince) && requestedSince > 0
        ? requestedSince
        : null
    return res.status(200).json(await getApplicationMetrics({ queueSince }))
})

app.use('/', urlRoutes)

app.use((req, res) => {
    return res.status(404).json({ error: 'Route not found' })
})

app.use((error, req, res, next) => {
    logger.error('Unhandled request error', {
        requestId: req.requestId,
        ...safeErrorFields(error)
    })
    if (res.headersSent) return next(error)

    const statusCode = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
        ? error.status
        : 500
    return res.status(statusCode).json({
        error: statusCode === 400 ? 'Invalid request' : 'Internal server error'
    })
})

export default app

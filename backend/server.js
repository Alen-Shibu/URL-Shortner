import mongoose from 'mongoose'
import { loadConfig } from './config/env.js'
import app from './app.js'
import { connectRedis, disconnectRedis } from './config/redis.js'
import { closeClickAnalyticsQueue } from './queues/clickAnalyticsQueue.js'
import { closeClickAnalyticsWorker, startClickAnalyticsWorker } from './workers/clickAnalyticsWorker.js'
import Url from './models/Url.js'
import ClickEvent from './models/clickEvent.js'
import { logger, safeErrorFields } from './utils/logger.js'

let config
try {
    config = loadConfig()
} catch (error) {
    logger.error('Backend configuration is invalid', safeErrorFields(error))
    process.exitCode = 1
}

async function startServer() {
    if (!config) return
    try {
        await mongoose.connect(config.mongoUri, {
            serverSelectionTimeoutMS: 10000,
            maxPoolSize: 20,
            minPoolSize: config.nodeEnv === 'production' ? 2 : 0,
            autoIndex: config.nodeEnv !== 'production'
        })
        await Promise.all([Url.createIndexes(), ClickEvent.createIndexes()])
        logger.info('MongoDB connected and model indexes are ready')
        void connectRedis()
        startClickAnalyticsWorker()

        const server = app.listen(config.port, () => {
            logger.info('HTTP server listening', { port: config.port, environment: config.nodeEnv })
        })

        let shuttingDown = false
        const shutdown = (signal) => {
            if (shuttingDown) return
            shuttingDown = true
            logger.info('Graceful shutdown started', { signal })

            server.close(async (serverError) => {
                try {
                    await closeClickAnalyticsWorker()
                } catch (error) {
                    logger.error('Could not close click analytics worker cleanly', safeErrorFields(error))
                    process.exitCode = 1
                }

                for (const [name, closeResource] of [
                    ['click analytics queue', closeClickAnalyticsQueue],
                    ['Redis', disconnectRedis],
                    ['MongoDB', () => mongoose.disconnect()]
                ]) {
                    try {
                        await closeResource()
                    } catch (error) {
                        logger.error(`Could not close ${name} cleanly`, safeErrorFields(error))
                        process.exitCode = 1
                    }
                }

                if (serverError) {
                    logger.error('HTTP server shutdown error', safeErrorFields(serverError))
                    process.exitCode = 1
                }
                logger.info('Graceful shutdown finished')
            })
        }

        server.on('error', (error) => {
            logger.error('HTTP server failed', safeErrorFields(error))
            process.exitCode = 1
            shutdown('server-error')
        })

        process.on('SIGINT', () => shutdown('SIGINT'))
        process.on('SIGTERM', () => shutdown('SIGTERM'))
    } catch (error) {
        logger.error('Backend startup failed', safeErrorFields(error))
        await mongoose.disconnect().catch(() => {})
        process.exitCode = 1
    }
}

void startServer()

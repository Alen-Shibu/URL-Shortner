
import mongoose from 'mongoose'
import { disableUrlCacheUntilReconnect, invalidateUrlCache } from '../services/urlCache.js'
import { logger, safeErrorFields } from '../utils/logger.js'

const urlSchema = new mongoose.Schema({
    originalUrl: {
        type: String,
        required: true
    },
    shortId: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    clicks: {
        type: Number,
        default: 0
    },
    isActive: {
        type: Boolean,
        default: true
    },
    expiresAt: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
})

async function invalidateShortIds(shortIds = []) {
    for (const shortId of new Set(shortIds.filter(Boolean))) {
        try {
            await invalidateUrlCache(shortId)
        } catch (error) {
            // Redis reconnect handling clears this cache namespace before it is used again.
            logger.error('URL cache invalidation failed', { shortId, ...safeErrorFields(error) })
            disableUrlCacheUntilReconnect()
        }
    }
}

urlSchema.post('save', async (url) => invalidateShortIds([url.shortId]))

urlSchema.pre(['findOneAndUpdate', 'findOneAndReplace', 'updateOne', 'updateMany', 'replaceOne', 'findOneAndDelete', 'deleteOne', 'deleteMany'], async function () {
    const update = this.getUpdate()
    const updateKeys = Object.keys(update || {})
    const isClickCounterOnly = updateKeys.length === 1 &&
        updateKeys[0] === '$inc' &&
        Object.keys(update.$inc || {}).every((field) => field === 'clicks')

    if (isClickCounterOnly) {
        this._urlCacheShortIds = []
        return
    }

    const matches = await this.model.find(this.getFilter()).select('shortId').lean()
    const shortIds = matches.map((url) => url.shortId)
    const updatedShortId = update?.shortId || update?.$set?.shortId

    if (updatedShortId) shortIds.push(updatedShortId)
    this._urlCacheShortIds = shortIds
})

for (const operation of ['findOneAndUpdate', 'findOneAndReplace', 'updateOne', 'updateMany', 'replaceOne', 'findOneAndDelete', 'deleteOne', 'deleteMany']) {
    urlSchema.post(operation, async function () {
        await invalidateShortIds(this._urlCacheShortIds)
    })
}

urlSchema.post('deleteOne', { document: true, query: false }, async function () {
    await invalidateShortIds([this.shortId])
})

export default mongoose.model('Url', urlSchema)

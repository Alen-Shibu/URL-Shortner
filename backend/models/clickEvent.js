
import mongoose from 'mongoose'

const clickEventSchema = new mongoose.Schema({
    eventId: {
        type: String,
        unique: true,
        sparse: true
    },
    urlId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Url',
        required: true,
        index: true
    },
    clickedAt: {
        type: Date,
        default: Date.now
    },
    referrer: {
        type: String,
        default: null
    },
    browser: {
        type: String,
        default: 'Unknown'
    },
    device: {
        type: String,
        default: 'Unknown'
    },
    countryCode: {
        type: String,
        default: null
    }
})


clickEventSchema.index({ urlId: 1, clickedAt: -1 })

export default mongoose.model('ClickEvent', clickEventSchema)

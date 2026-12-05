import express from 'express'
import Url from '../models/Url.js'
import { nanoid } from 'nanoid'
import { rateLimit } from 'express-rate-limit';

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

router.post('/shorten', createUrlLimiter ,async(req,res)=>{
    try {
        const {originalUrl} = req.body;
        if(!originalUrl) return res.status(400).json({error: 'Please provide a URL'})

       let parsedUrl;

        try {
            parsedUrl = new URL(originalUrl);
        } catch (error) {
            return res.status(400).json({
                error: "Please enter a valid URL"
            });
        }

        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
            return res.status(400).json({
                error: "Please enter a valid HTTP or HTTPS URL"
            });
        }

        let url;

        for (let attempt = 0; attempt < 5; attempt++) {
            const shortId = nanoid(7);

            try {
                url = await Url.create({
                    originalUrl,
                    shortId
                });

                break;

            } catch (error) {
                // Retry only if the shortId already exists
                if (error.code === 11000 && error.keyPattern?.shortId) {
                    continue;
                }

                throw error;
            }
        }

        if (!url) {
            return res.status(503).json({
                error: "Could not generate a unique short ID. Please try again."
            });
        }

        res.status(200).json({
            shortId: url.shortId,
            shortUrl: `${process.env.BASE_URL}/${url.shortId}`
        })

    } catch (error) {
        console.log(error)
        res.status(500).json({message: "Internal server error"})
    }
})


router.get('/:shortId', async (req, res) => {
    try {
        const { shortId } = req.params;

        const url = await Url.findOneAndUpdate(
            { shortId },
            { $inc: { clicks: 1 } }, // to avoid race condition (multiple users reading same non updated value)
            { returnDocument: 'after' }
        );

        if (!url) {
            return res.status(404).json({
                error: "URL not found"
            });
        }

        return res.redirect(url.originalUrl);

    } catch (error) {
        console.error("Redirect error:", error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
});




export default router;
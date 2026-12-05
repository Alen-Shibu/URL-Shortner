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
        const { originalUrl, customAlias, expiresAt  } = req.body;
        if(!originalUrl) return res.status(400).json({error: 'Please provide a URL'})

        let expirationDate = null;

        if (expiresAt !== undefined && expiresAt !== null && expiresAt !== '') {
            expirationDate = new Date(expiresAt);

            if (Number.isNaN(expirationDate.getTime())) {
                return res.status(400).json({
                    error: "Invalid expiration date"
                });
            }

            if (expirationDate <= new Date()) {
                return res.status(400).json({
                    error: "You really wanna make the link expire in the past?"
                });
            }
        }

        let alias;

        if (customAlias !== undefined && customAlias !== null) {
            if (typeof customAlias !== 'string') {
                return res.status(400).json({
                    error: "Custom alias must be a string"
                });
            }

            alias = customAlias.trim();

            // Empty alias == give the user a random ID.
            if (alias.length > 0) {
                if (alias.length < 3 || alias.length > 30) {
                    return res.status(400).json({
                        error: "Custom alias must be between 3 and 30 characters"
                    });
                }

                if (!/^[a-zA-Z0-9_-]+$/.test(alias)) {
                    return res.status(400).json({
                        error: "Alias can only contain letters, numbers, hyphens and underscores"
                    });
                }

                alias = alias.toLowerCase();
            }
        }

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

        if (alias) {
            // The user requested a custom alias.
            try {
                url = await Url.create({
                    originalUrl,
                    shortId: alias,
                    expiresAt: expirationDate
                });
            } catch (error) {
                if (error.code === 11000) {
                    return res.status(409).json({
                        error: "This custom alias is already taken"
                    });
                }

                throw error;
            }
        } else {
            // No custom alias requested: generate a random ID.
            for (let attempt = 0; attempt < 5; attempt++) {
                const shortId = nanoid(7);

                try {
                    url = await Url.create({
                        originalUrl,
                        shortId,
                        expiresAt: expirationDate
                    });

                    break;
                } catch (error) {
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
        const now = new Date();

        const url = await Url.findOneAndUpdate(
            {
                shortId,
                $or: [
                    { expiresAt: null },
                    { expiresAt: { $exists: false } },
                    { expiresAt: { $gt: now } }
                ]
            },
            { $inc: { clicks: 1 } },
            { returnDocument: 'after' }
        );

        if (!url) {
            const existingUrl = await Url.findOne({ shortId });

            if (existingUrl) {
                return res.status(410).json({
                    error: "This short link has expired"
                });
            }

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
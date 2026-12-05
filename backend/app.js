import express from 'express'
import 'dotenv/config'
import cors from 'cors'
import urlRoutes from './routes/url.js'

const app = express()

app.use(express.json())

app.use(cors({
    origin: process.env.FRONTEND_URL,
    methods: ['GET', 'POST'],
}))

app.get('/health', (_, res) => {
    res.status(200).json({ message: "ok" })
})

app.use('/', urlRoutes)

export default app

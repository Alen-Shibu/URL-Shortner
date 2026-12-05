import mongoose from 'mongoose'
import 'dotenv/config'
import app from './app.js'

const PORT = process.env.PORT || 5000

mongoose.connect(process.env.MONGO_URI)
    .then(() => {
        console.log('Database connected')

        app.listen(PORT, () => {
            console.log(`App is running on port ${PORT}`)
        })
    })
    .catch((err) => {
        console.log('Error in connecting to MongoDB', err)
    })

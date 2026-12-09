import { describe, expect, it } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import app from '../app.js'

describe('production health and middleware', () => {
    it('keeps liveness independent from database readiness', async () => {
        const response = await request(app).get('/health/live')

        expect(response.status).toBe(200)
        expect(response.body.status).toBe('alive')
    })

    it('reports MongoDB disconnection as not ready', async () => {
        const originalReadyState = mongoose.connection.readyState
        mongoose.connection.readyState = 0

        const response = await request(app).get('/health/ready')

        mongoose.connection.readyState = originalReadyState
        expect(response.status).toBe(503)
        expect(response.body.dependencies.mongodb).toBe('unavailable')
    })

    it('exposes application metrics and secure response headers', async () => {
        const response = await request(app).get('/metrics')

        expect(response.status).toBe(200)
        expect(response.body).toHaveProperty('totalRedirects')
        expect(response.body).toHaveProperty('cacheHitRatio')
        expect(response.headers['x-content-type-options']).toBe('nosniff')
        expect(response.headers['x-request-id']).toBeTruthy()
    })

    it('returns safe JSON for malformed request bodies', async () => {
        const response = await request(app)
            .post('/shorten')
            .set('Content-Type', 'application/json')
            .send('{malformed')

        expect(response.status).toBe(400)
        expect(response.body).toEqual({ error: 'Invalid request' })
        expect(response.text).not.toContain('SyntaxError')
    })
})

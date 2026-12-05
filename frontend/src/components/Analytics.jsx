
import { useEffect, useState } from 'react'
import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_BACKEND_URL

function Analytics({ shortUrl, onBack }) {
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        const fetchAnalytics = async () => {
            try {
                setLoading(true)
                setError('')

                const shortId = new URL(shortUrl)
                    .pathname
                    .split('/')
                    .filter(Boolean)
                    .pop()

                const [
                    total,
                    daily,
                    browsers,
                    devices,
                    referrers
                ] = await Promise.all([
                    axios.get(`${API_BASE_URL}/${shortId}/analytics`),
                    axios.get(`${API_BASE_URL}/${shortId}/analytics/daily`),
                    axios.get(`${API_BASE_URL}/${shortId}/analytics/browsers`),
                    axios.get(`${API_BASE_URL}/${shortId}/analytics/devices`),
                    axios.get(`${API_BASE_URL}/${shortId}/analytics/referrers`)
                ])

                setData({
                    total: total.data,
                    daily: daily.data.dailyClicks,
                    browsers: browsers.data.stats,
                    devices: devices.data.stats,
                    referrers: referrers.data.stats
                })

            } catch (err) {
                console.error('Analytics fetch error:', err)
                setError('Could not load analytics. Please try again.')
            } finally {
                setLoading(false)
            }
        }

        fetchAnalytics()
    }, [shortUrl])

    if (loading) {
        return <div className="analytics-card">Loading analytics...</div>
    }

    if (error) {
        return (
            <div className="analytics-card">
                <p className="error-message">{error}</p>
                <button onClick={onBack}>Go back</button>
            </div>
        )
    }

    return (
        <section className="analytics-card">
        <button
            className="analytics-back-button"
            onClick={onBack}
        >
            ← Back to link
        </button>

            <p className="section-label">LINK ANALYTICS</p>
            <h2>Performance overview</h2>

            <div className="analytics-total">
                <p>Total clicks</p>
                <h1>{data.total.totalClicks}</h1>
            </div>

            <h3>Daily clicks</h3>
            {data.daily.map(day => (
                <p key={day._id}>
                    {day._id}: {day.clicks} clicks
                </p>
            ))}

            <h3>Browsers</h3>
            <div className="analytics-list">
                {data.browsers.length > 0 ? (
                    data.browsers.map(item => (
                        <div className="analytics-list-item" key={item._id}>
                            <span>{item._id || 'Unknown'}</span>
                            <span>{item.clicks}</span>
                        </div>
                    ))
                ) : (
                    <p className="analytics-empty">No browser data yet.</p>
                )}
            </div>

            <h3>Devices</h3>
            <div className="analytics-list">
                {data.devices.length > 0 ? (
                    data.devices.map(item => (
                        <div className="analytics-list-item" key={item._id}>
                            <span>{item._id || 'Unknown'}</span>
                            <span>{item.clicks}</span>
                        </div>
                    ))
                ) : (
                    <p className="analytics-empty">No device data yet.</p>
                )}
            </div>

            <h3>Referrers</h3>
            <div className="analytics-list">
                {data.referrers.length > 0 ? (
                    data.referrers.map(item => (
                        <div className="analytics-list-item" key={item._id || 'unknown'}>
                            <span>{item._id || 'Direct / Unknown'}</span>
                            <span>{item.clicks}</span>
                        </div>
                    ))
                ) : (
                    <p className="analytics-empty">No referrer data yet.</p>
                )}
            </div>
        </section>
    )
}

export default Analytics

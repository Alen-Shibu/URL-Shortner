import { useState } from 'react'
import axios from 'axios'
import QRCodeGenerator from 'qrcode'

const API_BASE_URL = import.meta.env.VITE_BACKEND_URL

const expirationDurations = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
}

function CreateLinkForm({ onLinkCreated, onQrCreated }) {
  const [url, setUrl] = useState('')
  const [customAlias, setCustomAlias] = useState('')
  const [expiration, setExpiration] = useState('never')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const clearPreviousResult = () => {
    setError('')
    onLinkCreated(null)
    onQrCreated('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!url.trim()) {
      setError('Please enter a URL')
      return
    }

    try {
      setLoading(true)
      setError('')
      onLinkCreated(null)
      onQrCreated('')

      const requestBody = { originalUrl: url.trim() }
      if (customAlias.trim()) requestBody.customAlias = customAlias.trim()

      const expirationDuration = expirationDurations[expiration]
      if (expirationDuration) {
        requestBody.expiresAt = new Date(Date.now() + expirationDuration).toISOString()
      }

      const response = await axios.post(`${API_BASE_URL}/shorten`, requestBody)
      const newLink = {
        originalUrl: url.trim(),
        shortUrl: response.data.shortUrl,
      }

      // Show the link as soon as the API creates it, even if QR generation fails.
      onLinkCreated(newLink)
      const qrImage = await QRCodeGenerator.toDataURL(newLink.shortUrl)
      onQrCreated(qrImage)
    } catch (requestError) {
      console.error(requestError)
      setError(
        requestError.response?.data?.error || 'Something went wrong. Please try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  const handleInputChange = (updateValue) => (event) => {
    updateValue(event.target.value)
    clearPreviousResult()
  }

  return (
    <section className="form-card">
      <div className="section-heading">
        <div>
          <p className="section-label">CREATE A LINK</p>
          <h2>Shorten a URL</h2>
        </div>
        <span className="step-number">01</span>
      </div>

      <form onSubmit={handleSubmit} className="url-form">
        <label htmlFor="original-url">Destination URL</label>
        <input
          id="original-url"
          className="form-input"
          type="url"
          placeholder="https://example.com/your/long/url"
          value={url}
          onChange={handleInputChange(setUrl)}
        />

        <label htmlFor="custom-alias">
          Custom alias <span>(optional)</span>
        </label>
        <div className="alias-input">
          <span className="alias-prefix">/</span>
          <input
            id="custom-alias"
            className="form-input"
            type="text"
            placeholder="my-link"
            value={customAlias}
            onChange={handleInputChange(setCustomAlias)}
          />
        </div>

        <p className="input-hint">
          3–30 characters. Letters, numbers, hyphens and underscores.
        </p>

        <label htmlFor="expiration">Link expiration</label>
        <select
          id="expiration"
          className="form-input"
          value={expiration}
          onChange={handleInputChange(setExpiration)}
        >
          <option value="never">Never expires</option>
          <option value="1h">After 1 hour</option>
          <option value="24h">After 24 hours</option>
          <option value="7d">After 7 days</option>
        </select>

        {error && <p className="error-message" role="alert">{error}</p>}

        <button type="submit" className="shorten-button" disabled={loading}>
          {loading ? 'Creating your link...' : 'Shorten URL'}
          {!loading && <span>↗</span>}
        </button>
      </form>
    </section>
  )
}

export default CreateLinkForm

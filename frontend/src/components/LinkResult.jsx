import { useState } from 'react'
import QRCode from 'react-qr-code'

function LinkResult({ result, qrImage, onViewAnalytics }) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState('')
  const originalLength = result.originalUrl.length
  const shortLength = result.shortUrl.length
  const reduction = originalLength > 0
    ? ((originalLength - shortLength) / originalLength) * 100
    : 0
  const afterWidth = originalLength > 0
    ? Math.min(100, (shortLength / originalLength) * 100)
    : 0

  const compressionText = reduction > 0
    ? `${reduction.toFixed(1)}% shorter`
    : reduction < 0
      ? `${Math.abs(reduction).toFixed(1)}% longer`
      : 'Same length'

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(result.shortUrl)
      setCopied(true)
      setCopyError('')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access can be blocked by browser permissions.
      setCopied(false)
      setCopyError('Could not copy the URL. Please copy it manually.')
    }
  }

  return (
    <section className="result-card">
      <div className="result-heading">
        <div>
          <p className="section-label">LINK CREATED</p>
          <h2>Your shorter link</h2>
        </div>
        <span className="success-indicator">● Ready</span>
      </div>

      <div className="short-url-box">
        <a href={result.shortUrl} target="_blank" rel="noreferrer">
          {result.shortUrl}
        </a>
        <button
          className={`copy-button ${copied ? 'copied' : ''}`}
          onClick={copyLink}
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
      </div>
      {copyError && <p className="error-message" role="alert">{copyError}</p>}

      <button className="analytics-button" onClick={onViewAnalytics}>
        View analytics →
      </button>

      <div className="compression-section">
        <div className="compression-heading">
          <p className="section-label">URL COMPRESSION</p>
          <span className="compression-result">{compressionText}</span>
        </div>

        <div className="comparison-row">
          <div className="comparison-label">
            <span>Before</span>
            <strong>{originalLength} chars</strong>
          </div>
          <div className="comparison-track"><div className="before-bar" /></div>
        </div>

        <div className="comparison-row">
          <div className="comparison-label">
            <span>After</span>
            <strong>{shortLength} chars</strong>
          </div>
          <div className="comparison-track">
            <div className="after-bar" style={{ width: `${afterWidth}%` }} />
          </div>
        </div>

        <p className="compression-note">
          Character counts include the complete URLs, including their domains.
        </p>
      </div>

      <div className="result-footer">
        <div className="qr-section">
          <div>
            <p className="section-label">QUICK ACCESS</p>
            <h3>Scan to open</h3>
          </div>
          {qrImage && (
            <a href={qrImage} download="shortly-qr-code.png" className="download-link">
              Download QR
            </a>
          )}
        </div>
        <div className="qr-container">
          <QRCode value={result.shortUrl} size={135} bgColor="#FFFFFF" fgColor="#171A18" />
        </div>
      </div>
    </section>
  )
}

export default LinkResult

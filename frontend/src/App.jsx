import { useState } from 'react'
import QRCode from 'react-qr-code'
import QRCodeGenerator from 'qrcode'
import axios from 'axios'
import Loading from './components/Loading'
import Analytics from './components/Analytics'


const API_BASE_URL = import.meta.env.VITE_BACKEND_URL

function App() {
  const [url, setUrl] = useState('')
  const [customAlias, setCustomAlias] = useState('')
  const [expiration, setExpiration] = useState('never')
  const [result, setResult] = useState(null)
  const [qrImage, setQrImage] = useState('')
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showAnalytics, setShowAnalytics] = useState(false)

  const [theme, setTheme] = useState(
    () => localStorage.getItem('urlshortener-theme') || 'light'
  )

  const handleThemeToggle = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light'
    setTheme(newTheme)
    localStorage.setItem('urlshortener-theme', newTheme)
  }

  const handleShorten = async (e) => {
    e.preventDefault()

    if (!url.trim()) {
      setError('Please enter a URL')
      return
    }


    try {
      setLoading(true)
      setError('')
      setResult(null)
      setQrImage('')
      setCopied(false)

      const requestBody = {
        originalUrl: url.trim()
      }

      if (customAlias.trim()) {
        requestBody.customAlias = customAlias.trim()
      }

      if (expiration === '1h') {
        requestBody.expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
      } else if (expiration === '24h') {
        requestBody.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      } else if (expiration === '7d') {
        requestBody.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      }

      const response = await axios.post(
        `${API_BASE_URL}/shorten`,
        requestBody
      )

      const newUrl = response.data.shortUrl

      setResult({
        originalUrl: url.trim(),
        shortUrl: newUrl
      })

      const qr = await QRCodeGenerator.toDataURL(newUrl)
      setQrImage(qr)

    } catch (error) {
      console.error(error)

      if (error.response?.data?.error) {
        setError(error.response.data.error)
      } else {
        setError('Something went wrong. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.shortUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy the URL. Please copy it manually.')
    }
  }

  // Calculate how much shorter the generated URL is.
  const originalLength = result?.originalUrl.length || 0
  const shortLength = result?.shortUrl.length || 0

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


  return (
    <div className="app-shell" data-theme={theme}>
      <Loading>
        <header className="topbar">
          <a href="/" className="brand">
            <span className="brand-mark">s.</span>
            <span>shortly</span>
          </a>

          <button
            className="theme-toggle"
            onClick={handleThemeToggle}
            aria-label="Toggle colour theme"
            title="Toggle theme"
          >
            {theme === 'light' ? '☾' : '☀'}
          </button>
        </header>

        <main className="main-content page-layout">

          {/* LEFT COLUMN */}
          <section className="left-column">
            <div className="intro">
              <p className="eyebrow">URL SHORTENER / LINK TOOL</p>

              <h1>
                Long links.
                <br />
                <span>Shorter stories.</span>
              </h1>

              <p className="intro-description">
                Turn long, messy URLs into clean, shareable links.
                No unnecessary complications.
              </p>
            </div>

            <section className="form-card">
              <div className="section-heading">
                <div>
                  <p className="section-label">CREATE A LINK</p>
                  <h2>Shorten a URL</h2>
                </div>
                <span className="step-number">01</span>
              </div>

              <form onSubmit={handleShorten} className="url-form">
                <label htmlFor="original-url">Destination URL</label>

                <input
                  id="original-url"
                  className="form-input"
                  type="url"
                  placeholder="https://example.com/your/long/url"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value)
                    setError('')
                    setResult(null)
                    setQrImage('')
                  }}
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
                    onChange={(e) => {
                      setCustomAlias(e.target.value)
                      setError('')
                      setResult(null)
                      setQrImage('')
                    }}
                  />
                </div>

                <p className="input-hint">
                  3–30 characters. Letters, numbers, hyphens and underscores.
                </p>

                <label htmlFor="expiration">
                  Link expiration
                </label>

                <select
                  id="expiration"
                  className="form-input"
                  value={expiration}
                  onChange={(e) => {
                    setExpiration(e.target.value)
                    setError('')
                    setResult(null)
                    setQrImage('')
                  }}
                >
                  <option value="never">Never expires</option>
                  <option value="1h">After 1 hour</option>
                  <option value="24h">After 24 hours</option>
                  <option value="7d">After 7 days</option>
                </select>

                {error && (
                  <p className="error-message" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="shorten-button"
                  disabled={loading}
                >
                  {loading ? 'Creating your link...' : 'Shorten URL'}
                  {!loading && <span>↗</span>}
                </button>
              </form>
            </section>

            <p className="left-footer">
              Simple links. Nothing more.
            </p>
          </section>

          {/* RIGHT COLUMN */}
          <section className="right-column">
              {showAnalytics && result ? (
                  <Analytics
                      shortUrl={result.shortUrl}
                      onBack={() => setShowAnalytics(false)}
                  />
              ) : result ? (
              <section className="result-card">
                <div className="result-heading">
                  <div>
                    <p className="section-label">LINK CREATED</p>
                    <h2>Your shorter link</h2>
                  </div>
                  <span className="success-indicator">● Ready</span>
                </div>

                <div className="short-url-box">
                  <a
                    href={result.shortUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {result.shortUrl}
                  </a>

                  <button
                    className={`copy-button ${copied ? 'copied' : ''}`}
                    onClick={handleCopy}
                  >
                    {copied ? 'Copied ✓' : 'Copy'}
                  </button>
                </div>
                <button
                    className="analytics-button"
                    onClick={() => setShowAnalytics(true)}
                >
                    View analytics →
                </button>

                <div className="compression-section">
                  <div className="compression-heading">
                    <p className="section-label">URL COMPRESSION</p>
                    <span className="compression-result">
                      {compressionText}
                    </span>
                  </div>

                  <div className="comparison-row">
                    <div className="comparison-label">
                      <span>Before</span>
                      <strong>{originalLength} chars</strong>
                    </div>
                    <div className="comparison-track">
                      <div className="before-bar" />
                    </div>
                  </div>

                  <div className="comparison-row">
                    <div className="comparison-label">
                      <span>After</span>
                      <strong>{shortLength} chars</strong>
                    </div>
                    <div className="comparison-track">
                      <div
                        className="after-bar"
                        style={{ width: `${afterWidth}%` }}
                      />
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
                      <a
                        href={qrImage}
                        download="shortly-qr-code.png"
                        className="download-link"
                      >
                        Download QR
                      </a>
                    )}
                  </div>

                  <div className="qr-container">
                    <QRCode
                      value={result.shortUrl}
                      size={135}
                      bgColor="#FFFFFF"
                      fgColor="#171A18"
                    />
                  </div>
                </div>
              </section>
            ) : (
              <div className="result-placeholder">
                <div className="placeholder-icon">↗</div>
                <p className="section-label">YOUR RESULT</p>
                <h2>Your shorter link will appear here.</h2>
                <p>
                  Enter a destination URL and hit Shorten URL to get started.
                </p>
                <div className="placeholder-divider" />
                <div className="placeholder-detail">
                  <span>01</span>
                  <p>Generate a short link</p>
                </div>
                <div className="placeholder-detail">
                  <span>02</span>
                  <p>Compare URL lengths</p>
                </div>
                <div className="placeholder-detail">
                  <span>03</span>
                  <p>Copy or scan your link</p>
                </div>
              </div>
            )}
          </section>

        </main>
      </Loading>
    </div>
  )

}

export default App

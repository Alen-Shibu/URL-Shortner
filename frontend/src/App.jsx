import { useState } from 'react'
import Loading from './components/Loading'
import Analytics from './components/Analytics'
import CreateLinkForm from './components/CreateLinkForm'
import LinkResult from './components/LinkResult'

function App() {
  const [result, setResult] = useState(null)
  const [qrImage, setQrImage] = useState('')
  const [showAnalytics, setShowAnalytics] = useState(false)
  const [theme, setTheme] = useState(
    () => localStorage.getItem('urlshortener-theme') || 'light'
  )

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    setTheme(nextTheme)
    localStorage.setItem('urlshortener-theme', nextTheme)
  }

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
            onClick={toggleTheme}
            aria-label="Toggle colour theme"
            title="Toggle theme"
          >
            {theme === 'light' ? '☾' : '☀'}
          </button>
        </header>

        <main className="main-content page-layout">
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

            <CreateLinkForm
              onLinkCreated={(newLink) => {
                setResult(newLink)
                setQrImage('')
                setShowAnalytics(false)
              }}
              onQrCreated={setQrImage}
            />

            <p className="left-footer">Simple links. Nothing more.</p>
          </section>

          <section className="right-column">
            {showAnalytics && result ? (
              <Analytics
                shortUrl={result.shortUrl}
                onBack={() => setShowAnalytics(false)}
              />
            ) : result ? (
              <LinkResult
                result={result}
                qrImage={qrImage}
                onViewAnalytics={() => setShowAnalytics(true)}
              />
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

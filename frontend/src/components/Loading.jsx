
import { useEffect, useState } from 'react'
import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_BACKEND_URL

const Loading = ({ children }) => {
  const [serverAwake, setServerAwake] = useState(false)
  const [wakeError, setWakeError] = useState(false)
  const [wakeMessage, setWakeMessage] = useState('Connecting to server...')

  useEffect(() => {
    const messageTimer = setTimeout(() => {
      setWakeMessage(
        'Waking up the server. This can take up to a minute on first load...'
      )
    }, 5000)

    const pingServer = async () => {
      try {
        await axios.get(`${API_BASE_URL}/health`, {
          timeout: 60000
        })

        setServerAwake(true)
      } catch (error) {
        console.error(error)
        setWakeError(true)
      } finally {
        clearTimeout(messageTimer)
      }
    }

    pingServer()

    return () => clearTimeout(messageTimer)
  }, [])

  if (!serverAwake) {
    return (
      <div className="loading-screen">
        {wakeError ? (
          <>
            <p>Couldn't reach the server.</p>

            <button
              className="shorten-button"
              onClick={() => window.location.reload()}
            >
              Retry
            </button>
          </>
        ) : (
          <>
            <div className="loading-indicator" />
            <p>{wakeMessage}</p>
          </>
        )}
      </div>
    )
  }

  return children
}

export default Loading

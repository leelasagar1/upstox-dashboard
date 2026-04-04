import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { Suspense, lazy, useEffect, useState } from 'react'
import { getStatus, getHoldings, isAuthError, logout } from './api'
import type { AuthStatus, Holding } from './types'
import Header from './components/Header'
import Login from './pages/Login'

const Portfolio = lazy(() => import('./pages/Portfolio'))
const Research = lazy(() => import('./pages/Research'))
const Decisions = lazy(() => import('./pages/Decisions'))
const Watchlist = lazy(() => import('./pages/Watchlist'))
const ChatAssistant = lazy(() => import('./components/ChatAssistant'))

function PageFallback() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="card space-y-3">
            <div className="skeleton h-5 w-28 rounded" />
            <div className="skeleton h-8 w-36 rounded" />
          </div>
        ))}
      </div>
      <div className="card space-y-3">
        <div className="skeleton h-6 w-40 rounded" />
        <div className="skeleton h-56 w-full rounded" />
      </div>
    </div>
  )
}

export default function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null)
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [authMessage, setAuthMessage] = useState('')
  const navigate = useNavigate()

  async function fetchAuth() {
    try {
      const s = await getStatus()
      if (!s.logged_in) {
        setHoldings([])
        setAuth(s)
        return
      }

      try {
        const nextHoldings = await getHoldings()
        setHoldings(Array.isArray(nextHoldings) ? nextHoldings : [])
        setAuth(s)
        setAuthMessage('')
      } catch (error) {
        if (isAuthError(error)) {
          await logout().catch(() => {})
          setHoldings([])
          setAuth({
            ...s,
            logged_in: false,
            user_name: null,
            user_id: null,
            email: null,
          })
          setAuthMessage('Your Upstox session expired. Please log in again.')
          return
        }

        setAuth(s)
      }
    } catch {
      setAuth({
        has_credentials: false,
        logged_in: false,
        user_name: null,
        user_id: null,
        email: null,
        client_id: null,
        oauth_callback_url: null,
      })
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const authParam = params.get('auth')
    const authErrorMessage = params.get('message')
    if (authParam === 'error') {
      setAuthMessage(authErrorMessage || 'Upstox login did not complete. Check your redirect URL and try again.')
      navigate('/', { replace: true })
    } else if (authParam === 'success') {
      setAuthMessage('')
      fetchAuth().then(() => navigate('/', { replace: true }))
      return
    }
    fetchAuth()
  }, [])

  if (!auth) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <div className="skeleton w-48 h-6 rounded" />
      </div>
    )
  }

  if (!auth.logged_in) {
    return <Login auth={auth} onAuthChange={fetchAuth} authMessage={authMessage} />
  }

  return (
    <div className="min-h-screen bg-bg-primary">
      <Header auth={auth} onLogout={fetchAuth} />
      <main className="max-w-[1600px] mx-auto px-4 py-6">
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<Portfolio />} />
            <Route path="/research/:symbol" element={<Research holdings={holdings} />} />
            <Route path="/research" element={<Research holdings={holdings} />} />
            <Route path="/decisions" element={<Decisions />} />
            <Route path="/watchlist" element={<Watchlist />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      <Suspense fallback={null}>
        <ChatAssistant holdings={holdings} />
      </Suspense>
    </div>
  )
}

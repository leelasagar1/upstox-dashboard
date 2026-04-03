import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { getStatus, getHoldings } from './api'
import type { AuthStatus, Holding } from './types'
import Header from './components/Header'
import Login from './pages/Login'
import Portfolio from './pages/Portfolio'
import Research from './pages/Research'
import Decisions from './pages/Decisions'
import Watchlist from './pages/Watchlist'
import ChatAssistant from './components/ChatAssistant'

export default function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null)
  const [holdings, setHoldings] = useState<Holding[]>([])
  const navigate = useNavigate()

  async function fetchAuth() {
    try {
      const s = await getStatus()
      setAuth(s)
      if (s.logged_in) {
        getHoldings().then(setHoldings).catch(() => {})
      }
    } catch {
      setAuth({ has_credentials: false, logged_in: false, user_name: null, user_id: null, email: null, client_id: null })
    }
  }

  useEffect(() => {
    fetchAuth()
    const params = new URLSearchParams(window.location.search)
    if (params.get('auth') === 'success') {
      fetchAuth().then(() => navigate('/', { replace: true }))
    }
  }, [])

  if (!auth) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <div className="skeleton w-48 h-6 rounded" />
      </div>
    )
  }

  if (!auth.logged_in) {
    return <Login auth={auth} onAuthChange={fetchAuth} />
  }

  return (
    <div className="min-h-screen bg-bg-primary">
      <Header auth={auth} onLogout={fetchAuth} />
      <main className="max-w-[1600px] mx-auto px-4 py-6">
        <Routes>
          <Route path="/" element={<Portfolio />} />
          <Route path="/research/:symbol" element={<Research holdings={holdings} />} />
          <Route path="/research" element={<Research holdings={holdings} />} />
          <Route path="/decisions" element={<Decisions />} />
          <Route path="/watchlist" element={<Watchlist />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <ChatAssistant holdings={holdings} />
    </div>
  )
}

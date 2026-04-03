import { useState } from 'react'
import { TrendingUp, Key, LogIn, CheckCircle, AlertCircle, ExternalLink } from 'lucide-react'
import { saveCredentials } from '../api'
import type { AuthStatus } from '../types'

interface Props {
  auth: AuthStatus
  onAuthChange: () => void
}

export default function Login({ auth, onAuthChange }: Props) {
  const [clientId, setClientId] = useState(auth.client_id || '')
  const [clientSecret, setClientSecret] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const loginUrl = `https://api.upstox.com/v2/login/authorization/dialog?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent('http://localhost:7655/callback')}`

  async function handleSave() {
    if (!clientId.trim() || !clientSecret.trim()) {
      setError('Both Client ID and Client Secret are required.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await saveCredentials(clientId.trim(), clientSecret.trim())
      setSaved(true)
      onAuthChange()
    } catch (e) {
      setError('Failed to save credentials.')
    } finally {
      setSaving(false)
    }
  }

  const hasCreds = auth.has_credentials || saved

  return (
    <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center p-4">
      {/* Logo */}
      <div className="flex items-center gap-3 mb-10">
        <div className="w-12 h-12 bg-accent-blue/20 rounded-2xl flex items-center justify-center">
          <TrendingUp size={22} className="text-accent-blue" />
        </div>
        <div>
          <div className="text-2xl font-bold text-text-primary">Upstox<span className="text-accent-blue">Pro</span></div>
          <div className="text-text-muted text-sm">Portfolio & Research Dashboard</div>
        </div>
      </div>

      <div className="w-full max-w-md space-y-4">
        {/* Step 1 — Credentials */}
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${hasCreds ? 'bg-accent-green/20 text-accent-green' : 'bg-accent-blue/20 text-accent-blue'}`}>
              {hasCreds ? '✓' : '1'}
            </div>
            <h2 className="font-semibold text-text-primary">API Credentials</h2>
            <a href="https://developer.upstox.com/" target="_blank" rel="noopener noreferrer"
              className="ml-auto text-accent-blue text-xs flex items-center gap-1 hover:underline">
              Get API Keys <ExternalLink size={11} />
            </a>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-text-muted text-xs uppercase tracking-wider mb-1 block">Client ID</label>
              <input
                value={clientId}
                onChange={e => setClientId(e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 font-mono"
              />
            </div>
            <div>
              <label className="text-text-muted text-xs uppercase tracking-wider mb-1 block">Client Secret</label>
              <input
                type="password"
                value={clientSecret}
                onChange={e => setClientSecret(e.target.value)}
                placeholder="Your client secret"
                className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 font-mono"
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 text-accent-red text-xs">
                <AlertCircle size={13} /> {error}
              </div>
            )}

            <button
              onClick={handleSave}
              disabled={saving}
              className="w-full flex items-center justify-center gap-2 bg-accent-blue/20 hover:bg-accent-blue/30 border border-accent-blue/30 text-accent-blue rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-50"
            >
              <Key size={14} />
              {saving ? 'Saving…' : saved ? 'Credentials Saved' : 'Save Credentials'}
            </button>

            {saved && (
              <div className="flex items-center gap-2 text-accent-green text-xs">
                <CheckCircle size={13} /> Credentials saved. Now login with Upstox below.
              </div>
            )}
          </div>
        </div>

        {/* Step 2 — OAuth Login */}
        <div className={`card ${!hasCreds ? 'opacity-40 pointer-events-none' : ''}`}>
          <div className="flex items-center gap-2 mb-4">
            <div className="w-6 h-6 rounded-full bg-accent-purple/20 text-accent-purple flex items-center justify-center text-xs font-bold">2</div>
            <h2 className="font-semibold text-text-primary">Login with Upstox</h2>
          </div>
          <p className="text-text-secondary text-sm mb-4">
            You'll be redirected to Upstox to authorise this dashboard. After login, you'll be brought back automatically.
          </p>
          <a
            href={loginUrl}
            className="flex items-center justify-center gap-2 bg-accent-purple hover:bg-accent-purple/80 text-white rounded-xl py-3 font-medium text-sm transition-colors"
          >
            <LogIn size={15} />
            Login with Upstox
          </a>
        </div>

        <p className="text-text-muted text-xs text-center">
          Your credentials are stored locally on your machine only.
        </p>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { BookMarked, Plus, Save, Trash2, Search } from 'lucide-react'
import { getAllDecisions, saveDecision, getHoldings } from '../api'
import type { Decision, Holding } from '../types'

interface SavedDecision {
  action: string
  thesis: string
  triggers: string
  notes: string
  updated_at: string
  symbol?: string
}

export default function Decisions() {
  const [decisions, setDecisions] = useState<Record<string, SavedDecision>>({})
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [selectedSymbol, setSelectedSymbol] = useState('')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({ action: '', thesis: '', triggers: '', notes: '' })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const [d, h] = await Promise.all([getAllDecisions(), getHoldings()])
        setDecisions(d || {})
        setHoldings(h || [])
        if (h && h.length > 0) setSelectedSymbol(h[0].trading_symbol)
      } catch {}
      setLoading(false)
    }
    load()
  }, [])

  async function handleSave() {
    if (!selectedSymbol) return
    setSaving(true)
    setSaved(false)
    try {
      await saveDecision(selectedSymbol, form)
      setDecisions(prev => ({ ...prev, [selectedSymbol]: { ...form, updated_at: new Date().toISOString() } }))
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {}
    setSaving(false)
  }

  function selectEntry(symbol: string) {
    setSelectedSymbol(symbol)
    const existing = decisions[symbol]
    if (existing) {
      setForm({ action: existing.action || '', thesis: existing.thesis || '', triggers: existing.triggers || '', notes: existing.notes || '' })
    } else {
      setForm({ action: '', thesis: '', triggers: '', notes: '' })
    }
    setSaved(false)
  }

  const symbols = Object.keys(decisions)
  const filteredHoldings = holdings.filter(h =>
    h.trading_symbol.toLowerCase().includes(search.toLowerCase())
  )

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-8 w-48" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="skeleton h-64" />
          <div className="skeleton h-64 lg:col-span-2" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 fade-in">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-accent-blue/10 flex items-center justify-center">
          <BookMarked size={16} className="text-accent-blue" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-text-primary">Investment Decisions</h1>
          <p className="text-text-muted text-sm">Track your thesis, triggers, and notes per position.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Symbol list */}
        <div className="card">
          <h2 className="font-semibold text-text-primary mb-3">Positions</h2>
          <input
            type="text"
            placeholder="Search..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 mb-3 transition-colors"
          />
          <div className="space-y-1 max-h-[400px] overflow-y-auto">
            {filteredHoldings.map(h => (
              <button
                key={h.trading_symbol}
                onClick={() => selectEntry(h.trading_symbol)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                  selectedSymbol === h.trading_symbol ? 'bg-accent-blue/15 border border-accent-blue/30' : 'hover:bg-bg-hover'
                }`}
              >
                <div>
                  <div className="text-text-primary text-sm font-medium">{h.trading_symbol}</div>
                  <div className="text-text-muted text-xs truncate max-w-[120px]">{h.company_name || h.exchange}</div>
                </div>
                {decisions[h.trading_symbol] && (
                  <div className="w-2 h-2 rounded-full bg-accent-blue shrink-0" />
                )}
              </button>
            ))}
            {filteredHoldings.length === 0 && (
              <p className="text-text-muted text-sm text-center py-4">No positions found.</p>
            )}
          </div>
        </div>

        {/* Decision form */}
        <div className="lg:col-span-2 card">
          {selectedSymbol ? (
            <>
              <div className="flex items-center justify-between mb-5">
                <h2 className="font-semibold text-text-primary">
                  Decision — <span className="text-accent-blue number-font">{selectedSymbol}</span>
                </h2>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-2 bg-accent-blue hover:bg-accent-blue/80 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  <Save size={13} />
                  {saving ? 'Saving…' : saved ? 'Saved!' : 'Save Decision'}
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Action</label>
                  <input
                    value={form.action}
                    onChange={e => setForm(f => ({ ...f, action: e.target.value }))}
                    placeholder="e.g. Buy more, Hold, Trim, Sell"
                    className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Investment Thesis</label>
                  <textarea
                    value={form.thesis}
                    onChange={e => setForm(f => ({ ...f, thesis: e.target.value }))}
                    placeholder="Why do you hold or want to trade this position?"
                    rows={4}
                    className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors resize-none"
                  />
                </div>

                <div>
                  <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Exit / Entry Triggers</label>
                  <textarea
                    value={form.triggers}
                    onChange={e => setForm(f => ({ ...f, triggers: e.target.value }))}
                    placeholder="What would cause you to add, trim, or exit?"
                    rows={3}
                    className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors resize-none"
                  />
                </div>

                <div>
                  <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Notes</label>
                  <textarea
                    value={form.notes}
                    onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                    placeholder="Any additional notes, news, or observations..."
                    rows={3}
                    className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors resize-none"
                  />
                </div>

                {decisions[selectedSymbol]?.updated_at && (
                  <p className="text-text-muted text-xs">
                    Last updated: {new Date(decisions[selectedSymbol].updated_at).toLocaleString()}
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-64 text-text-muted">
              <BookMarked size={32} className="mb-3 opacity-30" />
              <p className="text-sm">Select a position to view or edit your decision.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

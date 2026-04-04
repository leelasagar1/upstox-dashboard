import { useEffect, useState } from 'react'
import { BookMarked, Save, AlertCircle, Clock3 } from 'lucide-react'
import { getAllDecisions, saveDecision, getHoldings } from '../api'
import type { Holding } from '../types'

interface SavedDecision {
  action: string
  thesis: string
  triggers: string
  notes: string
  buy_below: string
  trim_above: string
  thesis_break: string
  next_review_date: string
  updated_at: string
}

interface DecisionListItem {
  symbol: string
  subtitle: string
  hasSavedDecision: boolean
  updated_at: string
  isArchived: boolean
}

export default function Decisions() {
  const [decisions, setDecisions] = useState<Record<string, SavedDecision>>({})
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [selectedSymbol, setSelectedSymbol] = useState('')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({
    action: '',
    thesis: '',
    triggers: '',
    notes: '',
    buy_below: '',
    trim_above: '',
    thesis_break: '',
    next_review_date: '',
  })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      setError('')
      try {
        const [d, h] = await Promise.all([getAllDecisions(), getHoldings()])
        setDecisions(d || {})
        setHoldings(h || [])
        const firstHolding = h?.[0]?.trading_symbol || ''
        const firstDecision = Object.keys(d || {})[0] || ''
        const initialSymbol = firstHolding || firstDecision
        if (initialSymbol) {
          setSelectedSymbol(initialSymbol)
          const existing = (d || {})[initialSymbol]
          setForm({
            action: existing?.action || '',
            thesis: existing?.thesis || '',
            triggers: existing?.triggers || '',
            notes: existing?.notes || '',
            buy_below: existing?.buy_below || '',
            trim_above: existing?.trim_above || '',
            thesis_break: existing?.thesis_break || '',
            next_review_date: existing?.next_review_date || '',
          })
        }
      } catch {
        setError('Could not load your saved decisions right now. Please refresh and try again.')
      }
      setLoading(false)
    }
    load()
  }, [])

  async function handleSave() {
    if (!selectedSymbol) return
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      await saveDecision(selectedSymbol, form)
      setDecisions(prev => ({ ...prev, [selectedSymbol]: { ...form, updated_at: new Date().toISOString() } }))
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setError(`Could not save your decision for ${selectedSymbol}. Please try again.`)
    }
    setSaving(false)
  }

  function selectEntry(symbol: string) {
    setSelectedSymbol(symbol)
    const existing = decisions[symbol]
    if (existing) {
      setForm({
        action: existing.action || '',
        thesis: existing.thesis || '',
        triggers: existing.triggers || '',
        notes: existing.notes || '',
        buy_below: existing.buy_below || '',
        trim_above: existing.trim_above || '',
        thesis_break: existing.thesis_break || '',
        next_review_date: existing.next_review_date || '',
      })
    } else {
      setForm({
        action: '',
        thesis: '',
        triggers: '',
        notes: '',
        buy_below: '',
        trim_above: '',
        thesis_break: '',
        next_review_date: '',
      })
    }
    setSaved(false)
  }

  const holdingsBySymbol = new Map(holdings.map(h => [h.trading_symbol, h]))
  const decisionSymbols = Object.keys(decisions)
  const mergedSymbols = Array.from(new Set([...holdings.map(h => h.trading_symbol), ...decisionSymbols]))
  const normalizedSearch = search.trim().toLowerCase()
  const listItems: DecisionListItem[] = mergedSymbols
    .map(symbol => {
      const holding = holdingsBySymbol.get(symbol)
      const savedDecision = decisions[symbol]
      return {
        symbol,
        subtitle: holding?.company_name || holding?.exchange || 'Saved decision',
        hasSavedDecision: !!savedDecision,
        updated_at: savedDecision?.updated_at || '',
        isArchived: !holding,
      }
    })
    .filter(item =>
      !normalizedSearch ||
      item.symbol.toLowerCase().includes(normalizedSearch) ||
      item.subtitle.toLowerCase().includes(normalizedSearch)
    )
    .sort((a, b) => {
      if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1
      if (a.hasSavedDecision !== b.hasSavedDecision) return a.hasSavedDecision ? -1 : 1
      if (a.updated_at && b.updated_at) return b.updated_at.localeCompare(a.updated_at)
      return a.symbol.localeCompare(b.symbol)
    })

  const activeItems = listItems.filter(item => !item.isArchived)
  const archivedItems = listItems.filter(item => item.isArchived)

  function renderList(items: DecisionListItem[], emptyLabel: string) {
    if (items.length === 0) {
      return <p className="text-text-muted text-sm text-center py-4">{emptyLabel}</p>
    }

    return items.map(item => (
      <button
        key={item.symbol}
        onClick={() => selectEntry(item.symbol)}
        className={`w-full flex items-start justify-between gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
          selectedSymbol === item.symbol ? 'bg-accent-blue/15 border border-accent-blue/30' : 'hover:bg-bg-hover'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="text-text-primary text-sm font-medium">{item.symbol}</div>
            {item.isArchived && (
              <span className="badge-yellow text-[10px]">Archived</span>
            )}
          </div>
          <div className="text-text-muted text-xs truncate">{item.subtitle}</div>
          {item.updated_at && (
            <div className="text-text-muted text-[11px] mt-1 flex items-center gap-1">
              <Clock3 size={10} />
              Updated {new Date(item.updated_at).toLocaleDateString()}
            </div>
          )}
        </div>
        {item.hasSavedDecision && (
          <div className="w-2 h-2 rounded-full bg-accent-blue shrink-0 mt-1.5" />
        )}
      </button>
    ))
  }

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

      {error && (
        <div className="flex items-start gap-3 bg-accent-red/10 border border-accent-red/20 rounded-xl p-4">
          <AlertCircle size={16} className="text-accent-red mt-0.5 shrink-0" />
          <p className="text-accent-red text-sm">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Symbol list */}
        <div className="card">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="font-semibold text-text-primary">Symbols</h2>
            <span className="text-text-muted text-xs">
              {activeItems.length} active · {archivedItems.length} archived
            </span>
          </div>
          <input
            type="text"
            placeholder="Search symbols or companies..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 mb-3 transition-colors"
          />
          <div className="space-y-4 max-h-[480px] overflow-y-auto pr-1">
            <div>
              <p className="text-text-muted text-[11px] uppercase tracking-wider mb-2">Active Holdings</p>
              <div className="space-y-1">
                {renderList(activeItems, 'No active holdings match your search.')}
              </div>
            </div>
            <div>
              <p className="text-text-muted text-[11px] uppercase tracking-wider mb-2">Archived Decisions</p>
              <div className="space-y-1">
                {renderList(archivedItems, 'No archived decisions match your search.')}
              </div>
            </div>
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                    <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Next Review Date</label>
                    <input
                      type="date"
                      value={form.next_review_date}
                      onChange={e => setForm(f => ({ ...f, next_review_date: e.target.value }))}
                      className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-blue/50 transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Buy Below</label>
                    <input
                      value={form.buy_below}
                      onChange={e => setForm(f => ({ ...f, buy_below: e.target.value }))}
                      placeholder="e.g. ₹2,450 or 18x P/E"
                      className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Trim Above</label>
                    <input
                      value={form.trim_above}
                      onChange={e => setForm(f => ({ ...f, trim_above: e.target.value }))}
                      placeholder="e.g. ₹3,100 or when valuation is stretched"
                      className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors"
                    />
                  </div>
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
                  <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Thesis Breaks If</label>
                  <textarea
                    value={form.thesis_break}
                    onChange={e => setForm(f => ({ ...f, thesis_break: e.target.value }))}
                    placeholder="What would prove the original thesis wrong?"
                    rows={3}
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

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Star, Trash2, TrendingUp, TrendingDown, Search, RefreshCw, ExternalLink } from 'lucide-react'
import { getWatchlist, removeFromWatchlist, addToWatchlist, fetchStockSearch, fetchQuoteSummary } from '../api'
import type { WatchlistItem } from '../types'

interface QuoteSnap {
  price: number
  change: number
  changePct: number
  name: string
  currency: string
}

function timeAgo(dateStr: string): string {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`
  return new Date(dateStr).toLocaleDateString()
}

export default function Watchlist() {
  const navigate = useNavigate()
  const [items, setItems] = useState<WatchlistItem[]>([])
  const [quotes, setQuotes] = useState<Record<string, QuoteSnap>>({})
  const [loading, setLoading] = useState(true)
  const [quotesLoading, setQuotesLoading] = useState(false)
  const [pageError, setPageError] = useState('')
  const [actionError, setActionError] = useState('')

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Array<{ symbol: string; name: string; exchange: string }>>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)

  async function loadItems() {
    setLoading(true)
    setPageError('')
    try {
      const list = await getWatchlist()
      setItems(list)
    } catch {
      setPageError('Could not load your watchlist right now. Please try again.')
    }
    setLoading(false)
  }

  async function loadQuotes(list: WatchlistItem[]) {
    if (list.length === 0) return
    setQuotesLoading(true)
    setActionError('')
    const settled = await Promise.allSettled(list.map(item => fetchQuoteSummary(item.symbol)))
    const snap: Record<string, QuoteSnap> = {}
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        const { quote } = r.value
        snap[list[i].symbol] = {
          price: quote.regularMarketPrice,
          change: quote.regularMarketChange,
          changePct: quote.regularMarketChangePercent,
          name: quote.longName || quote.shortName || list[i].symbol,
          currency: quote.currency || 'USD',
        }
      }
    })
    setQuotes(snap)
    if (settled.every(result => result.status === 'rejected')) {
      setActionError('Prices are temporarily unavailable. You can still open research pages from the watchlist.')
    }
    setQuotesLoading(false)
  }

  useEffect(() => { loadItems() }, [])
  useEffect(() => { if (items.length > 0) loadQuotes(items) }, [items])

  useEffect(() => {
    if (!query.trim()) { setResults([]); return }
    const t = setTimeout(async () => {
      setSearchLoading(true)
      try {
        const r = await fetchStockSearch(query)
        setResults(r.slice(0, 8))
      } catch { setResults([]) }
      setSearchLoading(false)
    }, 250)
    return () => clearTimeout(t)
  }, [query])

  async function addItem(symbol: string, name: string) {
    if (items.some(i => i.symbol === symbol)) return
    setAdding(symbol)
    setActionError('')
    try {
      await addToWatchlist(symbol, name)
      setItems(prev => [{ symbol, name, added_at: new Date().toISOString() }, ...prev])
      setQuery('')
      setResults([])
    } catch {
      setActionError(`Could not add ${symbol} to your watchlist. Please try again.`)
    }
    setAdding(null)
  }

  async function removeItem(symbol: string) {
    setActionError('')
    try {
      await removeFromWatchlist(symbol)
      setItems(prev => prev.filter(i => i.symbol !== symbol))
      setQuotes(prev => { const q = { ...prev }; delete q[symbol]; return q })
    } catch {
      setActionError(`Could not remove ${symbol} from your watchlist. Please try again.`)
    }
  }

  return (
    <div className="space-y-6 fade-in">
      {pageError && (
        <div className="flex items-start justify-between gap-3 bg-accent-red/10 border border-accent-red/20 rounded-xl p-4">
          <p className="text-accent-red text-sm">{pageError}</p>
          <button
            onClick={loadItems}
            className="text-xs text-accent-red hover:text-accent-red/80 underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {actionError && !pageError && (
        <div className="bg-accent-yellow/10 border border-accent-yellow/20 rounded-xl p-4 text-accent-yellow text-sm">
          {actionError}
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary flex items-center gap-2">
            <Star size={20} className="text-accent-yellow" fill="currentColor" />
            Watchlist
          </h1>
          <p className="text-text-muted text-sm mt-0.5">{items.length} stock{items.length !== 1 ? 's' : ''} being watched</p>
        </div>

        {/* Search to add */}
        <div className="relative w-full max-w-sm">
          <div className="flex items-center gap-2 bg-bg-hover border border-bg-border rounded-xl px-3 py-2 focus-within:border-accent-blue/50 transition-colors">
            {searchLoading
              ? <RefreshCw size={14} className="text-text-muted animate-spin shrink-0" />
              : <Search size={14} className="text-text-muted shrink-0" />}
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Add a stock — e.g. RELIANCE.NS, AAPL…"
              className="bg-transparent text-sm text-text-primary placeholder-text-muted outline-none w-full"
            />
          </div>
          {results.length > 0 && (
            <div className="absolute top-full mt-1 left-0 right-0 z-50 bg-bg-card border border-bg-border rounded-xl shadow-2xl overflow-hidden">
              {results.map(r => (
                <button
                  key={r.symbol}
                  disabled={adding === r.symbol || items.some(i => i.symbol === r.symbol)}
                  onClick={() => addItem(r.symbol, r.name)}
                  className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-bg-hover transition-colors text-left disabled:opacity-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-md bg-accent-yellow/10 flex items-center justify-center shrink-0">
                      <span className="text-accent-yellow text-xs font-bold">{r.symbol.slice(0, 2)}</span>
                    </div>
                    <div>
                      <div className="text-text-primary text-sm font-medium">{r.symbol}</div>
                      <div className="text-text-muted text-xs truncate max-w-[160px]">{r.name}</div>
                    </div>
                  </div>
                  <span className="text-xs text-text-muted">{items.some(i => i.symbol === r.symbol) ? 'Added' : '+ Add'}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Loading skeletons */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="card space-y-3">
              <div className="skeleton w-20 h-5 rounded" />
              <div className="skeleton w-32 h-4 rounded" />
              <div className="skeleton w-16 h-6 rounded" />
            </div>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && items.length === 0 && (
        <div className="card flex flex-col items-center justify-center py-20 text-center gap-4">
          <Star size={36} className="text-text-muted opacity-40" />
          <div>
            <h3 className="text-text-primary font-semibold mb-1">Nothing on your watchlist</h3>
            <p className="text-text-secondary text-sm">Search for a stock above or click the Watch button on the Research page.</p>
          </div>
        </div>
      )}

      {/* Watchlist grid */}
      {!loading && items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {items.map(item => {
            const snap = quotes[item.symbol]
            const isUp = snap ? snap.changePct >= 0 : null
            const cSym = snap?.currency === 'INR' ? '₹' : '$'
            return (
              <div key={item.symbol} className="card card-hover group relative">
                <button
                  onClick={e => { e.stopPropagation(); removeItem(item.symbol) }}
                  className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-lg hover:bg-accent-red/10 text-text-muted hover:text-accent-red"
                >
                  <Trash2 size={13} />
                </button>

                <div className="cursor-pointer" onClick={() => {
                  const nseSym = item.symbol.replace(/\.(NS|BO)$/, '')
                  navigate(`/research/${nseSym}`)
                }}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-xl bg-accent-yellow/10 flex items-center justify-center shrink-0">
                      <span className="text-accent-yellow font-bold text-sm">{item.symbol.slice(0, 2)}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-text-primary">{item.symbol}</div>
                      <div className="text-text-muted text-xs truncate">{snap?.name || item.name || '—'}</div>
                    </div>
                  </div>

                  {quotesLoading && !snap ? (
                    <div className="space-y-1.5">
                      <div className="skeleton w-20 h-6 rounded" />
                      <div className="skeleton w-14 h-4 rounded" />
                    </div>
                  ) : snap ? (
                    <div className="mt-2">
                      <div className="number-font text-xl font-bold text-text-primary">
                        {cSym}{snap.price.toFixed(2)}
                      </div>
                      <div className={`flex items-center gap-1 text-sm number-font mt-0.5 ${isUp ? 'positive' : 'negative'}`}>
                        {isUp ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                        {isUp ? '+' : ''}{snap.change.toFixed(2)} ({isUp ? '+' : ''}{snap.changePct.toFixed(2)}%)
                      </div>
                    </div>
                  ) : (
                    <div className="text-text-muted text-sm mt-2">Price unavailable</div>
                  )}

                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-bg-border/50">
                    <span className="text-text-muted text-xs">Added {timeAgo(item.added_at)}</span>
                    <span className="flex items-center gap-1 text-accent-blue text-xs">
                      Research <ExternalLink size={10} />
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {items.length > 0 && (
        <div className="flex justify-center">
          <button
            onClick={() => loadQuotes(items)}
            disabled={quotesLoading}
            className="flex items-center gap-2 text-xs text-text-muted hover:text-text-secondary border border-bg-border hover:border-bg-hover rounded-xl px-4 py-2 transition-colors"
          >
            <RefreshCw size={11} className={quotesLoading ? 'animate-spin' : ''} />
            Refresh prices
          </button>
        </div>
      )}
    </div>
  )
}

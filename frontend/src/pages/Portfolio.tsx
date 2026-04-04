import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { TrendingUp, TrendingDown, DollarSign, RefreshCw, ArrowUpRight, Wallet, AlertCircle } from 'lucide-react'
import { getHoldings, getPositions, getFunds, fmtINR, fmtINRFull, fmtPct, getApiErrorMessage, isAuthError, logout } from '../api'
import type { Holding, Position, Funds } from '../types'
import PortfolioSummaryBar from '../components/PortfolioSummary'
import AllocationChart from '../components/AllocationChart'
import HoldingsTable from '../components/HoldingsTable'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'

const COLORS = ['#4f8ef7','#22c55e','#f59e0b','#a855f7','#06b6d4','#f97316','#ec4899','#84cc16','#6366f1','#14b8a6']

function Sk({ w = 'w-24', h = 'h-4' }: { w?: string; h?: string }) {
  return <div className={`skeleton ${w} ${h} rounded`} />
}

function GainTooltip({ active, payload }: { active?: boolean; payload?: Array<{ value: number; payload: { name: string } }> }) {
  if (!active || !payload?.length) return null
  const d = payload[0]
  const pos = d.value >= 0
  return (
    <div className="bg-bg-card border border-bg-border rounded-lg p-3 shadow-xl">
      <p className="font-semibold text-text-primary text-sm">{d.payload.name}</p>
      <p className={`text-xs number-font mt-1 ${pos ? 'positive' : 'negative'}`}>
        {pos ? '+' : '-'}₹{Math.abs(d.value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </p>
    </div>
  )
}

export default function Portfolio() {
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [funds, setFunds] = useState<Funds | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sessionExpired, setSessionExpired] = useState(false)
  const [reauthenticating, setReauthenticating] = useState(false)
  const [tab, setTab] = useState<'holdings' | 'positions'>('holdings')
  const navigate = useNavigate()

  async function load() {
    setLoading(true)
    setError('')
    setSessionExpired(false)
    let authFailed = false
    try {
      const [h, p] = await Promise.all([getHoldings(), getPositions()])
      setHoldings(Array.isArray(h) ? h : [])
      setPositions(Array.isArray(p) ? p : [])
    } catch (e) {
      authFailed = isAuthError(e)
      setSessionExpired(authFailed)
      setError(getApiErrorMessage(e, 'Failed to load portfolio data.'))
    } finally {
      setLoading(false)
    }
    // Funds load independently — failure won't block the portfolio
    if (!authFailed) {
      getFunds().then(setFunds).catch(() => {})
    }
  }

  useEffect(() => { load() }, [])

  async function handleReconnect() {
    setReauthenticating(true)
    try {
      await logout()
    } catch {
      // Reloading still lets the app fall back to the login flow.
    } finally {
      window.location.href = '/'
    }
  }

  const totalInvested = holdings.reduce((s, h) => s + h.average_price * h.quantity, 0)
  const totalCurrent = holdings.reduce((s, h) => s + h.last_price * h.quantity, 0)
  const totalPnL = holdings.reduce((s, h) => s + h.pnl, 0)
  const totalPnLPct = totalInvested > 0 ? (totalPnL / totalInvested) * 100 : 0
  const dayPnL = holdings.reduce((s, h) => s + (h.day_change * h.quantity), 0)
  const positionPnL = positions.reduce((s, p) => s + p.pnl, 0)
  const sortedPositions = positions.filter(p => p.quantity !== 0)

  // Return bar chart data — top performers
  const chartData = [...holdings]
    .sort((a, b) => b.pnl - a.pnl)
    .slice(0, 12)
    .map(h => ({
      name: h.trading_symbol,
      value: parseFloat(h.pnl.toFixed(2)),
      pct: (h.pnl / (h.average_price * h.quantity)) * 100,
    }))

  if (loading) return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => <div key={i} className="stat-card"><Sk w="w-28" /><Sk w="w-36 mt-3" h="h-7" /></div>)}
      </div>
      <div className="card"><Sk w="w-full" h="h-64" /></div>
    </div>
  )

  return (
    <div className="space-y-6 fade-in">
      {error && (
        <div className="flex items-start gap-3 bg-accent-red/10 border border-accent-red/20 rounded-xl p-4">
          <AlertCircle size={16} className="text-accent-red mt-0.5 shrink-0" />
          <div className="flex-1">
            <p className="text-accent-red text-sm">{error}</p>
            {sessionExpired && (
              <button
                onClick={handleReconnect}
                disabled={reauthenticating}
                className="mt-3 text-xs text-accent-red hover:text-accent-red/80 transition-colors disabled:opacity-60"
              >
                {reauthenticating ? 'Opening login…' : 'Clear session and log in again'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Portfolio Summary */}
      <PortfolioSummaryBar holdings={holdings} funds={funds?.equity?.available_margin} />

      {/* Charts row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <AllocationChart holdings={holdings} />

        {/* Total Return Bar Chart */}
        <div className="card">
          <h2 className="font-semibold text-text-primary mb-4">Total Return by Position</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#8888a8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={v => `₹${Math.abs(v) >= 1000 ? (v / 1000).toFixed(0) + 'k' : v}`}
                  tick={{ fill: '#8888a8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={50}
                />
                <Tooltip content={<GainTooltip />} />
                <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={index}
                      fill={entry.value >= 0 ? '#22c55e' : '#f43f5e'}
                      opacity={0.85}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top performers / Underperformers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card">
          <h3 className="text-text-secondary text-sm font-medium mb-3">Top Gainers</h3>
          <div className="space-y-2">
            {[...holdings].sort((a, b) => b.pnl - a.pnl).slice(0, 5).map(h => {
              const ret = h.average_price > 0 ? (h.pnl / (h.average_price * h.quantity)) * 100 : 0
              return (
                <button key={h.trading_symbol}
                  onClick={() => navigate(`/research/${h.trading_symbol}`)}
                  className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-bg-hover/50 transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-md bg-accent-green/10 flex items-center justify-center">
                      <span className="text-accent-green text-xs font-bold">{h.trading_symbol.slice(0, 2)}</span>
                    </div>
                    <span className="text-text-primary text-sm font-medium">{h.trading_symbol}</span>
                  </div>
                  <span className="badge-green number-font">{fmtPct(ret)}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="card">
          <h3 className="text-text-secondary text-sm font-medium mb-3">Underperformers</h3>
          <div className="space-y-2">
            {[...holdings].sort((a, b) => a.pnl - b.pnl).slice(0, 5).map(h => {
              const ret = h.average_price > 0 ? (h.pnl / (h.average_price * h.quantity)) * 100 : 0
              return (
                <button key={h.trading_symbol}
                  onClick={() => navigate(`/research/${h.trading_symbol}`)}
                  className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-bg-hover/50 transition-colors">
                  <div className="flex items-center gap-2">
                    <div className={`w-7 h-7 rounded-md flex items-center justify-center ${ret < 0 ? 'bg-accent-red/10' : 'bg-accent-yellow/10'}`}>
                      <span className={`text-xs font-bold ${ret < 0 ? 'text-accent-red' : 'text-accent-yellow'}`}>{h.trading_symbol.slice(0, 2)}</span>
                    </div>
                    <span className="text-text-primary text-sm font-medium">{h.trading_symbol}</span>
                  </div>
                  <span className={`number-font text-xs ${ret < 0 ? 'badge-red' : 'badge-yellow'}`}>{fmtPct(ret)}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Tabs — Holdings / Positions */}
      <div>
        <div className="flex gap-1 border-b border-bg-border mb-4">
          {(['holdings', 'positions'] as const).map(t => (
            <button key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2.5 text-sm font-medium capitalize transition-colors ${tab === t ? 'tab-active' : 'tab-inactive'}`}>
              {t} {t === 'holdings' ? `(${holdings.length})` : `(${sortedPositions.length})`}
            </button>
          ))}
        </div>

        {tab === 'holdings' && (
          <HoldingsTable holdings={holdings} />
        )}

        {tab === 'positions' && (
          <div className="card overflow-x-auto fade-in">
            {sortedPositions.length === 0 ? (
              <div className="text-center py-16 text-text-muted">No open intraday positions.</div>
            ) : (
              <table className="w-full min-w-[800px]">
                <thead>
                  <tr className="border-b border-bg-border">
                    {['Stock', 'Product', 'Qty', 'Buy Avg', 'LTP', 'P&L', 'Unrealised', 'Realised'].map(h => (
                      <th key={h} className={`py-3 px-3 text-xs font-medium text-text-muted uppercase tracking-wider ${h === 'Stock' ? 'text-left' : 'text-right'}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedPositions.map(p => (
                    <tr key={p.trading_symbol + p.product}
                      className="border-b border-bg-border/50 hover:bg-bg-hover/40 cursor-pointer transition-colors"
                      onClick={() => navigate(`/research/${p.trading_symbol}`)}>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-accent-orange/10 flex items-center justify-center shrink-0">
                            <span className="text-accent-orange font-bold text-xs">{p.trading_symbol.slice(0, 2)}</span>
                          </div>
                          <div>
                            <div className="font-semibold text-text-primary text-sm">{p.trading_symbol}</div>
                            <div className="text-text-muted text-xs">{p.exchange}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right"><span className="badge-blue">{p.product}</span></td>
                      <td className="py-3.5 px-3 number-font text-text-secondary text-sm text-right">{p.quantity}</td>
                      <td className="py-3.5 px-3 number-font text-text-secondary text-sm text-right">₹{p.average_price?.toFixed(2) ?? '—'}</td>
                      <td className="py-3.5 px-3 number-font text-text-primary text-sm text-right">₹{p.last_price?.toFixed(2) ?? '—'}</td>
                      <td className="py-3.5 px-3 text-right">
                        <span className={`number-font text-sm ${p.pnl >= 0 ? 'positive' : 'negative'}`}>
                          {p.pnl >= 0 ? '+' : ''}{fmtINRFull(p.pnl)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <span className={`number-font text-sm ${p.unrealised >= 0 ? 'positive' : 'negative'}`}>
                          {p.unrealised >= 0 ? '+' : ''}{fmtINRFull(p.unrealised)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <span className={`number-font text-sm ${p.realised >= 0 ? 'positive' : 'negative'}`}>
                          {p.realised >= 0 ? '+' : ''}{fmtINRFull(p.realised)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

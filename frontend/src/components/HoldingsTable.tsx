import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronUp, ChevronDown, ExternalLink, ArrowUpDown } from 'lucide-react'
import type { Holding } from '../types'
import { fmtINR, fmtINRFull, fmtPct } from '../api'

type SortField = 'symbol' | 'currentValue' | 'dayChange' | 'totalPnL' | 'portfolioPct'
type SortDirection = 'asc' | 'desc'

interface Props {
  holdings: Holding[]
  onSelectSymbol?: (symbol: string) => void
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDirection }) {
  if (!active) return <ArrowUpDown size={12} className="text-text-muted" />
  return dir === 'asc' ? <ChevronUp size={12} className="text-accent-blue" /> : <ChevronDown size={12} className="text-accent-blue" />
}

function ColHeader({ field, label, active, dir, align = 'right', onClick }: {
  field: SortField; label: string; active: boolean; dir: SortDirection; align?: 'left' | 'right'; onClick: () => void
}) {
  return (
    <th
      className={`py-3 px-3 text-xs font-medium text-text-muted uppercase tracking-wider cursor-pointer select-none hover:text-text-secondary transition-colors ${align === 'right' ? 'text-right' : 'text-left'}`}
      onClick={onClick}
    >
      <span className="inline-flex items-center gap-1">
        {align === 'right' && <SortIcon active={active} dir={dir} />}
        {label}
        {align === 'left' && <SortIcon active={active} dir={dir} />}
      </span>
    </th>
  )
}

export default function HoldingsTable({ holdings, onSelectSymbol }: Props) {
  const navigate = useNavigate()
  const [sortField, setSortField] = useState<SortField>('currentValue')
  const [sortDir, setSortDir] = useState<SortDirection>('desc')
  const [search, setSearch] = useState('')

  function toggleSort(field: SortField) {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortField(field); setSortDir('desc') }
  }

  function handleRowClick(symbol: string) {
    onSelectSymbol?.(symbol)
    navigate(`/research/${symbol}`)
  }

  const filtered = holdings.filter(h =>
    h.trading_symbol.toLowerCase().includes(search.toLowerCase()) ||
    h.company_name?.toLowerCase().includes(search.toLowerCase())
  )

  const sorted = [...filtered].sort((a, b) => {
    const av = sortField === 'symbol' ? a.trading_symbol : sortField === 'currentValue' ? a.last_price * a.quantity :
      sortField === 'dayChange' ? a.day_change_percentage : sortField === 'totalPnL' ? a.pnl :
        (a.last_price * a.quantity) / (holdings.reduce((s, h) => s + h.last_price * h.quantity, 0) || 1) * 100
    const bv = sortField === 'symbol' ? b.trading_symbol : sortField === 'currentValue' ? b.last_price * b.quantity :
      sortField === 'dayChange' ? b.day_change_percentage : sortField === 'totalPnL' ? b.pnl :
        (b.last_price * b.quantity) / (holdings.reduce((s, h) => s + h.last_price * h.quantity, 0) || 1) * 100
    if (sortField === 'symbol') return sortDir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av))
    return sortDir === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av)
  })

  const totalPortfolio = holdings.reduce((s, h) => s + h.last_price * h.quantity, 0)

  return (
    <div className="card fade-in">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-text-primary">Holdings</h2>
        <input
          type="text"
          placeholder="Search symbol or name..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="bg-bg-hover border border-bg-border rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 w-52 transition-colors"
        />
      </div>

      <div className="overflow-x-auto -mx-4">
        <table className="w-full min-w-[900px]">
          <thead>
            <tr className="border-b border-bg-border">
              <ColHeader field="symbol" label="Symbol" active={sortField === 'symbol'} dir={sortDir} align="left" onClick={() => toggleSort('symbol')} />
              <th className="py-3 px-3 text-xs font-medium text-text-muted uppercase tracking-wider text-left">Qty</th>
              <th className="py-3 px-3 text-xs font-medium text-text-muted uppercase tracking-wider text-right">Avg Cost</th>
              <th className="py-3 px-3 text-xs font-medium text-text-muted uppercase tracking-wider text-right">LTP</th>
              <ColHeader field="currentValue" label="Value" active={sortField === 'currentValue'} dir={sortDir} onClick={() => toggleSort('currentValue')} />
              <ColHeader field="dayChange" label="Day %" active={sortField === 'dayChange'} dir={sortDir} onClick={() => toggleSort('dayChange')} />
              <ColHeader field="totalPnL" label="P&L" active={sortField === 'totalPnL'} dir={sortDir} onClick={() => toggleSort('totalPnL')} />
              <ColHeader field="totalPnL" label="Return %" active={sortField === 'totalPnL'} dir={sortDir} onClick={() => toggleSort('totalPnL')} />
              <ColHeader field="portfolioPct" label="% Port" active={sortField === 'portfolioPct'} dir={sortDir} onClick={() => toggleSort('portfolioPct')} />
              <th className="py-3 px-3 text-xs font-medium text-text-muted uppercase tracking-wider text-right">Research</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((h) => {
              const currentValue = h.last_price * h.quantity
              const investedValue = h.average_price * h.quantity
              const totalReturn = investedValue > 0 ? (h.pnl / investedValue) * 100 : 0
              const portfolioPct = totalPortfolio > 0 ? (currentValue / totalPortfolio) * 100 : 0
              const dayPos = h.day_change >= 0
              const totalPos = h.pnl >= 0

              return (
                <tr
                  key={h.trading_symbol + h.exchange}
                  className="border-b border-bg-border/50 hover:bg-bg-hover/50 cursor-pointer transition-colors group"
                  onClick={() => handleRowClick(h.trading_symbol)}
                >
                  <td className="py-3.5 px-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-accent-blue/10 flex items-center justify-center shrink-0">
                        <span className="text-accent-blue font-bold text-xs">{h.trading_symbol.slice(0, 2)}</span>
                      </div>
                      <div>
                        <div className="font-semibold text-text-primary text-sm">{h.trading_symbol}</div>
                        <div className="text-text-muted text-xs truncate max-w-[160px]">{h.company_name || h.exchange}</div>
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-3 text-sm number-font text-text-secondary text-right">
                    {h.quantity}
                  </td>

                  <td className="py-3.5 px-3 text-sm number-font text-text-secondary text-right">
                    ₹{h.average_price.toFixed(2)}
                  </td>

                  <td className="py-3.5 px-3 text-right">
                    <div className="number-font text-text-primary text-sm">₹{h.last_price.toFixed(2)}</div>
                    <div className={`text-xs number-font ${dayPos ? 'positive' : 'negative'}`}>
                      {dayPos ? '+' : '-'}₹{Math.abs(h.day_change).toFixed(2)}
                    </div>
                  </td>

                  <td className="py-3.5 px-3 number-font text-text-primary font-medium text-right text-sm">
                    {fmtINR(currentValue, 0)}
                  </td>

                  <td className="py-3.5 px-3 text-right">
                    <span className={`text-sm number-font ${dayPos ? 'positive' : 'negative'}`}>
                      {fmtPct(h.day_change_percentage)}
                    </span>
                  </td>

                  <td className="py-3.5 px-3 text-right">
                    <span className={`text-sm number-font ${totalPos ? 'positive' : 'negative'}`}>
                      {totalPos ? '+' : '-'}{fmtINRFull(Math.abs(h.pnl))}
                    </span>
                  </td>

                  <td className="py-3.5 px-3 text-right">
                    <span className={`text-sm number-font px-2 py-0.5 rounded ${totalPos ? 'badge-green' : 'badge-red'}`}>
                      {fmtPct(totalReturn)}
                    </span>
                  </td>

                  <td className="py-3.5 px-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-16 bg-bg-hover rounded-full h-1.5 hidden sm:block">
                        <div
                          className="bg-accent-blue h-1.5 rounded-full"
                          style={{ width: `${Math.min(portfolioPct, 100)}%` }}
                        />
                      </div>
                      <span className="text-sm number-font text-text-secondary w-12 text-right">
                        {portfolioPct.toFixed(1)}%
                      </span>
                    </div>
                  </td>

                  <td className="py-3.5 px-3 text-right">
                    <button
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg hover:bg-accent-blue/10 text-accent-blue"
                      onClick={e => { e.stopPropagation(); handleRowClick(h.trading_symbol) }}
                    >
                      <ExternalLink size={13} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {sorted.length === 0 && (
          <div className="text-center py-12 text-text-muted">No holdings match your search.</div>
        )}
      </div>

      <div className="mt-3 text-text-muted text-xs px-3">
        {sorted.length} of {holdings.length} positions · Click any row to view research
      </div>
    </div>
  )
}

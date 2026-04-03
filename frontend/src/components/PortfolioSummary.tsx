import type { Holding } from '../types'
import { TrendingUp, TrendingDown, DollarSign, Percent, Briefcase } from 'lucide-react'
import { fmtINR, fmtINRFull } from '../api'

interface Props {
  holdings: Holding[]
  funds?: number
}

function StatCard({ label, value, sub, isPositive, isNeutral, icon: Icon, glow }: {
  label: string
  value: string
  sub?: string
  isPositive?: boolean
  isNeutral?: boolean
  icon?: React.ElementType
  glow?: 'green' | 'blue' | null
}) {
  const color = isNeutral ? 'text-text-primary' : isPositive ? 'text-accent-green' : 'text-accent-red'
  return (
    <div className={`stat-card flex flex-col gap-3 ${glow === 'green' ? 'glow-green' : glow === 'blue' ? 'glow-blue' : ''}`}>
      <div className="flex items-center justify-between">
        <span className="text-text-muted text-xs uppercase tracking-wider">{label}</span>
        {Icon && (
          <div className="w-7 h-7 rounded-lg bg-bg-hover flex items-center justify-center">
            <Icon size={13} className="text-text-secondary" />
          </div>
        )}
      </div>
      <div>
        <div className={`number-font text-2xl font-bold ${isNeutral ? 'text-text-primary' : color}`}>
          {value}
        </div>
        {sub && <div className={`text-sm mt-1 ${color}`}>{sub}</div>}
      </div>
    </div>
  )
}

export default function PortfolioSummaryBar({ holdings, funds }: Props) {
  const totalInvested = holdings.reduce((s, h) => s + h.average_price * h.quantity, 0)
  const totalCurrent = holdings.reduce((s, h) => s + h.last_price * h.quantity, 0)
  const totalPnL = holdings.reduce((s, h) => s + h.pnl, 0)
  const totalPnLPct = totalInvested > 0 ? (totalPnL / totalInvested) * 100 : 0
  const dayPnL = holdings.reduce((s, h) => s + h.day_change * h.quantity, 0)
  const dayPos = dayPnL >= 0
  const totalPos = totalPnL >= 0

  return (
    <div className="space-y-4 fade-in">
      {/* Account info */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-accent-blue/10 flex items-center justify-center">
            <Briefcase size={14} className="text-accent-blue" />
          </div>
          <div>
            <div className="text-text-primary font-medium">Upstox Portfolio</div>
            <div className="text-text-muted text-xs">{holdings.length} positions</div>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Portfolio Value"
          value={fmtINR(totalCurrent, 0)}
          isNeutral
          glow="blue"
          icon={DollarSign}
        />
        <StatCard
          label="Today's P&L"
          value={(dayPos ? '+' : '-') + fmtINRFull(Math.abs(dayPnL))}
          isPositive={dayPos}
          glow={dayPos ? 'green' : null}
          icon={dayPos ? TrendingUp : TrendingDown}
        />
        <StatCard
          label="Total P&L"
          value={(totalPos ? '+' : '-') + fmtINRFull(Math.abs(totalPnL))}
          sub={(totalPnL >= 0 ? '+' : '') + fmtINR(totalPnL, 0) + ' (' + (totalPnLPct >= 0 ? '+' : '') + totalPnLPct.toFixed(2) + '%)'}
          isPositive={totalPos}
          glow={totalPos ? 'green' : null}
          icon={totalPos ? TrendingUp : TrendingDown}
        />
        <StatCard
          label="Available Margin"
          value={fmtINR(funds ?? 0, 0)}
          isNeutral
          icon={Percent}
        />
      </div>
    </div>
  )
}

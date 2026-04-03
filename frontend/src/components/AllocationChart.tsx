import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import type { Holding } from '../types'
import { fmtINR } from '../api'

const COLORS = [
  '#4f8ef7', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4',
  '#f97316', '#ec4899', '#84cc16', '#6366f1', '#14b8a6',
  '#ef4444', '#eab308', '#3b82f6', '#8b5cf6', '#10b981',
]

interface CustomTooltipProps {
  active?: boolean
  payload?: Array<{ name: string; value: number; payload: { name: string; value: number; actualValue: number } }>
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload?.length) return null
  const d = payload[0]
  return (
    <div className="bg-bg-card border border-bg-border rounded-lg p-3 shadow-xl">
      <p className="font-semibold text-text-primary text-sm">{d.name}</p>
      <p className="text-text-secondary text-xs mt-1">{d.value.toFixed(1)}% of portfolio</p>
      <p className="text-accent-blue text-xs">{fmtINR(d.payload.actualValue, 0)}</p>
    </div>
  )
}

export default function AllocationChart({ holdings }: { holdings: Holding[] }) {
  const sorted = [...holdings].sort((a, b) => b.last_price * b.quantity - a.last_price * a.quantity)
  const top = sorted.slice(0, 10)
  const others = sorted.slice(10)
  const total = holdings.reduce((s, h) => s + h.last_price * h.quantity, 0)

  const data = top.map(h => ({
    name: h.trading_symbol,
    value: parseFloat(((h.last_price * h.quantity / total) * 100).toFixed(2)),
    actualValue: h.last_price * h.quantity,
  }))

  if (others.length > 0) {
    const otherValue = others.reduce((s, h) => s + h.last_price * h.quantity, 0)
    data.push({ name: `Other (${others.length})`, value: parseFloat(((otherValue / total) * 100).toFixed(2)), actualValue: otherValue })
  }

  return (
    <div className="card fade-in">
      <h2 className="font-semibold text-text-primary mb-4">Portfolio Allocation</h2>
      <div className="flex flex-col lg:flex-row items-center gap-4">
        <div className="w-full lg:w-64 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                paddingAngle={2}
                dataKey="value"
              >
                {data.map((_, index) => (
                  <Cell key={index} fill={COLORS[index % COLORS.length]} stroke="transparent" />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="flex-1 w-full grid grid-cols-1 gap-1.5">
          {data.map((entry, index) => (
            <div key={entry.name} className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-bg-hover/50 transition-colors">
              <div className="flex items-center gap-2.5">
                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                <span className="text-sm font-medium text-text-primary number-font">{entry.name}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-text-secondary text-xs number-font">{fmtINR(entry.actualValue, 0)}</span>
                <span className="text-text-muted text-xs number-font w-12 text-right">{entry.value.toFixed(1)}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

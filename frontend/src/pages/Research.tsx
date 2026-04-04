import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Search, TrendingUp, TrendingDown, Sparkles, BookMarked, Save,
  AlertCircle, ExternalLink, Globe, RefreshCw, X, Star, Target, Scale, CalendarClock, Wallet,
} from 'lucide-react'
import {
  fetchQuoteSummary, fetchHistoricalPrices, fetchAISummary, fetchLTOutlook,
  fetchNews, fetchNewsSentiment, fetchCompanyProfile, fetchStockSearch,
  getDecision, saveDecision as saveDecisionApi, formatMarketCap, formatNumber, fmtPct,
  getWatchlist, addToWatchlist, removeFromWatchlist, getAICache, getNewsSentimentCache, getLTOutlookCache,
  type AISummary,
} from '../api'
import type { Tab, StockQuote, FundamentalData, RecommendationTrend, HistoricalPrice, TimeRange, LongTermOutlook, NewsItem, NewsSentiment, CompanyProfile, WatchlistItem, Decision, QuarterlyIncomeStatement } from '../types'
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar,
} from 'recharts'

function Sk({ w = 'w-24', h = 'h-4' }: { w?: string; h?: string }) {
  return <div className={`skeleton ${w} ${h} rounded`} />
}

// ── Scorecard ──────────────────────────────────────────────────────────────────

interface ScoreItem { label: string; value: string; status: 'pass' | 'warn' | 'fail'; note: string }

function computeScorecard(f: FundamentalData): ScoreItem[] {
  const items: ScoreItem[] = []
  const add = (label: string, value: string, status: ScoreItem['status'], note: string) =>
    items.push({ label, value, status, note })

  if (f.trailingPE > 0 && f.trailingPE < 500)
    add('P/E (TTM)', f.trailingPE.toFixed(1) + '×',
      f.trailingPE < 20 ? 'pass' : f.trailingPE < 35 ? 'warn' : 'fail',
      f.trailingPE < 20 ? 'Attractive valuation' : f.trailingPE < 35 ? 'Fairly valued' : 'Stretched multiple')

  if (f.priceToBook > 0)
    add('Price / Book', f.priceToBook.toFixed(1) + '×',
      f.priceToBook < 3 ? 'pass' : f.priceToBook < 6 ? 'warn' : 'fail',
      f.priceToBook < 3 ? 'Near book value' : f.priceToBook < 6 ? 'Moderate premium' : 'High premium to book')

  if (f.pegRatio > 0 && f.pegRatio < 20)
    add('PEG Ratio', f.pegRatio.toFixed(2),
      f.pegRatio < 1 ? 'pass' : f.pegRatio < 2 ? 'warn' : 'fail',
      f.pegRatio < 1 ? 'Growth at a discount' : f.pegRatio < 2 ? 'Fair growth price' : 'Expensive vs growth')

  if (f.revenueGrowth)
    add('Revenue Growth', fmtPct(f.revenueGrowth),
      f.revenueGrowth > 10 ? 'pass' : f.revenueGrowth > 0 ? 'warn' : 'fail',
      f.revenueGrowth > 10 ? 'Strong top-line' : f.revenueGrowth > 0 ? 'Modest growth' : 'Revenue declining')

  if (f.earningsGrowth)
    add('Earnings Growth', fmtPct(f.earningsGrowth),
      f.earningsGrowth > 10 ? 'pass' : f.earningsGrowth > 0 ? 'warn' : 'fail',
      f.earningsGrowth > 10 ? 'Expanding profits' : f.earningsGrowth > 0 ? 'Slow profit growth' : 'Earnings declining')

  if (f.profitMargins)
    add('Net Margin', fmtPct(f.profitMargins),
      f.profitMargins > 15 ? 'pass' : f.profitMargins > 5 ? 'warn' : 'fail',
      f.profitMargins > 15 ? 'High-margin business' : f.profitMargins > 5 ? 'Average margins' : 'Thin margins')

  if (f.operatingMargins)
    add('Op. Margin', fmtPct(f.operatingMargins),
      f.operatingMargins > 15 ? 'pass' : f.operatingMargins > 5 ? 'warn' : 'fail',
      f.operatingMargins > 15 ? 'Operationally efficient' : f.operatingMargins > 5 ? 'Average efficiency' : 'Low operating leverage')

  if (f.returnOnEquity)
    add('ROE', fmtPct(f.returnOnEquity),
      f.returnOnEquity > 15 ? 'pass' : f.returnOnEquity > 8 ? 'warn' : 'fail',
      f.returnOnEquity > 15 ? 'Excellent returns' : f.returnOnEquity > 8 ? 'Decent returns' : 'Below-average returns')

  if (f.debtToEquity != null)
    add('D/E Ratio', f.debtToEquity.toFixed(1),
      f.debtToEquity < 50 ? 'pass' : f.debtToEquity < 150 ? 'warn' : 'fail',
      f.debtToEquity < 50 ? 'Low leverage' : f.debtToEquity < 150 ? 'Moderate debt' : 'High leverage')

  if (f.currentRatio > 0)
    add('Current Ratio', f.currentRatio.toFixed(2),
      f.currentRatio > 1.5 ? 'pass' : f.currentRatio > 1 ? 'warn' : 'fail',
      f.currentRatio > 1.5 ? 'Strong liquidity' : f.currentRatio > 1 ? 'Adequate liquidity' : 'Liquidity risk')

  if (f.freeCashflow != null)
    add('Free Cash Flow', f.freeCashflow >= 0 ? 'Positive' : 'Negative',
      f.freeCashflow > 0 ? 'pass' : 'fail',
      f.freeCashflow > 0 ? 'Cash generative' : 'Cash consuming')

  if (f.fiftyTwoWeekChange)
    add('52W Return', fmtPct(f.fiftyTwoWeekChange),
      f.fiftyTwoWeekChange > 10 ? 'pass' : f.fiftyTwoWeekChange > -15 ? 'warn' : 'fail',
      f.fiftyTwoWeekChange > 10 ? 'Strong momentum' : f.fiftyTwoWeekChange > -15 ? 'Sideways trend' : 'Weak momentum')

  if (f.dividendYield > 0)
    add('Div Yield', fmtPct(f.dividendYield),
      f.dividendYield > 2 ? 'pass' : 'warn',
      f.dividendYield > 2 ? 'Attractive income' : 'Modest income')

  return items
}

function computeProsCons(f: FundamentalData): { pros: string[]; cons: string[] } {
  const pros: string[] = []
  const cons: string[] = []

  // Valuation
  if (f.trailingPE > 0 && f.trailingPE < 500) {
    if (f.trailingPE < 15) pros.push(`P/E of ${f.trailingPE.toFixed(1)}× — trading below market average, attractive entry`)
    else if (f.trailingPE > 40) cons.push(`P/E of ${f.trailingPE.toFixed(1)}× — expensive multiple, limited margin of safety`)
  }
  if (f.pegRatio > 0 && f.pegRatio < 20) {
    if (f.pegRatio < 1) pros.push(`PEG of ${f.pegRatio.toFixed(2)} — paying below 1× for each unit of growth`)
    else if (f.pegRatio > 2.5) cons.push(`PEG of ${f.pegRatio.toFixed(2)} — growth is priced in at a steep premium`)
  }

  // Growth
  if (f.revenueGrowth > 15) pros.push(`Revenue growing at ${fmtPct(f.revenueGrowth, false)} — strong top-line momentum`)
  else if (f.revenueGrowth < 0) cons.push(`Revenue declining at ${fmtPct(f.revenueGrowth, false)} — top-line headwinds`)

  if (f.earningsGrowth > 15) pros.push(`Earnings growing at ${fmtPct(f.earningsGrowth, false)} — expanding profitability`)
  else if (f.earningsGrowth < -10) cons.push(`Earnings down ${fmtPct(Math.abs(f.earningsGrowth), false)} — profitability under pressure`)

  // Margins
  if (f.profitMargins > 20) pros.push(`Net margin of ${fmtPct(f.profitMargins, false)} — high-quality, pricing-power business`)
  else if (f.profitMargins > 0 && f.profitMargins < 5) cons.push(`Thin net margin of ${fmtPct(f.profitMargins, false)} — vulnerable to cost shocks`)

  if (f.returnOnEquity > 20) pros.push(`ROE of ${fmtPct(f.returnOnEquity, false)} — compounding capital at an excellent rate`)
  else if (f.returnOnEquity > 0 && f.returnOnEquity < 8) cons.push(`ROE of only ${fmtPct(f.returnOnEquity, false)} — subpar returns on shareholder capital`)

  // Cash & Debt
  if (f.freeCashflow > 0) pros.push(`Positive free cash flow — self-funding growth without dilution`)
  else if (f.freeCashflow < 0) cons.push(`Negative free cash flow — reliant on external capital to fund operations`)

  if (f.debtToEquity != null) {
    if (f.debtToEquity < 20) pros.push(`Very low D/E of ${f.debtToEquity.toFixed(1)} — fortress balance sheet with financial flexibility`)
    else if (f.debtToEquity > 200) cons.push(`High D/E of ${f.debtToEquity.toFixed(1)} — debt burden limits strategic options`)
  }
  if (f.currentRatio > 0) {
    if (f.currentRatio > 2) pros.push(`Current ratio of ${f.currentRatio.toFixed(1)}× — ample short-term liquidity buffer`)
    else if (f.currentRatio < 1) cons.push(`Current ratio of ${f.currentRatio.toFixed(2)}× — near-term liquidity risk`)
  }

  // Momentum
  if (f.fiftyTwoWeekChange > 20) pros.push(`Up ${fmtPct(f.fiftyTwoWeekChange, false)} over 52 weeks — strong price momentum`)
  else if (f.fiftyTwoWeekChange < -25) cons.push(`Down ${fmtPct(Math.abs(f.fiftyTwoWeekChange), false)} over 52 weeks — significant drawdown from highs`)

  // Income
  if (f.dividendYield > 3) pros.push(`Dividend yield of ${fmtPct(f.dividendYield, false)} — meaningful income return`)
  else if (!f.dividendYield) cons.push(`No dividend — returns entirely dependent on capital appreciation`)

  // Analyst view
  if (f.recommendationKey === 'buy' || f.recommendationKey === 'strong_buy')
    pros.push(`Analyst consensus: ${f.recommendationKey.replace('_', ' ')} — ${f.numberOfAnalystOpinions} analysts with positive outlook`)
  else if (f.recommendationKey === 'sell' || f.recommendationKey === 'underperform')
    cons.push(`Analyst consensus: ${f.recommendationKey.replace('_', ' ')} — institutional caution`)

  return { pros: pros.slice(0, 6), cons: cons.slice(0, 6) }
}

const RANGES: TimeRange[] = ['1M', '3M', '6M', '1Y', '2Y', '5Y']

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'quarterly', label: 'Quarterly' },
  { id: 'outlook', label: 'Analyst Outlook' },
  { id: 'shareholding', label: 'Shareholding' },
  { id: 'news', label: '📰 News & Sentiment' },
  { id: 'longterm', label: '◈ Long-Term Outlook' },
  { id: 'ai', label: '✦ AI Analysis' },
  { id: 'decision', label: 'My Decision' },
]

function timeAgo(dateStr: string): string {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return new Date(dateStr).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
}

function SentimentGauge({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(100, ((score + 100) / 200) * 100))
  const color = score > 20 ? '#22c55e' : score < -20 ? '#f43f5e' : '#f59e0b'
  return (
    <div className="relative w-full py-2">
      <div className="h-2.5 rounded-full w-full"
        style={{ background: 'linear-gradient(to right, #f43f5e 0%, #f59e0b 50%, #22c55e 100%)' }} />
      <div className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-bg-primary shadow-lg transition-all duration-500"
        style={{ left: `calc(${pct}% - 8px)`, backgroundColor: color }} />
      <div className="flex justify-between text-xs text-text-muted mt-3">
        <span>Bearish</span>
        <span>Neutral</span>
        <span>Bullish</span>
      </div>
    </div>
  )
}

const LT_VERDICT_STYLE: Record<string, { bg: string; text: string; border: string; label: string }> = {
  STRONG_BUY: { bg: 'bg-accent-green/10', text: 'text-accent-green', border: 'border-accent-green/30', label: 'Strong Buy' },
  BUY:        { bg: 'bg-accent-blue/10',  text: 'text-accent-blue',  border: 'border-accent-blue/30',  label: 'Buy' },
  HOLD:       { bg: 'bg-accent-yellow/10',text: 'text-accent-yellow',border: 'border-accent-yellow/30',label: 'Hold' },
  SELL:       { bg: 'bg-accent-orange/10',text: 'text-accent-orange',border: 'border-accent-orange/30',label: 'Sell' },
  AVOID:      { bg: 'bg-accent-red/10',   text: 'text-accent-red',   border: 'border-accent-red/30',   label: 'Avoid' },
}

const QUALITY_COLOR: Record<string, string> = {
  EXCELLENT: 'text-accent-green', GOOD: 'text-accent-blue',
  AVERAGE: 'text-accent-yellow', POOR: 'text-accent-red',
}
const STRENGTH_COLOR: Record<string, string> = {
  FORTRESS: 'text-accent-green', STRONG: 'text-accent-blue',
  ADEQUATE: 'text-accent-yellow', STRETCHED: 'text-accent-orange', DISTRESSED: 'text-accent-red',
}
const MOAT_COLOR: Record<string, string> = {
  WIDE: 'badge-green', NARROW: 'badge-yellow', NONE: 'badge-red',
}
const VALUATION_COLOR: Record<string, string> = {
  DEEPLY_UNDERVALUED: 'text-accent-green', UNDERVALUED: 'text-accent-blue',
  FAIRLY_VALUED: 'text-text-primary', OVERVALUED: 'text-accent-orange', DEEPLY_OVERVALUED: 'text-accent-red',
}
const OUTLOOK_ICON: Record<string, { icon: string; color: string }> = {
  ACCELERATING: { icon: '↑', color: 'text-accent-green' },
  STEADY:       { icon: '→', color: 'text-accent-blue' },
  SLOWING:      { icon: '↘', color: 'text-accent-yellow' },
  DECLINING:    { icon: '↓', color: 'text-accent-red' },
}
const SAFETY_COLOR: Record<string, string> = {
  HIGH: 'badge-green', MODERATE: 'badge-yellow', LOW: 'badge-orange', NEGATIVE: 'badge-red',
}

function ScoreRing({ score, label, sub, subColor }: { score: number; label: string; sub: string; subColor: string }) {
  const pct = (score / 10) * 100
  const color = score >= 7 ? '#22c55e' : score >= 5 ? '#f59e0b' : '#f43f5e'
  const circ = 100 // ≈ 2π × 15.9
  return (
    <div className="card flex flex-col items-center text-center py-5">
      <div className="text-text-muted text-xs uppercase tracking-wider mb-3">{label}</div>
      <div className="relative w-20 h-20 mb-3">
        <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#1e1e35" strokeWidth="2.8" />
          <circle cx="18" cy="18" r="15.9" fill="none" stroke={color} strokeWidth="2.8"
            strokeDasharray={`${(pct / 100) * circ} ${circ}`} strokeLinecap="round" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold number-font" style={{ color }}>{score.toFixed(1)}</span>
          <span className="text-text-muted text-[10px]">/10</span>
        </div>
      </div>
      <span className={`text-xs font-medium ${subColor}`}>{sub}</span>
    </div>
  )
}

const VERDICT_STYLE = {
  BUY_MORE: { bg: 'bg-accent-green/10', text: 'text-accent-green', border: 'border-accent-green/30' },
  INITIATE: { bg: 'bg-accent-blue/10', text: 'text-accent-blue', border: 'border-accent-blue/30' },
  HOLD: { bg: 'bg-accent-yellow/10', text: 'text-accent-yellow', border: 'border-accent-yellow/30' },
  TRIM: { bg: 'bg-accent-orange/10', text: 'text-accent-orange', border: 'border-accent-orange/30' },
  SELL: { bg: 'bg-accent-red/10', text: 'text-accent-red', border: 'border-accent-red/30' },
}

const SIGNAL_TONE_STYLE = {
  positive: 'bg-accent-green/10 border-accent-green/20 text-accent-green',
  warning: 'bg-accent-yellow/10 border-accent-yellow/20 text-accent-yellow',
  negative: 'bg-accent-red/10 border-accent-red/20 text-accent-red',
  neutral: 'bg-bg-hover border-bg-border text-text-secondary',
} as const

type SignalTone = keyof typeof SIGNAL_TONE_STYLE

const EMPTY_DECISION: Omit<Decision, 'updated_at'> = {
  action: '',
  thesis: '',
  triggers: '',
  notes: '',
  buy_below: '',
  trim_above: '',
  thesis_break: '',
  next_review_date: '',
}

function parsePriceLevel(value: string): number | null {
  const normalized = value.replace(/[^0-9.]/g, '')
  if (!normalized) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function pctToTarget(current: number, target: number): number {
  if (!current || !target) return 0
  return ((target - current) / current) * 100
}

function formatMoney(value: number, currencySymbol: string): string {
  return `${currencySymbol}${value.toFixed(2)}`
}

function formatReviewDate(dateStr: string): string {
  if (!dateStr) return 'Not set'
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })
}

function actionTone(action: string): keyof typeof SIGNAL_TONE_STYLE {
  const lower = action.toLowerCase()
  if (/(buy|add|accumulate|initiate)/.test(lower)) return 'positive'
  if (/(trim|sell|exit|reduce|avoid)/.test(lower)) return 'negative'
  if (/(hold|wait|review)/.test(lower)) return 'warning'
  return 'neutral'
}

function pctDelta(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null || previous === 0) return null
  return ((current - previous) / Math.abs(previous)) * 100
}

function marginPct(numerator: number | null | undefined, denominator: number | null | undefined): number | null {
  if (numerator == null || denominator == null || denominator === 0) return null
  return (numerator / denominator) * 100
}

function formatQuarterLabel(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00`)
  if (isNaN(date.getTime())) return dateStr
  return date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
}

function formatStatementValue(value: number | null | undefined, currencySymbol: string): string {
  if (value == null) return 'N/A'
  const abs = Math.abs(value)
  return `${value < 0 ? '-' : ''}${currencySymbol}${formatNumber(abs, abs >= 1e9 ? 2 : 1)}`
}

function formatDelta(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return 'N/A'
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`
}

function growthTone(value: number | null): SignalTone {
  if (value == null) return 'neutral'
  if (value > 0.5) return 'positive'
  if (value < -0.5) return 'negative'
  return 'warning'
}

interface Props {
  holdings?: import('../types').Holding[]
}

export default function Research({ holdings = [] }: Props) {
  const { symbol: urlSymbol } = useParams<{ symbol?: string }>()
  const navigate = useNavigate()

  // Search
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Array<{ symbol: string; name: string; exchange: string }>>([])
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)
  const searchTimer = useRef<ReturnType<typeof setTimeout>>()

  // Data
  const [activeSymbol, setActiveSymbol] = useState('')
  const [quote, setQuote] = useState<StockQuote | null>(null)
  const [fundamentals, setFundamentals] = useState<FundamentalData | null>(null)
  const [recommendations, setRecommendations] = useState<RecommendationTrend[]>([])
  const [quarterlyIncomeStatement, setQuarterlyIncomeStatement] = useState<QuarterlyIncomeStatement[]>([])
  const [prices, setPrices] = useState<HistoricalPrice[]>([])
  const [range, setRange] = useState<TimeRange>('1Y')
  const [loading, setLoading] = useState(false)
  const [priceLoading, setPriceLoading] = useState(false)
  const [priceError, setPriceError] = useState('')
  const [error, setError] = useState('')
  const [searchFeedback, setSearchFeedback] = useState('')

  // Tab
  const [tab, setTab] = useState<Tab>('overview')

  // AI
  const [aiLoading, setAiLoading] = useState(false)
  const [aiSummary, setAiSummary] = useState<AISummary | null>(null)
  const [aiError, setAiError] = useState('')
  const [aiStreamText, setAiStreamText] = useState('')
  const [aiCacheFetchedAt, setAiCacheFetchedAt] = useState<string | null>(null)

  // Watchlist
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([])
  const [watchlistLoading, setWatchlistLoading] = useState(false)
  const [watchlistError, setWatchlistError] = useState('')

  // Company Profile
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')

  // News & Sentiment
  const [news, setNews] = useState<NewsItem[]>([])
  const [newsLoading, setNewsLoading] = useState(false)
  const [newsError, setNewsError] = useState('')
  const [sentiment, setSentiment] = useState<NewsSentiment | null>(null)
  const [sentimentLoading, setSentimentLoading] = useState(false)
  const [sentimentFetchedAt, setSentimentFetchedAt] = useState<string | null>(null)
  const [sentimentError, setSentimentError] = useState('')

  // Long-Term Outlook
  const [ltLoading, setLtLoading] = useState(false)
  const [ltOutlook, setLtOutlook] = useState<LongTermOutlook | null>(null)
  const [ltError, setLtError] = useState('')
  const [ltStreamText, setLtStreamText] = useState('')
  const [ltCacheFetchedAt, setLtCacheFetchedAt] = useState<string | null>(null)

  // Decision
  const [decision, setDecision] = useState<Omit<Decision, 'updated_at'>>(EMPTY_DECISION)
  const [decisionUpdatedAt, setDecisionUpdatedAt] = useState('')
  const [savingDecision, setSavingDecision] = useState(false)
  const [savedDecision, setSavedDecision] = useState(false)
  const [decisionError, setDecisionError] = useState('')

  async function loadData(sym: string) {
    setLoading(true)
    setError('')
    setAiSummary(null)
    setAiStreamText('')
    setAiCacheFetchedAt(null)
    setLtOutlook(null)
    setLtStreamText('')
    setLtCacheFetchedAt(null)
    setNews([])
    setSentiment(null)
    setSentimentFetchedAt(null)
    setSentimentError('')
    setNewsError('')
    setCompanyProfile(null)
    setProfileError('')
    setWatchlistError('')
    setDecisionError('')
    setDecisionUpdatedAt('')
    setQuarterlyIncomeStatement([])
    try {
      const { quote: q, fundamentals: f, recommendations: r, quarterlyIncomeStatement: qis } = await fetchQuoteSummary(sym)
      setQuote(q)
      setFundamentals(f)
      setRecommendations(r)
      setQuarterlyIncomeStatement(qis)
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to load stock data'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  async function loadPrices(sym: string, r: TimeRange) {
    setPriceLoading(true)
    setPriceError('')
    try {
      const data = await fetchHistoricalPrices(sym, r)
      setPrices(data)
    } catch {
      setPriceError('Price history could not be loaded for this symbol right now.')
    }
    setPriceLoading(false)
  }

  async function loadDecision(nseSym: string) {
    setDecisionError('')
    try {
      const d = await getDecision(nseSym)
      if (d) {
        setDecision({
          action: d.action || '',
          thesis: d.thesis || '',
          triggers: d.triggers || '',
          notes: d.notes || '',
          buy_below: d.buy_below || '',
          trim_above: d.trim_above || '',
          thesis_break: d.thesis_break || '',
          next_review_date: d.next_review_date || '',
        })
        setDecisionUpdatedAt(d.updated_at || '')
      } else {
        setDecision(EMPTY_DECISION)
        setDecisionUpdatedAt('')
      }
    } catch {
      setDecision(EMPTY_DECISION)
      setDecisionUpdatedAt('')
      setDecisionError('Saved decision notes could not be loaded for this stock.')
    }
  }

  function selectSymbol(yahooSym: string) {
    setActiveSymbol(yahooSym)
    setSearch('')
    setSearchResults([])
    setSearchOpen(false)
    setSearchFeedback('')
    const nseSym = yahooSym.replace(/\.(NS|BO)$/, '')
    navigate(`/research/${nseSym}`, { replace: true })
    loadData(yahooSym)
    loadPrices(yahooSym, range)
    loadDecision(nseSym)
  }

  // Load when URL symbol changes
  useEffect(() => {
    if (urlSymbol) {
      const yahooSym = `${urlSymbol}.NS`
      setActiveSymbol(yahooSym)
      loadData(yahooSym)
      loadPrices(yahooSym, '1Y')
      loadDecision(urlSymbol)
    }
  }, [urlSymbol])

  // Reload prices on range change
  useEffect(() => {
    if (activeSymbol) loadPrices(activeSymbol, range)
  }, [range])

  // Auto-load news when tab switches to news
  useEffect(() => {
    if (tab === 'news' && activeSymbol && news.length === 0 && !newsLoading) {
      loadNews(activeSymbol)
    }
  }, [tab, activeSymbol])

  // Auto-load company profile when overview tab is shown
  useEffect(() => {
    if (tab === 'overview' && activeSymbol && !companyProfile && !profileLoading) {
      setProfileLoading(true)
      setProfileError('')
      fetchCompanyProfile(activeSymbol)
        .then(setCompanyProfile)
        .catch(() => setProfileError('Company profile data is temporarily unavailable.'))
        .finally(() => setProfileLoading(false))
    }
  }, [tab, activeSymbol])

  // Load AI cache when AI tab opens or symbol changes
  useEffect(() => {
    if (tab === 'ai' && activeSymbol && !aiSummary && !aiLoading) {
      getAICache(activeSymbol).then(({ summary, fetchedAt }) => {
        if (summary) { setAiSummary(summary); setAiCacheFetchedAt(fetchedAt) }
      }).catch(() => {})
    }
  }, [tab, activeSymbol])

  // Load LT outlook cache when longterm tab opens
  useEffect(() => {
    if (tab === 'longterm' && activeSymbol && !ltOutlook && !ltLoading) {
      getLTOutlookCache(activeSymbol).then(({ outlook, fetchedAt }) => {
        if (outlook) { setLtOutlook(outlook); setLtCacheFetchedAt(fetchedAt) }
      }).catch(() => {})
    }
  }, [tab, activeSymbol])

  // Load news sentiment cache when news tab opens
  useEffect(() => {
    if (tab === 'news' && activeSymbol && !sentiment && !sentimentLoading && news.length === 0) {
      getNewsSentimentCache(activeSymbol).then(({ sentiment: s, fetchedAt }) => {
        if (s) { setSentiment(s); setSentimentFetchedAt(fetchedAt) }
      }).catch(() => {})
    }
  }, [tab, activeSymbol])

  // Load watchlist on symbol change
  useEffect(() => {
    if (!activeSymbol) return
    setWatchlistError('')
    getWatchlist().then(setWatchlist).catch(() => setWatchlistError('Watchlist status is temporarily unavailable.'))
  }, [activeSymbol])

  const isWatching = watchlist.some(w => w.symbol === activeSymbol)

  async function toggleWatchlist() {
    if (!activeSymbol || !quote) return
    setWatchlistLoading(true)
    setWatchlistError('')
    try {
      if (isWatching) {
        await removeFromWatchlist(activeSymbol)
        setWatchlist(prev => prev.filter(w => w.symbol !== activeSymbol))
      } else {
        await addToWatchlist(activeSymbol, quote.longName || quote.shortName || activeSymbol)
        setWatchlist(prev => [...prev, { symbol: activeSymbol, name: quote.longName || quote.shortName || activeSymbol, added_at: new Date().toISOString() }])
      }
    } catch {
      setWatchlistError(`Could not update the watchlist for ${activeSymbol}.`)
    }
    setWatchlistLoading(false)
  }

  // Debounced search
  useEffect(() => {
    clearTimeout(searchTimer.current)
    if (!search.trim()) {
      setSearchResults([])
      setSearchOpen(false)
      setSearchFeedback('')
      return
    }
    searchTimer.current = setTimeout(async () => {
      setSearchFeedback('')
      try {
        const r = await fetchStockSearch(search)
        setSearchResults(r.slice(0, 8))
        setSearchOpen(r.length > 0)
        if (r.length === 0) setSearchFeedback('No matches found. Try adding .NS or .BO to the symbol.')
      } catch {
        setSearchResults([])
        setSearchOpen(false)
        setSearchFeedback('Search is temporarily unavailable.')
      }
    }, 350)
    return () => clearTimeout(searchTimer.current)
  }, [search])

  // Click outside to close search dropdown
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  async function runAI() {
    if (!activeSymbol || !fundamentals || !quote) return
    setAiLoading(true)
    setAiError('')
    setAiSummary(null)
    setAiStreamText('')
    try {
      const { summary, fetchedAt } = await fetchAISummary(activeSymbol, fundamentals, quote, undefined, (text) => {
        setAiStreamText(text)
      })
      setAiSummary(summary)
      setAiCacheFetchedAt(fetchedAt)
    } catch (e: unknown) {
      setAiError(e instanceof Error ? e.message : 'AI analysis failed')
    }
    setAiLoading(false)
  }

  async function loadNews(sym: string) {
    setNewsLoading(true)
    setNewsError('')
    setSentiment(null)
    setSentimentFetchedAt(null)
    setSentimentError('')
    try {
      const items = await fetchNews(sym)
      setNews(items)
      if (items.length > 0) {
        setSentimentLoading(true)
        try {
          const headlines = items.map(n => n.title)
          const { sentiment: s, fetchedAt } = await fetchNewsSentiment(sym, headlines)
          setSentiment(s)
          setSentimentFetchedAt(fetchedAt)
        } catch {
          setSentimentError('News loaded, but AI sentiment analysis is unavailable right now.')
        }
        setSentimentLoading(false)
      }
    } catch (e: unknown) {
      setNewsError(e instanceof Error ? e.message : 'Failed to load news')
    }
    setNewsLoading(false)
  }

  async function reAnalyzeSentiment() {
    if (!activeSymbol || news.length === 0) return
    setSentimentLoading(true)
    setSentiment(null)
    setSentimentFetchedAt(null)
    setSentimentError('')
    try {
      const { sentiment: s, fetchedAt } = await fetchNewsSentiment(activeSymbol, news.map(n => n.title))
      setSentiment(s)
      setSentimentFetchedAt(fetchedAt)
    } catch {
      setSentimentError('Could not re-analyze sentiment right now.')
    }
    setSentimentLoading(false)
  }

  async function runLTOutlook() {
    if (!activeSymbol || !fundamentals || !quote) return
    setLtLoading(true)
    setLtError('')
    setLtOutlook(null)
    setLtStreamText('')
    try {
      const { outlook, fetchedAt } = await fetchLTOutlook(activeSymbol, fundamentals, quote, (text) => {
        setLtStreamText(text)
      })
      setLtOutlook(outlook)
      setLtCacheFetchedAt(fetchedAt)
    } catch (e: unknown) {
      setLtError(e instanceof Error ? e.message : 'Analysis failed')
    }
    setLtLoading(false)
  }

  async function handleSaveDecision() {
    const nseSym = activeSymbol.replace(/\.(NS|BO)$/, '') || urlSymbol || ''
    if (!nseSym) return
    setSavingDecision(true)
    setDecisionError('')
    try {
      const saved = await saveDecisionApi(nseSym, decision)
      setDecisionUpdatedAt(saved.updated_at || new Date().toISOString())
      setSavedDecision(true)
      setTimeout(() => setSavedDecision(false), 2000)
    } catch {
      setDecisionError(`Could not save your notes for ${nseSym}. Please try again.`)
    }
    setSavingDecision(false)
  }

  const priceChange = prices.length >= 2 ? prices[prices.length - 1].close - prices[0].close : 0
  const chartColor = priceChange >= 0 ? '#22c55e' : '#f43f5e'
  const currencySymbol = quote?.currency === 'INR' ? '₹' : '$'
  const activeHoldingSymbol = activeSymbol.replace(/\.(NS|BO)$/, '')
  const currentHolding = holdings.find(h => h.trading_symbol === activeHoldingSymbol)
  const portfolioCurrentValue = holdings.reduce((sum, holding) => sum + (holding.last_price * holding.quantity), 0)
  const holdingWeight = currentHolding && portfolioCurrentValue > 0
    ? ((currentHolding.last_price * currentHolding.quantity) / portfolioCurrentValue) * 100
    : null
  const holdingReturnPct = currentHolding && currentHolding.average_price > 0
    ? ((currentHolding.last_price - currentHolding.average_price) / currentHolding.average_price) * 100
    : null
  const scoreItems = fundamentals ? computeScorecard(fundamentals) : []
  const passCount = scoreItems.filter(item => item.status === 'pass').length
  const failCount = scoreItems.filter(item => item.status === 'fail').length
  const scoreTone: SignalTone =
    scoreItems.length === 0 ? 'neutral' : passCount / scoreItems.length >= 0.6 ? 'positive' : failCount / scoreItems.length >= 0.3 ? 'negative' : 'warning'
  const analystTone: SignalTone =
    !fundamentals?.recommendationKey ? 'neutral'
      : ['buy', 'strong_buy'].includes(fundamentals.recommendationKey) ? 'positive'
      : ['sell', 'underperform'].includes(fundamentals.recommendationKey) ? 'negative'
      : 'warning'
  const aiTone: SignalTone =
    !aiSummary ? 'neutral' : ['BUY_MORE', 'INITIATE'].includes(aiSummary.verdict) ? 'positive' : ['TRIM', 'SELL'].includes(aiSummary.verdict) ? 'negative' : 'warning'
  const ltTone: SignalTone =
    !ltOutlook ? 'neutral' : ['STRONG_BUY', 'BUY'].includes(ltOutlook.verdict) ? 'positive' : ['SELL', 'AVOID'].includes(ltOutlook.verdict) ? 'negative' : 'warning'
  const sentimentTone: SignalTone =
    !sentiment ? 'neutral' : sentiment.overallSentiment === 'BULLISH' ? 'positive' : sentiment.overallSentiment === 'BEARISH' ? 'negative' : 'warning'
  const decisionActionTone = actionTone(decision.action)
  const snapshotSignals: Array<{ label: string; value: string; tone: SignalTone; detail: string }> = [
    {
      label: 'Fundamentals',
      value: scoreItems.length ? `${passCount}/${scoreItems.length} pass` : 'Waiting',
      tone: scoreTone,
      detail: scoreItems.length ? `${Math.round((passCount / scoreItems.length) * 100)}% of quality checks passed` : 'Load fundamentals to score quality',
    },
    {
      label: 'AI View',
      value: aiSummary ? aiSummary.verdictLabel : 'Not generated',
      tone: aiTone,
      detail: aiSummary ? `Future score ${aiSummary.futureScore}/10` : 'Run AI Analysis for a scenario-based view',
    },
    {
      label: 'Long-Term',
      value: ltOutlook ? ltOutlook.verdictLabel : 'Not generated',
      tone: ltTone,
      detail: ltOutlook ? `${ltOutlook.conviction} conviction over ${ltOutlook.horizon}` : 'Generate Long-Term Outlook for 3-5 year framing',
    },
    {
      label: 'Analysts',
      value: fundamentals?.recommendationKey ? fundamentals.recommendationKey.replace(/_/g, ' ') : 'No consensus',
      tone: analystTone,
      detail: fundamentals?.numberOfAnalystOpinions ? `${fundamentals.numberOfAnalystOpinions} analyst opinions` : 'Analyst coverage is limited',
    },
    {
      label: 'News',
      value: sentiment ? sentiment.overallSentiment : 'Not analyzed',
      tone: sentimentTone,
      detail: sentiment ? `${sentiment.confidence} confidence from recent headlines` : 'Open News tab to pull headline sentiment',
    },
    {
      label: 'Position',
      value: currentHolding ? 'In portfolio' : isWatching ? 'Watching' : 'Not owned',
      tone: currentHolding ? 'warning' : isWatching ? 'neutral' : 'neutral',
      detail: currentHolding && holdingWeight != null
        ? `${holdingWeight.toFixed(1)}% of portfolio · ${holdingReturnPct != null ? fmtPct(holdingReturnPct) : '—'} return`
        : isWatching ? 'Tracked on your watchlist' : 'No current position in portfolio',
    },
  ]
  const positiveSignals = snapshotSignals.filter(signal => signal.tone === 'positive').length
  const negativeSignals = snapshotSignals.filter(signal => signal.tone === 'negative').length
  const warningSignals = snapshotSignals.filter(signal => signal.tone === 'warning').length
  const snapshotTone: SignalTone =
    positiveSignals >= 4 && negativeSignals === 0 ? 'positive'
      : negativeSignals >= 3 ? 'negative'
      : positiveSignals >= 2 && negativeSignals >= 2 ? 'warning'
      : warningSignals >= 3 ? 'warning'
      : 'neutral'
  const snapshotHeadline =
    snapshotTone === 'positive' ? 'Bullish setup' :
    snapshotTone === 'negative' ? 'High caution' :
    snapshotTone === 'warning' ? 'Conflicting signals' :
    'Needs more evidence'
  const snapshotSummary =
    snapshotTone === 'positive' ? 'Most signals are lining up positively, but position sizing and entry discipline still matter.' :
    snapshotTone === 'negative' ? 'Several important signals are weak. This setup needs extra caution before adding exposure.' :
    snapshotTone === 'warning' ? 'Some parts of the story look attractive while others disagree, so this needs a sharper thesis and trigger plan.' :
    'The available research is still incomplete. Use the remaining tabs to improve conviction before acting.'
  const conflictingSignals: string[] = []
  if (aiSummary && ltOutlook && ((aiTone === 'positive' && ltTone === 'negative') || (aiTone === 'negative' && ltTone === 'positive'))) {
    conflictingSignals.push(`AI view says ${aiSummary.verdictLabel}, while long-term outlook says ${ltOutlook.verdictLabel}.`)
  }
  if (sentiment && ((sentimentTone === 'positive' && analystTone === 'negative') || (sentimentTone === 'negative' && analystTone === 'positive'))) {
    conflictingSignals.push(`Recent news sentiment is ${sentiment.overallSentiment.toLowerCase()}, but analyst consensus points the other way.`)
  }
  if (currentHolding && holdingWeight != null && holdingWeight >= 15) {
    conflictingSignals.push(`This is already a ${holdingWeight.toFixed(1)}% position, so even a good setup may still need sizing discipline.`)
  }
  const downsideCandidates = [aiSummary?.priceTargets?.bear, fundamentals?.targetLowPrice].filter((value): value is number => typeof value === 'number' && value > 0)
  const baseCandidates = [aiSummary?.priceTargets?.base, fundamentals?.targetMeanPrice].filter((value): value is number => typeof value === 'number' && value > 0)
  const upsideCandidates = [aiSummary?.priceTargets?.bull, fundamentals?.targetHighPrice].filter((value): value is number => typeof value === 'number' && value > 0)
  const downsideTarget = downsideCandidates.length ? Math.min(...downsideCandidates) : null
  const baseTarget = baseCandidates.length ? baseCandidates[0] : null
  const upsideTarget = upsideCandidates.length ? Math.max(...upsideCandidates) : null
  const downsidePct = quote && downsideTarget ? pctToTarget(quote.regularMarketPrice, downsideTarget) : null
  const basePct = quote && baseTarget ? pctToTarget(quote.regularMarketPrice, baseTarget) : null
  const upsidePct = quote && upsideTarget ? pctToTarget(quote.regularMarketPrice, upsideTarget) : null
  const rewardRiskRatio = basePct != null && downsidePct != null && basePct > 0 && downsidePct < 0
    ? basePct / Math.abs(downsidePct)
    : null
  const buyBelowLevel = parsePriceLevel(decision.buy_below)
  const trimAboveLevel = parsePriceLevel(decision.trim_above)
  const trackerStatus =
    quote && buyBelowLevel && quote.regularMarketPrice <= buyBelowLevel ? { label: 'Entry zone reached', tone: 'positive' as const } :
    quote && trimAboveLevel && quote.regularMarketPrice >= trimAboveLevel ? { label: 'Trim zone reached', tone: 'negative' as const } :
    decision.next_review_date && new Date(`${decision.next_review_date}T00:00:00`) < new Date() ? { label: 'Review overdue', tone: 'warning' as const } :
    decision.action ? { label: decision.action, tone: decisionActionTone } :
    { label: 'No decision plan saved yet', tone: 'neutral' as const }
  const hasDecisionPlan = Boolean(
    decision.action ||
    decision.thesis ||
    decision.triggers ||
    decision.notes ||
    decision.buy_below ||
    decision.trim_above ||
    decision.thesis_break ||
    decision.next_review_date
  )
  const quarterlyColumns = quarterlyIncomeStatement.slice(0, 4)
  const latestQuarter = quarterlyColumns[0] || null
  const previousQuarter = quarterlyColumns[1] || null
  const sameQuarterLastYear = quarterlyIncomeStatement[4] || null
  const revenueQoQ = pctDelta(latestQuarter?.totalRevenue, previousQuarter?.totalRevenue)
  const revenueYoY = pctDelta(latestQuarter?.totalRevenue, sameQuarterLastYear?.totalRevenue)
  const netIncomeQoQ = pctDelta(latestQuarter?.netIncome, previousQuarter?.netIncome)
  const netIncomeYoY = pctDelta(latestQuarter?.netIncome, sameQuarterLastYear?.netIncome)
  const grossMarginLatest = marginPct(latestQuarter?.grossProfit, latestQuarter?.totalRevenue)
  const ebitMarginLatest = marginPct(latestQuarter?.ebit, latestQuarter?.totalRevenue)
  const netMarginLatest = marginPct(latestQuarter?.netIncome, latestQuarter?.totalRevenue)
  const grossMarginTone: SignalTone =
    grossMarginLatest == null ? 'neutral' : grossMarginLatest >= 40 ? 'positive' : grossMarginLatest >= 20 ? 'warning' : 'negative'
  const ebitMarginTone: SignalTone =
    ebitMarginLatest == null ? 'neutral' : ebitMarginLatest >= 20 ? 'positive' : ebitMarginLatest >= 10 ? 'warning' : 'negative'
  const quarterlyRows: Array<{
    label: string
    type: 'currency' | 'percent'
    valueFor: (entry: QuarterlyIncomeStatement) => number | null
  }> = [
    { label: 'Total Revenue', type: 'currency', valueFor: entry => entry.totalRevenue },
    { label: 'Cost of Revenue', type: 'currency', valueFor: entry => entry.costOfRevenue },
    { label: 'Gross Profit', type: 'currency', valueFor: entry => entry.grossProfit },
    { label: 'Operating Expenses', type: 'currency', valueFor: entry => entry.totalOperatingExpenses },
    { label: 'EBIT', type: 'currency', valueFor: entry => entry.ebit },
    { label: 'Income Tax Expense', type: 'currency', valueFor: entry => entry.incomeTaxExpense },
    { label: 'Net Income', type: 'currency', valueFor: entry => entry.netIncome },
    { label: 'Gross Margin', type: 'percent', valueFor: entry => marginPct(entry.grossProfit, entry.totalRevenue) },
    { label: 'EBIT Margin', type: 'percent', valueFor: entry => marginPct(entry.ebit, entry.totalRevenue) },
    { label: 'Net Margin', type: 'percent', valueFor: entry => marginPct(entry.netIncome, entry.totalRevenue) },
  ]

  function metricRow(label: string, val: string | number | undefined | null) {
    return (
      <div key={label} className="metric-row">
        <span className="text-text-muted text-sm">{label}</span>
        <span className="text-text-primary text-sm number-font">{val ?? 'N/A'}</span>
      </div>
    )
  }

  return (
    <div className="space-y-6 fade-in">
      {/* Search bar */}
      <div ref={searchRef} className="relative w-full max-w-lg">
        <div className="flex items-center bg-bg-card border border-bg-border rounded-xl px-3 py-2.5 gap-2 focus-within:border-accent-blue/50 transition-colors">
          <Search size={14} className="text-text-muted shrink-0" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search — e.g. INFY.NS, RELIANCE.NS, AAPL…"
            className="bg-transparent text-text-primary text-sm placeholder-text-muted outline-none flex-1"
          />
          {search && (
            <button onClick={() => { setSearch(''); setSearchResults([]); setSearchOpen(false); setSearchFeedback('') }}
              className="text-text-muted hover:text-text-primary transition-colors">
              <X size={13} />
            </button>
          )}
        </div>
        {searchOpen && searchResults.length > 0 && (
          <div className="absolute top-full mt-2 w-full bg-bg-card border border-bg-border rounded-xl shadow-2xl z-50 overflow-hidden">
            {searchResults.map(r => (
              <button key={r.symbol}
                onClick={() => selectSymbol(r.symbol)}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-bg-hover transition-colors text-left">
                <div className="w-8 h-8 rounded-lg bg-accent-blue/10 flex items-center justify-center shrink-0">
                  <span className="text-accent-blue text-xs font-bold">{r.symbol.slice(0, 2)}</span>
                </div>
                <div>
                  <div className="text-text-primary text-sm font-medium">{r.symbol}</div>
                  <div className="text-text-muted text-xs">{r.name} · {r.exchange}</div>
                </div>
              </button>
            ))}
          </div>
        )}
        {searchFeedback && (
          <p className={`mt-2 text-xs ${searchFeedback.startsWith('No matches') ? 'text-text-muted' : 'text-accent-yellow'}`}>
            {searchFeedback}
          </p>
        )}
      </div>

      {/* Portfolio holdings strip */}
      {holdings.length > 0 && (
        <div>
          <p className="text-text-muted text-xs uppercase tracking-wider mb-2 px-0.5">My Portfolio</p>
          <div className="flex gap-2 flex-wrap">
            {holdings.map(h => {
              const pnlPct = h.average_price > 0 ? ((h.last_price - h.average_price) / h.average_price) * 100 : 0
              const isUp = pnlPct >= 0
              const yahooSym = `${h.trading_symbol}.NS`
              const isActive = activeSymbol === yahooSym
              return (
                <button
                  key={h.trading_symbol}
                  onClick={() => selectSymbol(yahooSym)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-accent-blue/15 border-accent-blue/40 text-accent-blue'
                      : 'bg-bg-card border-bg-border text-text-secondary hover:border-accent-blue/30 hover:text-text-primary'
                  }`}
                >
                  <span className="font-semibold">{h.trading_symbol}</span>
                  <span className={`number-font ${isUp ? 'text-accent-green' : 'text-accent-red'}`}>
                    {isUp ? '+' : ''}{pnlPct.toFixed(1)}%
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!activeSymbol && !loading && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-16 h-16 rounded-2xl bg-accent-blue/10 flex items-center justify-center mb-4">
            <Search size={28} className="text-accent-blue opacity-60" />
          </div>
          <h2 className="text-text-primary text-lg font-semibold mb-2">Search for a stock</h2>
          <p className="text-text-muted text-sm max-w-xs">
            Use Yahoo Finance symbols — e.g. RELIANCE.NS, TCS.NS for Indian stocks or AAPL, MSFT for US stocks.
          </p>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-start gap-3 bg-accent-red/10 border border-accent-red/20 rounded-xl p-4">
          <AlertCircle size={16} className="text-accent-red mt-0.5 shrink-0" />
          <div>
            <p className="text-accent-red text-sm">{error}</p>
            <p className="text-text-muted text-xs mt-1">
              Try adding the exchange suffix: <span className="text-text-secondary">.NS</span> (NSE) or <span className="text-text-secondary">.BO</span> (BSE).
            </p>
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="card space-y-3"><Sk w="w-64" h="h-7" /><Sk w="w-48" h="h-4" /></div>
          <div className="card"><Sk w="w-full" h="h-56" /></div>
        </div>
      )}

      {/* Main content */}
      {!loading && quote && (
        <>
          {/* Stock header */}
          <div className="card">
            <div className="flex items-start justify-between flex-wrap gap-4">
              <div>
                <h1 className="text-2xl font-bold text-text-primary">{quote.longName || quote.shortName || activeSymbol}</h1>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className="text-text-muted text-sm">{activeSymbol}</span>
                  {fundamentals?.sector && <span className="badge-blue">{fundamentals.sector}</span>}
                  {fundamentals?.industry && <span className="text-text-muted text-xs">{fundamentals.industry}</span>}
                </div>
                {fundamentals?.website && (
                  <a href={fundamentals.website} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1 text-accent-blue text-xs mt-1.5 hover:underline w-fit">
                    <Globe size={11} />
                    {fundamentals.website.replace(/^https?:\/\//, '')}
                    <ExternalLink size={10} />
                  </a>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <button
                  onClick={toggleWatchlist}
                  disabled={watchlistLoading}
                  title={isWatching ? 'Remove from watchlist' : 'Add to watchlist'}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                    isWatching
                      ? 'bg-accent-yellow/10 border-accent-yellow/30 text-accent-yellow hover:bg-accent-yellow/20'
                      : 'bg-bg-hover border-bg-border text-text-muted hover:text-accent-yellow hover:border-accent-yellow/30'
                  }`}>
                  <Star size={12} fill={isWatching ? 'currentColor' : 'none'} />
                  {isWatching ? 'Watching' : 'Watch'}
                </button>
                {watchlistError && (
                  <p className="text-accent-yellow text-[11px] max-w-[220px] text-right leading-relaxed">{watchlistError}</p>
                )}
                <div className="text-right">
                  <div className="text-3xl font-bold text-text-primary number-font">
                    {currencySymbol}{quote.regularMarketPrice?.toFixed(2) ?? '—'}
                  </div>
                  <div className={`flex items-center justify-end gap-1.5 mt-1 ${quote.regularMarketChange >= 0 ? 'text-accent-green' : 'text-accent-red'}`}>
                    {quote.regularMarketChange >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                    <span className="number-font text-sm">
                      {quote.regularMarketChange >= 0 ? '+' : ''}{quote.regularMarketChange?.toFixed(2)}
                      {' '}({fmtPct(quote.regularMarketChangePercent)})
                    </span>
                  </div>
                  <div className="text-text-muted text-xs mt-1">
                    H: {quote.regularMarketDayHigh?.toFixed(2)} · L: {quote.regularMarketDayLow?.toFixed(2)}
                  </div>
                </div>
              </div>
            </div>

            {fundamentals && (
              <div className="mt-4 pt-4 border-t border-bg-border grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <div className="text-text-muted text-xs mb-0.5">52W Range</div>
                  <div className="number-font text-text-primary">
                    {quote.fiftyTwoWeekLow?.toFixed(0)} – {quote.fiftyTwoWeekHigh?.toFixed(0)}
                  </div>
                </div>
                <div>
                  <div className="text-text-muted text-xs mb-0.5">Market Cap</div>
                  <div className="number-font text-text-primary">{formatMarketCap(quote.marketCap)}</div>
                </div>
                <div>
                  <div className="text-text-muted text-xs mb-0.5">Volume</div>
                  <div className="number-font text-text-primary">{formatNumber(quote.regularMarketVolume, 0)}</div>
                </div>
                <div>
                  <div className="text-text-muted text-xs mb-0.5">P/E (TTM)</div>
                  <div className="number-font text-text-primary">
                    {fundamentals.trailingPE ? fundamentals.trailingPE.toFixed(1) : 'N/A'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Price chart */}
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-text-primary">Price History</h2>
              <div className="flex gap-1">
                {RANGES.map(r => (
                  <button key={r} onClick={() => setRange(r)}
                    className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-colors ${
                      range === r ? 'bg-accent-blue text-white' : 'text-text-muted hover:text-text-primary hover:bg-bg-hover'
                    }`}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-56">
              {priceLoading ? (
                <Sk w="w-full" h="h-full" />
              ) : prices.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={prices} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="priceGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={chartColor} stopOpacity={0.2} />
                        <stop offset="95%" stopColor={chartColor} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="date" tick={{ fill: '#4a4a6a', fontSize: 10 }} axisLine={false} tickLine={false}
                      interval="preserveStartEnd"
                      tickFormatter={d => new Date(d).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} />
                    <YAxis tick={{ fill: '#4a4a6a', fontSize: 10 }} axisLine={false} tickLine={false} width={55}
                      tickFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v.toFixed(0)}
                      domain={['auto', 'auto']} />
                    <Tooltip
                      contentStyle={{ background: '#13131f', border: '1px solid #1e1e35', borderRadius: 8 }}
                      labelStyle={{ color: '#8888a8', fontSize: 11 }}
                      itemStyle={{ color: chartColor, fontSize: 12 }}
                      formatter={(v: unknown) => [`${currencySymbol}${Number(v).toFixed(2)}`, 'Close']} />
                    <Area type="monotone" dataKey="close" stroke={chartColor} strokeWidth={1.5}
                      fill="url(#priceGrad)" dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <p className={`text-sm ${priceError ? 'text-accent-yellow' : 'text-text-muted'}`}>
                    {priceError || 'No price data available'}
                  </p>
                  {activeSymbol && (
                    <button
                      onClick={() => loadPrices(activeSymbol, range)}
                      className="mt-3 text-xs text-accent-blue hover:text-accent-blue/80 transition-colors"
                    >
                      Retry price history
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Tab bar */}
          <div>
            <div className="flex gap-1 border-b border-bg-border mb-4 overflow-x-auto">
              {TABS.map(t => (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={`px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    tab === t.id ? 'tab-active' : 'tab-inactive'
                  }`}>
                  {t.label}
                </button>
              ))}
            </div>

            {/* ── Overview ── */}
            {tab === 'overview' && (
              <div className="space-y-4 fade-in">

                <div className="card">
                  <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
                    <div>
                      <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Decision Snapshot</div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className={`px-3 py-1 rounded-xl border text-sm font-semibold ${SIGNAL_TONE_STYLE[snapshotTone]}`}>
                          {snapshotHeadline}
                        </span>
                        {decision.action && (
                          <span className={`px-3 py-1 rounded-xl border text-xs font-medium ${SIGNAL_TONE_STYLE[decisionActionTone]}`}>
                            Your plan: {decision.action}
                          </span>
                        )}
                      </div>
                      <p className="text-text-secondary text-sm mt-3 max-w-3xl leading-relaxed">{snapshotSummary}</p>
                    </div>
                    <button
                      onClick={() => setTab('decision')}
                      className="text-xs text-accent-blue hover:text-accent-blue/80 transition-colors"
                    >
                      Update thesis tracker
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {snapshotSignals.map(signal => (
                      <div key={signal.label} className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                        <div className="flex items-center justify-between gap-3 mb-1.5">
                          <span className="text-text-muted text-xs uppercase tracking-wider">{signal.label}</span>
                          <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${SIGNAL_TONE_STYLE[signal.tone]}`}>
                            {signal.value}
                          </span>
                        </div>
                        <p className="text-text-secondary text-sm leading-relaxed">{signal.detail}</p>
                      </div>
                    ))}
                  </div>

                  {conflictingSignals.length > 0 && (
                    <div className="mt-4 rounded-xl border border-accent-yellow/20 bg-accent-yellow/10 p-4">
                      <div className="flex items-center gap-2 text-accent-yellow text-sm font-medium mb-2">
                        <AlertCircle size={15} />
                        Watch the conflicting signals
                      </div>
                      <div className="space-y-1.5">
                        {conflictingSignals.map((item, index) => (
                          <p key={index} className="text-accent-yellow text-sm leading-relaxed">{item}</p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <div className="card">
                    <div className="flex items-center gap-2 mb-4">
                      <div className="w-8 h-8 rounded-lg bg-accent-blue/10 flex items-center justify-center">
                        <Target size={15} className="text-accent-blue" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-text-primary">Risk / Reward</h3>
                        <p className="text-text-muted text-xs">Frame upside, downside, and discipline around the current price</p>
                      </div>
                    </div>

                    {quote && (downsideTarget || baseTarget || upsideTarget) ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {[
                            { label: 'Conservative Floor', value: downsideTarget, pct: downsidePct, tone: downsidePct != null && downsidePct < 0 ? 'negative' : 'neutral', hint: 'AI bear / analyst low' },
                            { label: 'Base Case', value: baseTarget, pct: basePct, tone: basePct != null && basePct > 0 ? 'positive' : 'warning', hint: 'AI base / analyst mean' },
                            { label: 'Stretch Upside', value: upsideTarget, pct: upsidePct, tone: upsidePct != null && upsidePct > 0 ? 'positive' : 'neutral', hint: 'AI bull / analyst high' },
                          ].map(target => (
                            <div key={target.label} className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                              <div className="text-text-muted text-xs uppercase tracking-wider mb-1">{target.label}</div>
                              <div className="text-text-primary font-semibold text-lg number-font">
                                {target.value ? formatMoney(target.value, currencySymbol) : 'N/A'}
                              </div>
                              <div className={`text-sm number-font mt-1 ${target.tone === 'positive' ? 'text-accent-green' : target.tone === 'negative' ? 'text-accent-red' : 'text-text-muted'}`}>
                                {target.pct != null ? fmtPct(target.pct) : '—'}
                              </div>
                              <div className="text-text-muted text-xs mt-1">{target.hint}</div>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                            <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Current Price</div>
                            <div className="text-text-primary font-semibold text-lg number-font">{formatMoney(quote.regularMarketPrice, currencySymbol)}</div>
                            <div className="text-text-muted text-xs mt-1">Use this as the reference point for all target math</div>
                          </div>
                          <div className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                            <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Reward / Risk</div>
                            <div className="text-text-primary font-semibold text-lg number-font">
                              {rewardRiskRatio ? `${rewardRiskRatio.toFixed(2)}x` : 'N/A'}
                            </div>
                            <div className="text-text-muted text-xs mt-1">Base-case upside divided by conservative downside</div>
                          </div>
                          <div className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                            <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Position Fit</div>
                            <div className="text-text-primary font-semibold text-lg number-font">
                              {holdingWeight != null ? `${holdingWeight.toFixed(1)}%` : 'Watchlist'}
                            </div>
                            <div className="text-text-muted text-xs mt-1">
                              {holdingWeight != null ? 'Current portfolio weight in this name' : 'Not currently held in portfolio'}
                            </div>
                          </div>
                        </div>

                        {(decision.buy_below || decision.trim_above) && (
                          <div className="rounded-xl border border-accent-blue/20 bg-accent-blue/5 p-4">
                            <div className="flex items-center gap-2 text-text-primary font-medium mb-2">
                              <Scale size={15} className="text-accent-blue" />
                              Entry discipline
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                              <div>
                                <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Buy Below</div>
                                <div className="text-text-primary">{decision.buy_below || 'Not set'}</div>
                              </div>
                              <div>
                                <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Trim Above</div>
                                <div className="text-text-primary">{decision.trim_above || 'Not set'}</div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-center py-8">
                        <p className="text-text-muted text-sm">Generate AI Analysis or use analyst targets to unlock the risk / reward framing.</p>
                      </div>
                    )}
                  </div>

                  <div className="card">
                    <div className="flex items-center gap-2 mb-4">
                      <div className="w-8 h-8 rounded-lg bg-accent-purple/10 flex items-center justify-center">
                        <BookMarked size={15} className="text-accent-purple" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-text-primary">Thesis Tracker</h3>
                        <p className="text-text-muted text-xs">Keep your personal plan next to the research, not in a separate mental model</p>
                      </div>
                    </div>

                    {hasDecisionPlan ? (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                          <span className={`px-3 py-1 rounded-xl border text-sm font-medium ${SIGNAL_TONE_STYLE[trackerStatus.tone]}`}>
                            {trackerStatus.label}
                          </span>
                          <span className="text-text-muted text-xs">
                            {decisionUpdatedAt ? `Updated ${timeAgo(decisionUpdatedAt)}` : 'Not saved yet'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                            <div className="flex items-center gap-2 text-text-muted text-xs uppercase tracking-wider mb-1">
                              <Wallet size={13} />
                              Buy Below
                            </div>
                            <div className="text-text-primary text-sm">{decision.buy_below || 'Not set'}</div>
                          </div>
                          <div className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                            <div className="flex items-center gap-2 text-text-muted text-xs uppercase tracking-wider mb-1">
                              <TrendingDown size={13} />
                              Trim Above
                            </div>
                            <div className="text-text-primary text-sm">{decision.trim_above || 'Not set'}</div>
                          </div>
                          <div className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                            <div className="flex items-center gap-2 text-text-muted text-xs uppercase tracking-wider mb-1">
                              <CalendarClock size={13} />
                              Next Review
                            </div>
                            <div className="text-text-primary text-sm">{formatReviewDate(decision.next_review_date)}</div>
                          </div>
                          <div className="rounded-xl border border-bg-border bg-bg-hover/40 p-3">
                            <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Action</div>
                            <div className="text-text-primary text-sm">{decision.action || 'Not set'}</div>
                          </div>
                        </div>

                        {decision.thesis && (
                          <div>
                            <div className="text-text-muted text-xs uppercase tracking-wider mb-1.5">Thesis</div>
                            <p className="text-text-secondary text-sm leading-relaxed">{decision.thesis}</p>
                          </div>
                        )}

                        {decision.thesis_break && (
                          <div className="rounded-xl border border-accent-red/20 bg-accent-red/5 p-4">
                            <div className="text-accent-red text-xs uppercase tracking-wider mb-1.5">Thesis Breaks If</div>
                            <p className="text-text-secondary text-sm leading-relaxed">{decision.thesis_break}</p>
                          </div>
                        )}

                        {decision.triggers && (
                          <div>
                            <div className="text-text-muted text-xs uppercase tracking-wider mb-1.5">Triggers</div>
                            <p className="text-text-secondary text-sm leading-relaxed">{decision.triggers}</p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-center py-8">
                        <p className="text-text-muted text-sm max-w-sm mx-auto">
                          Add a buy level, trim level, thesis break condition, and next review date so the rest of this research turns into a real decision framework.
                        </p>
                        <button
                          onClick={() => setTab('decision')}
                          className="mt-4 text-sm text-accent-blue hover:text-accent-blue/80 transition-colors"
                        >
                          Set up thesis tracker
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Business Summary */}
                {fundamentals?.longBusinessSummary && (
                  <div className="card">
                    <h3 className="font-semibold text-text-primary mb-2">Business Summary</h3>
                    <p className="text-text-secondary text-sm leading-relaxed">{fundamentals.longBusinessSummary}</p>
                  </div>
                )}

                {/* ── Scorecard ── */}
                {fundamentals && (() => {
                  const scores = computeScorecard(fundamentals)
                  const passes = scores.filter(s => s.status === 'pass').length
                  const fails  = scores.filter(s => s.status === 'fail').length
                  const total  = scores.length
                  return (
                    <div className="card">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-semibold text-text-primary">Scorecard</h3>
                        <div className="flex items-center gap-3 text-xs">
                          <span className="flex items-center gap-1 text-accent-green"><span className="w-2 h-2 rounded-full bg-accent-green" />{passes} pass</span>
                          <span className="flex items-center gap-1 text-accent-yellow"><span className="w-2 h-2 rounded-full bg-accent-yellow" />{scores.filter(s => s.status === 'warn').length} warn</span>
                          <span className="flex items-center gap-1 text-accent-red"><span className="w-2 h-2 rounded-full bg-accent-red" />{fails} fail</span>
                          <span className="text-text-muted">of {total}</span>
                        </div>
                      </div>
                      {/* Overall bar */}
                      <div className="flex h-1.5 rounded-full overflow-hidden mb-4 gap-0.5">
                        {scores.map((s, i) => (
                          <div key={i} className={`flex-1 rounded-sm ${s.status === 'pass' ? 'bg-accent-green' : s.status === 'warn' ? 'bg-accent-yellow' : 'bg-accent-red'}`} />
                        ))}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {scores.map((s) => (
                          <div key={s.label} className={`rounded-xl p-3 border ${
                            s.status === 'pass' ? 'bg-accent-green/5 border-accent-green/20' :
                            s.status === 'warn' ? 'bg-accent-yellow/5 border-accent-yellow/20' :
                                                  'bg-accent-red/5 border-accent-red/20'
                          }`}>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-text-muted text-xs">{s.label}</span>
                              <span className={`text-xs font-bold ${
                                s.status === 'pass' ? 'text-accent-green' :
                                s.status === 'warn' ? 'text-accent-yellow' : 'text-accent-red'
                              }`}>{s.status === 'pass' ? '✓' : s.status === 'warn' ? '◐' : '✗'}</span>
                            </div>
                            <div className={`text-sm font-bold number-font ${
                              s.status === 'pass' ? 'text-accent-green' :
                              s.status === 'warn' ? 'text-accent-yellow' : 'text-accent-red'
                            }`}>{s.value}</div>
                            <div className="text-text-muted text-xs mt-0.5 leading-tight">{s.note}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })()}

                {/* ── Pros & Cons ── */}
                {fundamentals && (() => {
                  const { pros, cons } = computeProsCons(fundamentals)
                  if (!pros.length && !cons.length) return null
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="card border-accent-green/20">
                        <h3 className="font-semibold text-accent-green mb-3 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-md bg-accent-green/15 flex items-center justify-center text-xs">✓</span>
                          Strengths
                        </h3>
                        {pros.length > 0 ? (
                          <ul className="space-y-2.5">
                            {pros.map((p, i) => (
                              <li key={i} className="flex items-start gap-2.5 text-sm">
                                <span className="text-accent-green shrink-0 mt-0.5 font-bold">+</span>
                                <span className="text-text-secondary leading-snug">{p}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-text-muted text-sm">No notable strengths identified from available data.</p>
                        )}
                      </div>
                      <div className="card border-accent-red/20">
                        <h3 className="font-semibold text-accent-red mb-3 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-md bg-accent-red/15 flex items-center justify-center text-xs">✗</span>
                          Weaknesses
                        </h3>
                        {cons.length > 0 ? (
                          <ul className="space-y-2.5">
                            {cons.map((c, i) => (
                              <li key={i} className="flex items-start gap-2.5 text-sm">
                                <span className="text-accent-red shrink-0 mt-0.5 font-bold">−</span>
                                <span className="text-text-secondary leading-snug">{c}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-text-muted text-sm">No notable weaknesses identified from available data.</p>
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* ── Detailed Metrics ── */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="card">
                    <h3 className="font-semibold text-text-primary mb-3">Valuation</h3>
                    {[
                      ['P/E (TTM)', fundamentals?.trailingPE?.toFixed(1)],
                      ['P/E (Forward)', fundamentals?.forwardPE?.toFixed(1)],
                      ['PEG Ratio', fundamentals?.pegRatio?.toFixed(2)],
                      ['P/B', fundamentals?.priceToBook?.toFixed(2)],
                      ['P/S (TTM)', fundamentals?.priceToSales?.toFixed(2)],
                      ['EV', formatMarketCap(fundamentals?.enterpriseValue ?? 0)],
                      ['EPS (TTM)', fundamentals?.trailingEps?.toFixed(2)],
                      ['EPS (Forward)', fundamentals?.forwardEps?.toFixed(2)],
                      ['Book Value', fundamentals?.bookValue?.toFixed(2)],
                      ['Beta', fundamentals?.beta?.toFixed(2)],
                    ].map(([l, v]) => metricRow(l as string, v))}
                  </div>
                  <div className="card">
                    <h3 className="font-semibold text-text-primary mb-3">Financials</h3>
                    {[
                      ['Revenue', formatNumber(fundamentals?.totalRevenue ?? 0)],
                      ['Revenue Growth', fundamentals?.revenueGrowth ? fmtPct(fundamentals.revenueGrowth) : 'N/A'],
                      ['Gross Margin', fundamentals?.grossMargins ? fmtPct(fundamentals.grossMargins) : 'N/A'],
                      ['Operating Margin', fundamentals?.operatingMargins ? fmtPct(fundamentals.operatingMargins) : 'N/A'],
                      ['Net Margin', fundamentals?.profitMargins ? fmtPct(fundamentals.profitMargins) : 'N/A'],
                      ['EBITDA Margin', fundamentals?.ebitdaMargins ? fmtPct(fundamentals.ebitdaMargins) : 'N/A'],
                      ['Free Cash Flow', formatNumber(fundamentals?.freeCashflow ?? 0)],
                      ['Op. Cash Flow', formatNumber(fundamentals?.operatingCashflow ?? 0)],
                      ['ROE', fundamentals?.returnOnEquity ? fmtPct(fundamentals.returnOnEquity) : 'N/A'],
                      ['ROA', fundamentals?.returnOnAssets ? fmtPct(fundamentals.returnOnAssets) : 'N/A'],
                    ].map(([l, v]) => metricRow(l as string, v))}
                  </div>
                  <div className="card">
                    <h3 className="font-semibold text-text-primary mb-3">Balance Sheet</h3>
                    {[
                      ['Total Debt', formatNumber(fundamentals?.totalDebt ?? 0)],
                      ['Total Cash', formatNumber(fundamentals?.totalCash ?? 0)],
                      ['D/E Ratio', fundamentals?.debtToEquity?.toFixed(2)],
                      ['Current Ratio', fundamentals?.currentRatio?.toFixed(2)],
                      ['Quick Ratio', fundamentals?.quickRatio?.toFixed(2)],
                    ].map(([l, v]) => metricRow(l as string, v))}
                  </div>
                  <div className="card">
                    <h3 className="font-semibold text-text-primary mb-3">Dividends & Technicals</h3>
                    {[
                      ['Dividend Yield', fundamentals?.dividendYield ? fmtPct(fundamentals.dividendYield) : 'N/A'],
                      ['Dividend Rate', fundamentals?.dividendRate?.toFixed(2)],
                      ['Payout Ratio', fundamentals?.payoutRatio ? `${(fundamentals.payoutRatio * 100).toFixed(1)}%` : 'N/A'],
                      ['Ex-Div Date', fundamentals?.exDividendDate],
                      ['Earnings Growth', fundamentals?.earningsGrowth ? fmtPct(fundamentals.earningsGrowth) : 'N/A'],
                      ['52W Change', fundamentals?.fiftyTwoWeekChange ? fmtPct(fundamentals.fiftyTwoWeekChange) : 'N/A'],
                      ['50D MA', fundamentals?.fiftyDayAverage?.toFixed(2)],
                      ['200D MA', fundamentals?.twoHundredDayAverage?.toFixed(2)],
                    ].map(([l, v]) => metricRow(l as string, v))}
                  </div>
                </div>

                {/* ── Company Research ── */}
                {(profileLoading || companyProfile || profileError) && (
                  <div className="card">
                    <h3 className="font-semibold text-text-primary mb-4">Company Research</h3>

                    {profileError && !profileLoading && (
                      <div className="rounded-xl border border-accent-yellow/20 bg-accent-yellow/10 px-3 py-2.5 text-accent-yellow text-sm mb-4">
                        {profileError}
                      </div>
                    )}

                    {profileLoading && !companyProfile && (
                      <div className="space-y-2">{[...Array(4)].map((_, i) => <Sk key={i} w="w-full" h="h-4" />)}</div>
                    )}

                    {companyProfile && (
                      <div className="space-y-5">
                        {/* Executives */}
                        {companyProfile.officers.length > 0 && (
                          <div>
                            <h4 className="text-text-muted text-xs uppercase tracking-wider mb-3">Key Executives</h4>
                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[480px]">
                                <thead>
                                  <tr className="border-b border-bg-border">
                                    {['Name', 'Title', 'Age', 'Total Compensation'].map(h => (
                                      <th key={h} className={`py-2 px-3 text-xs font-medium text-text-muted uppercase tracking-wider ${h === 'Name' ? 'text-left' : h === 'Title' ? 'text-left' : 'text-right'}`}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {companyProfile.officers.map((o, i) => (
                                    <tr key={i} className="border-b border-bg-border/50 hover:bg-bg-hover/30 transition-colors">
                                      <td className="py-2.5 px-3 text-text-primary text-sm font-medium">{o.name}</td>
                                      <td className="py-2.5 px-3 text-text-secondary text-sm">{o.title}</td>
                                      <td className="py-2.5 px-3 text-text-muted text-sm text-right">{o.age ?? '—'}</td>
                                      <td className="py-2.5 px-3 text-right">
                                        {o.totalPay
                                          ? <span className="text-text-secondary text-sm number-font">{formatNumber(o.totalPay)}</span>
                                          : <span className="text-text-muted text-sm">—</span>}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Governance Risk */}
                        {companyProfile.overallRisk != null && (
                          <div>
                            <h4 className="text-text-muted text-xs uppercase tracking-wider mb-3">Governance Risk Scores <span className="normal-case">(1 = low risk, 10 = high risk)</span></h4>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              {[
                                { label: 'Overall', val: companyProfile.overallRisk },
                                { label: 'Audit', val: companyProfile.auditRisk },
                                { label: 'Board', val: companyProfile.boardRisk },
                                { label: 'Compensation', val: companyProfile.compensationRisk },
                              ].map(({ label, val }) => {
                                if (val == null) return null
                                const color = val <= 3 ? 'text-accent-green' : val <= 6 ? 'text-accent-yellow' : 'text-accent-red'
                                const bg    = val <= 3 ? 'bg-accent-green/10 border-accent-green/20' : val <= 6 ? 'bg-accent-yellow/10 border-accent-yellow/20' : 'bg-accent-red/10 border-accent-red/20'
                                return (
                                  <div key={label} className={`rounded-xl border p-3 text-center ${bg}`}>
                                    <div className="text-text-muted text-xs mb-1">{label}</div>
                                    <div className={`text-xl font-bold number-font ${color}`}>{val}</div>
                                    <div className={`text-xs mt-0.5 ${color}`}>{val <= 3 ? 'Low' : val <= 6 ? 'Moderate' : 'High'}</div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

              </div>
            )}

            {/* ── Quarterly ── */}
            {tab === 'quarterly' && (
              <div className="space-y-4 fade-in">
                {quarterlyIncomeStatement.length > 0 ? (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                      <div className="card">
                        <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Latest Quarter</div>
                        <div className="text-text-primary text-lg font-semibold">{latestQuarter ? formatQuarterLabel(latestQuarter.quarterEnd) : 'N/A'}</div>
                        <div className="text-text-muted text-xs mt-2">Most recent reported quarter from Yahoo Finance income statement history.</div>
                      </div>

                      <div className="card">
                        <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Revenue</div>
                        <div className="text-text-primary text-lg font-semibold number-font">
                          {formatStatementValue(latestQuarter?.totalRevenue, currencySymbol)}
                        </div>
                        <div className="flex gap-2 mt-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${SIGNAL_TONE_STYLE[growthTone(revenueQoQ)]}`}>
                            QoQ {formatDelta(revenueQoQ)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${SIGNAL_TONE_STYLE[growthTone(revenueYoY)]}`}>
                            YoY {formatDelta(revenueYoY)}
                          </span>
                        </div>
                      </div>

                      <div className="card">
                        <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Net Income</div>
                        <div className="text-text-primary text-lg font-semibold number-font">
                          {formatStatementValue(latestQuarter?.netIncome, currencySymbol)}
                        </div>
                        <div className="flex gap-2 mt-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${SIGNAL_TONE_STYLE[growthTone(netIncomeQoQ)]}`}>
                            QoQ {formatDelta(netIncomeQoQ)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${SIGNAL_TONE_STYLE[growthTone(netIncomeYoY)]}`}>
                            YoY {formatDelta(netIncomeYoY)}
                          </span>
                        </div>
                      </div>

                      <div className="card">
                        <div className="text-text-muted text-xs uppercase tracking-wider mb-1">Margins</div>
                        <div className="space-y-2 mt-2">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-text-secondary text-sm">Gross</span>
                            <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${SIGNAL_TONE_STYLE[grossMarginTone]}`}>
                              {grossMarginLatest != null ? `${grossMarginLatest.toFixed(1)}%` : 'N/A'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-text-secondary text-sm">EBIT</span>
                            <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium ${SIGNAL_TONE_STYLE[ebitMarginTone]}`}>
                              {ebitMarginLatest != null ? `${ebitMarginLatest.toFixed(1)}%` : 'N/A'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-text-secondary text-sm">Net</span>
                            <span className="text-text-primary text-sm font-medium number-font">
                              {netMarginLatest != null ? `${netMarginLatest.toFixed(1)}%` : 'N/A'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="card">
                      <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
                        <div>
                          <h3 className="font-semibold text-text-primary">Quarterly Income Statement</h3>
                          <p className="text-text-muted text-xs mt-1">
                            QoQ compares with the previous quarter. YoY compares with the same quarter last year when enough history exists.
                          </p>
                        </div>
                        <div className="text-text-muted text-xs">
                          Showing the latest {quarterlyColumns.length} reported quarter{quarterlyColumns.length === 1 ? '' : 's'}
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[840px]">
                          <thead>
                            <tr className="border-b border-bg-border">
                              <th className="py-3 px-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">Metric</th>
                              {quarterlyColumns.map(entry => (
                                <th key={entry.quarterEnd} className="py-3 px-3 text-right text-xs font-medium text-text-muted uppercase tracking-wider">
                                  {formatQuarterLabel(entry.quarterEnd)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {quarterlyRows.map(row => (
                              <tr key={row.label} className="border-b border-bg-border/50 hover:bg-bg-hover/30 transition-colors">
                                <td className="py-3 px-3 text-text-secondary text-sm font-medium">{row.label}</td>
                                {quarterlyColumns.map(entry => {
                                  const value = row.valueFor(entry)
                                  const displayValue = row.type === 'percent'
                                    ? (value != null ? `${value.toFixed(1)}%` : 'N/A')
                                    : formatStatementValue(value, currencySymbol)
                                  return (
                                    <td key={`${row.label}-${entry.quarterEnd}`} className="py-3 px-3 text-right text-sm number-font text-text-primary">
                                      {displayValue}
                                    </td>
                                  )
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="card text-center py-12 text-text-muted">
                    Quarterly income statement data is not available for this symbol right now.
                  </div>
                )}
              </div>
            )}

            {/* ── Analyst Outlook ── */}
            {tab === 'outlook' && (
              <div className="space-y-4 fade-in">
                {fundamentals ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="card">
                      <h3 className="font-semibold text-text-primary mb-4">Price Targets</h3>
                      <div className="space-y-3">
                        {[
                          { label: 'Mean Target', val: fundamentals.targetMeanPrice, color: 'text-accent-blue' },
                          { label: 'High Target', val: fundamentals.targetHighPrice, color: 'text-accent-green' },
                          { label: 'Low Target', val: fundamentals.targetLowPrice, color: 'text-accent-red' },
                          { label: 'Median Target', val: fundamentals.targetMedianPrice, color: 'text-text-primary' },
                        ].map(({ label, val, color }) => (
                          <div key={label} className="flex justify-between items-center py-1.5">
                            <span className="text-text-muted text-sm">{label}</span>
                            <span className={`number-font font-semibold ${color}`}>
                              {val ? `${currencySymbol}${val.toFixed(2)}` : 'N/A'}
                            </span>
                          </div>
                        ))}
                        <div className="pt-3 border-t border-bg-border space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="text-text-muted text-sm">Consensus</span>
                            <span className="badge-blue uppercase">{fundamentals.recommendationKey || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-text-muted text-sm">Rating (1=SB, 5=SS)</span>
                            <span className="number-font text-text-primary">{fundamentals.recommendationMean?.toFixed(1)} / 5</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-text-muted text-sm">Analyst Count</span>
                            <span className="number-font text-text-primary">{fundamentals.numberOfAnalystOpinions}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="card">
                      <h3 className="font-semibold text-text-primary mb-4">Recommendation Trend</h3>
                      {recommendations.length > 0 ? (
                        <div className="h-52">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={recommendations.slice(0, 4).reverse()} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
                              <XAxis dataKey="period" tick={{ fill: '#4a4a6a', fontSize: 11 }} axisLine={false} tickLine={false} />
                              <YAxis tick={{ fill: '#4a4a6a', fontSize: 10 }} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={{ background: '#13131f', border: '1px solid #1e1e35', borderRadius: 8 }} />
                              <Bar dataKey="strongBuy" name="Strong Buy" fill="#22c55e" stackId="a" />
                              <Bar dataKey="buy" name="Buy" fill="#4ade80" stackId="a" />
                              <Bar dataKey="hold" name="Hold" fill="#f59e0b" stackId="a" />
                              <Bar dataKey="sell" name="Sell" fill="#f97316" stackId="a" />
                              <Bar dataKey="strongSell" name="Strong Sell" fill="#f43f5e" stackId="a" radius={[3, 3, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="text-text-muted text-sm text-center py-14">No recommendation trend data</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="card text-center py-12 text-text-muted">No analyst data available.</div>
                )}
              </div>
            )}

            {/* ── Shareholding ── */}
            {tab === 'shareholding' && (
              <div className="space-y-4 fade-in">
                {fundamentals ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="card">
                      <h3 className="font-semibold text-text-primary mb-4">Ownership Structure</h3>
                      <div className="space-y-5">
                        {[
                          { label: 'Institutional Investors', val: fundamentals.heldPercentInstitutions * 100, color: '#4f8ef7' },
                          { label: 'Insiders / Promoters', val: fundamentals.heldPercentInsiders * 100, color: '#a855f7' },
                          {
                            label: 'Public / Float',
                            val: Math.max(0, 100 - fundamentals.heldPercentInstitutions * 100 - fundamentals.heldPercentInsiders * 100),
                            color: '#22c55e',
                          },
                        ].map(({ label, val, color }) => (
                          <div key={label}>
                            <div className="flex justify-between mb-1.5">
                              <span className="text-text-secondary text-sm">{label}</span>
                              <span className="number-font text-text-primary text-sm">{val.toFixed(1)}%</span>
                            </div>
                            <div className="h-2 bg-bg-hover rounded-full overflow-hidden">
                              <div className="h-full rounded-full transition-all duration-500"
                                style={{ width: `${Math.min(val, 100)}%`, backgroundColor: color }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="card">
                      <h3 className="font-semibold text-text-primary mb-3">Float & Company Info</h3>
                      {[
                        ['Shares Outstanding', formatNumber(fundamentals.sharesOutstanding)],
                        ['Float Shares', formatNumber(fundamentals.floatShares)],
                        ['Short Ratio', fundamentals.shortRatio?.toFixed(2)],
                        ['Employees', fundamentals.fullTimeEmployees?.toLocaleString()],
                        ['Country', fundamentals.country],
                        ['City', fundamentals.city],
                      ].map(([l, v]) => metricRow(l as string, v))}
                    </div>
                  </div>
                ) : (
                  <div className="card text-center py-12 text-text-muted">No shareholding data available.</div>
                )}
              </div>
            )}

            {/* ── AI Analysis ── */}
            {tab === 'ai' && (
              <div className="space-y-4 fade-in">
                {!aiSummary && !aiLoading && (
                  <div className="card flex flex-col items-center py-14 gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-accent-purple/10 flex items-center justify-center">
                      <Sparkles size={24} className="text-accent-purple" />
                    </div>
                    <div className="text-center">
                      <h3 className="text-text-primary font-semibold mb-1">AI-Powered Equity Analysis</h3>
                      <p className="text-text-muted text-sm max-w-xs">
                        Get an analyst-grade report with bull/bear case, price targets, catalysts, risks, and an action plan.
                      </p>
                      <p className="text-text-muted text-xs mt-2 max-w-sm">
                        This is a model-generated view built from the data available in the app. Treat it as research support, not a verified recommendation.
                      </p>
                    </div>
                    {aiError && (
                      <p className="text-accent-red text-sm text-center max-w-sm">{aiError}</p>
                    )}
                    <button onClick={runAI}
                      disabled={!fundamentals || !quote}
                      className="flex items-center gap-2 bg-accent-purple hover:bg-accent-purple/80 disabled:opacity-50 text-white px-6 py-2.5 rounded-xl text-sm font-medium transition-colors">
                      <Sparkles size={14} />
                      Generate Analysis
                    </button>
                  </div>
                )}

                {aiSummary && aiCacheFetchedAt && (
                  <div className="flex items-center justify-between px-1">
                    <span className="text-text-muted text-xs">Analysis from {timeAgo(aiCacheFetchedAt)}</span>
                    <button onClick={runAI} disabled={aiLoading}
                      className="flex items-center gap-1.5 text-text-muted hover:text-accent-purple text-xs transition-colors disabled:opacity-50">
                      <RefreshCw size={11} /> Refresh Analysis
                    </button>
                  </div>
                )}

                {aiLoading && (
                  <div className="card">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-2 h-2 rounded-full bg-accent-purple animate-pulse" />
                      <span className="text-text-muted text-sm">Analysing {activeSymbol}…</span>
                    </div>
                    <div className="space-y-2">
                      {[...Array(4)].map((_, i) => <Sk key={i} w="w-full" h="h-4" />)}
                    </div>
                  </div>
                )}

                {aiSummary && (() => {
                  const vs = VERDICT_STYLE[aiSummary.verdict] ?? VERDICT_STYLE.HOLD
                  return (
                    <div className="space-y-4">
                      {/* Verdict banner */}
                      <div className={`card border ${vs.border} ${vs.bg}`}>
                        <div className="flex items-start justify-between flex-wrap gap-4">
                          <div>
                            <div className="flex items-center gap-3 mb-2 flex-wrap">
                              <span className={`text-2xl font-bold ${vs.text}`}>{aiSummary.verdictLabel}</span>
                              <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border ${vs.border} ${vs.text}`}>
                                {aiSummary.verdict}
                              </span>
                              <span className="badge-blue">Confidence: {aiSummary.confidenceLevel}</span>
                            </div>
                            <p className="text-text-primary font-medium">{aiSummary.headline}</p>
                          </div>
                          <div className="text-right">
                            <div className="text-text-muted text-xs mb-1">Future Score</div>
                            <div className={`text-3xl font-bold number-font ${vs.text}`}>{aiSummary.futureScore}/10</div>
                            <div className="text-text-muted text-xs">{aiSummary.timeHorizon.replace('_', ' ')}</div>
                          </div>
                        </div>
                        <p className="text-text-secondary text-sm mt-3 leading-relaxed">{aiSummary.executiveSummary}</p>
                      </div>

                      {/* Bull / Bear */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="card">
                          <h3 className="text-accent-green font-semibold mb-3 flex items-center gap-2">
                            <TrendingUp size={15} /> Bull Case
                          </h3>
                          <div className="space-y-3">
                            {aiSummary.bullCase.map((b, i) => (
                              <div key={i}>
                                <div className="text-text-primary text-sm font-medium">{b.title}</div>
                                <div className="text-text-muted text-xs mt-0.5 leading-relaxed">{b.detail}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="card">
                          <h3 className="text-accent-red font-semibold mb-3 flex items-center gap-2">
                            <TrendingDown size={15} /> Bear Case
                          </h3>
                          <div className="space-y-3">
                            {aiSummary.bearCase.map((b, i) => (
                              <div key={i}>
                                <div className="text-text-primary text-sm font-medium">{b.title}</div>
                                <div className="text-text-muted text-xs mt-0.5 leading-relaxed">{b.detail}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Key Metrics */}
                      <div className="card">
                        <h3 className="font-semibold text-text-primary mb-3">Key Metrics</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
                          {aiSummary.keyMetrics.map((m, i) => (
                            <div key={i} className="flex items-center justify-between py-2 border-b border-bg-border/50 last:border-0">
                              <div className="mr-3 min-w-0">
                                <div className="text-text-secondary text-sm truncate">{m.metric}</div>
                                <div className="text-text-muted text-xs truncate">{m.interpretation}</div>
                              </div>
                              <span className={`number-font text-sm font-medium shrink-0 ${
                                m.signal === 'POSITIVE' ? 'text-accent-green' :
                                m.signal === 'NEGATIVE' ? 'text-accent-red' : 'text-text-primary'
                              }`}>{m.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Price Targets */}
                      <div className="card">
                        <h3 className="font-semibold text-text-primary mb-4">AI Price Targets</h3>
                        <div className="grid grid-cols-3 gap-4 text-center">
                          <div className="bg-accent-red/5 rounded-xl py-4">
                            <div className="text-text-muted text-xs mb-1">Bear</div>
                            <div className="text-accent-red font-bold number-font text-xl">{aiSummary.priceTargets.bear}</div>
                          </div>
                          <div className="bg-accent-blue/5 rounded-xl py-4 border border-accent-blue/20">
                            <div className="text-text-muted text-xs mb-1">Base</div>
                            <div className="text-accent-blue font-bold number-font text-xl">{aiSummary.priceTargets.base}</div>
                          </div>
                          <div className="bg-accent-green/5 rounded-xl py-4">
                            <div className="text-text-muted text-xs mb-1">Bull</div>
                            <div className="text-accent-green font-bold number-font text-xl">{aiSummary.priceTargets.bull}</div>
                          </div>
                        </div>
                        <p className="text-text-muted text-xs text-center mt-3">{aiSummary.priceTargets.note}</p>
                      </div>

                      {/* Action Plan */}
                      <div className="card">
                        <h3 className="font-semibold text-text-primary mb-2">Action Plan</h3>
                        <p className="text-text-secondary text-sm leading-relaxed">{aiSummary.actionPlan}</p>
                        <div className="mt-3 p-3 bg-bg-hover rounded-lg border-l-4 border-accent-blue">
                          <p className="text-text-primary text-sm font-medium">{aiSummary.bottomLine}</p>
                        </div>
                      </div>

                      {/* Catalysts & Risks */}
                      {(aiSummary.catalysts?.length > 0 || aiSummary.riskFactors?.length > 0) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {aiSummary.catalysts?.length > 0 && (
                            <div className="card">
                              <h3 className="font-semibold text-text-primary mb-3">Catalysts</h3>
                              <div className="space-y-2">
                                {aiSummary.catalysts.map((c, i) => (
                                  <div key={i} className="flex items-start gap-3 py-1.5">
                                    <span className={`text-xs px-2 py-0.5 rounded font-medium shrink-0 ${
                                      c.impact === 'HIGH' ? 'badge-green' : c.impact === 'MEDIUM' ? 'badge-yellow' : 'badge-blue'
                                    }`}>{c.impact}</span>
                                    <div>
                                      <div className="text-text-primary text-sm">{c.event}</div>
                                      <div className="text-text-muted text-xs">{c.timeframe}</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {aiSummary.riskFactors?.length > 0 && (
                            <div className="card">
                              <h3 className="font-semibold text-text-primary mb-3">Risk Factors</h3>
                              <div className="space-y-2">
                                {aiSummary.riskFactors.map((r, i) => (
                                  <div key={i} className="flex items-start gap-3 py-1.5">
                                    <span className={`text-xs px-2 py-0.5 rounded font-medium shrink-0 ${
                                      r.severity === 'HIGH' ? 'badge-red' : r.severity === 'MEDIUM' ? 'badge-yellow' : 'badge-blue'
                                    }`}>{r.severity}</span>
                                    <div>
                                      <div className="text-text-primary text-sm">{r.risk}</div>
                                      <div className="text-text-muted text-xs">{r.mitigation}</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            )}

            {/* ── News & Sentiment ── */}
            {tab === 'news' && (
              <div className="space-y-4 fade-in">

                {newsError && (
                  <div className="flex items-start gap-3 bg-accent-red/10 border border-accent-red/20 rounded-xl p-4">
                    <AlertCircle size={15} className="text-accent-red mt-0.5 shrink-0" />
                    <p className="text-accent-red text-sm">{newsError}</p>
                  </div>
                )}

                {sentimentError && !newsError && (
                  <div className="flex items-start gap-3 bg-accent-yellow/10 border border-accent-yellow/20 rounded-xl p-4">
                    <AlertCircle size={15} className="text-accent-yellow mt-0.5 shrink-0" />
                    <p className="text-accent-yellow text-sm">{sentimentError}</p>
                  </div>
                )}

                {/* Sentiment Overview */}
                {(sentimentLoading || sentiment) && (
                  <div className="card">
                    <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                      <h3 className="font-semibold text-text-primary">Market Sentiment</h3>
                      <div className="flex items-center gap-3 flex-wrap">
                        {sentiment && (
                          <div className="flex items-center gap-2">
                            <span className={`text-sm font-bold ${
                              sentiment.overallSentiment === 'BULLISH' ? 'text-accent-green' :
                              sentiment.overallSentiment === 'BEARISH' ? 'text-accent-red' : 'text-accent-yellow'
                            }`}>{sentiment.overallSentiment}</span>
                            <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                              sentiment.confidence === 'HIGH' ? 'badge-green' :
                              sentiment.confidence === 'MEDIUM' ? 'badge-yellow' : 'badge-red'
                            }`}>{sentiment.confidence} confidence</span>
                          </div>
                        )}
                        {sentimentFetchedAt && (
                          <span className="text-text-muted text-xs">Analyzed {timeAgo(sentimentFetchedAt)}</span>
                        )}
                        {news.length > 0 && (
                          <button onClick={reAnalyzeSentiment} disabled={sentimentLoading}
                            className="flex items-center gap-1.5 text-text-muted hover:text-accent-blue text-xs transition-colors disabled:opacity-50">
                            <RefreshCw size={11} /> Re-analyze
                          </button>
                        )}
                      </div>
                    </div>

                    {sentimentLoading && !sentiment && (
                      <div className="space-y-3">
                        <Sk w="w-full" h="h-2.5" />
                        <Sk w="w-3/4" h="h-4" />
                        <Sk w="w-full" h="h-4" />
                      </div>
                    )}

                    {sentiment && (
                      <>
                        <SentimentGauge score={sentiment.sentimentScore} />
                        <p className="text-text-secondary text-sm leading-relaxed mt-4">{sentiment.summary}</p>
                        {sentiment.keyThemes?.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-3">
                            {sentiment.keyThemes.map((t, i) => (
                              <span key={i} className="flex items-center gap-1.5 bg-bg-hover border border-bg-border rounded-lg px-3 py-1 text-xs text-text-secondary">
                                <span className="w-1.5 h-1.5 rounded-full bg-accent-blue shrink-0" />{t}
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* News list */}
                <div className="card">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold text-text-primary">
                      Latest News {news.length > 0 && <span className="text-text-muted font-normal text-sm">({news.length})</span>}
                    </h3>
                    {news.length > 0 && (
                      <button onClick={() => loadNews(activeSymbol)}
                        className="flex items-center gap-1.5 text-text-muted hover:text-text-primary text-xs transition-colors">
                        <RefreshCw size={11} /> Refresh
                      </button>
                    )}
                  </div>

                  {newsLoading && news.length === 0 && (
                    <div className="space-y-4">
                      {[...Array(6)].map((_, i) => (
                        <div key={i} className="flex gap-3 py-3 border-b border-bg-border last:border-0">
                          <div className="flex-1 space-y-2">
                            <Sk w="w-full" h="h-4" />
                            <Sk w="w-2/3" h="h-3" />
                          </div>
                          <Sk w="w-16" h="h-12" />
                        </div>
                      ))}
                    </div>
                  )}

                  {!newsLoading && news.length === 0 && !newsError && (
                    <div className="text-center py-10 text-text-muted text-sm">No news found for {activeSymbol}</div>
                  )}

                  <div className="divide-y divide-bg-border">
                    {news.map((item, idx) => {
                      const art = sentiment?.articleSentiments?.find(a => a.index === idx + 1)
                      const sentColor = art?.sentiment === 'POSITIVE' ? 'text-accent-green' :
                        art?.sentiment === 'NEGATIVE' ? 'text-accent-red' : 'text-accent-yellow'
                      const sentIcon = art?.sentiment === 'POSITIVE' ? '▲' :
                        art?.sentiment === 'NEGATIVE' ? '▼' : '●'
                      return (
                        <div key={item.uuid} className="flex items-start gap-3 py-3.5 hover:bg-bg-hover/30 rounded-lg px-2 -mx-2 transition-colors">
                          <span className={`shrink-0 text-xs font-bold mt-0.5 w-4 text-center ${art ? sentColor : 'text-text-muted'}`}>
                            {art ? sentIcon : '·'}
                          </span>
                          <div className="flex-1 min-w-0">
                            <a href={item.link} target="_blank" rel="noopener noreferrer"
                              className="text-text-primary text-sm font-medium hover:text-accent-blue transition-colors leading-snug block mb-1">
                              {item.title}
                            </a>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-text-muted text-xs font-medium">{item.publisher}</span>
                              <span className="text-text-muted text-xs">·</span>
                              <span className="text-text-muted text-xs">{timeAgo(item.publishedAt)}</span>
                              {item.relatedTickers?.filter(t => t !== activeSymbol.replace('.NS','').replace('.BO','')).slice(0,3).map(t => (
                                <span key={t} className="text-xs px-1.5 py-0.5 rounded bg-bg-hover text-text-muted border border-bg-border">{t}</span>
                              ))}
                            </div>
                            {art?.reason && (
                              <p className={`text-xs mt-1 ${sentColor} opacity-80`}>{art.reason}</p>
                            )}
                          </div>
                          {item.thumbnail && (
                            <img src={item.thumbnail} alt="" className="w-16 h-12 rounded-lg object-cover shrink-0 opacity-90" />
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

              </div>
            )}

            {/* ── Long-Term Outlook ── */}
            {tab === 'longterm' && (
              <div className="space-y-4 fade-in">
                {!ltOutlook && !ltLoading && (
                  <div className="card flex flex-col items-center py-14 gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-accent-cyan/10 flex items-center justify-center">
                      <span className="text-3xl">◈</span>
                    </div>
                    <div className="text-center">
                      <h3 className="text-text-primary font-semibold mb-1">Long-Term Investment Outlook</h3>
                      <p className="text-text-muted text-sm max-w-sm">
                        Deep analysis of business quality, moat, growth runway, valuation, and financial health — framed for a 3–5 year horizon.
                      </p>
                      <p className="text-text-muted text-xs mt-2 max-w-sm">
                        Use this as a structured long-horizon lens, then confirm key claims against filings, transcripts, and your own research.
                      </p>
                    </div>
                    {ltError && <p className="text-accent-red text-sm text-center max-w-sm">{ltError}</p>}
                    <button onClick={runLTOutlook}
                      disabled={!fundamentals || !quote}
                      className="flex items-center gap-2 bg-accent-cyan/20 hover:bg-accent-cyan/30 border border-accent-cyan/30 text-accent-cyan px-6 py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-50">
                      <RefreshCw size={14} />
                      Generate Long-Term Outlook
                    </button>
                  </div>
                )}

                {ltOutlook && ltCacheFetchedAt && (
                  <div className="flex items-center justify-between px-1">
                    <span className="text-text-muted text-xs">Analysis from {timeAgo(ltCacheFetchedAt)}</span>
                    <button onClick={runLTOutlook} disabled={ltLoading}
                      className="flex items-center gap-1.5 text-text-muted hover:text-accent-cyan text-xs transition-colors disabled:opacity-50">
                      <RefreshCw size={11} /> Refresh Analysis
                    </button>
                  </div>
                )}

                {ltLoading && (
                  <div className="card">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-2 h-2 rounded-full bg-accent-cyan animate-pulse" />
                      <span className="text-text-muted text-sm">Building long-term outlook for {activeSymbol}…</span>
                    </div>
                    <div className="space-y-2">{[...Array(5)].map((_, i) => <Sk key={i} w="w-full" h="h-4" />)}</div>
                  </div>
                )}

                {ltOutlook && (() => {
                  const vs = LT_VERDICT_STYLE[ltOutlook.verdict] ?? LT_VERDICT_STYLE.HOLD
                  const oi = OUTLOOK_ICON[ltOutlook.growthProfile?.outlook] ?? { icon: '→', color: 'text-text-muted' }
                  return (
                    <div className="space-y-4">

                      {/* ── Verdict banner ── */}
                      <div className={`card border ${vs.border} ${vs.bg}`}>
                        <div className="flex items-start justify-between flex-wrap gap-4">
                          <div>
                            <div className="flex items-center gap-3 flex-wrap mb-2">
                              <span className={`text-2xl font-bold ${vs.text}`}>{ltOutlook.verdictLabel}</span>
                              <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border ${vs.border} ${vs.text}`}>
                                {ltOutlook.verdict.replace('_', ' ')}
                              </span>
                              <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                                ltOutlook.conviction === 'HIGH' ? 'badge-green' :
                                ltOutlook.conviction === 'MEDIUM' ? 'badge-yellow' : 'badge-red'
                              }`}>
                                {ltOutlook.conviction} Conviction
                              </span>
                            </div>
                            <p className="text-text-primary font-medium">{ltOutlook.oneLiner}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-text-muted text-xs mb-1">Horizon</div>
                            <div className="text-text-primary font-semibold text-sm">{ltOutlook.horizon}</div>
                          </div>
                        </div>
                        <button onClick={runLTOutlook}
                          className="flex items-center gap-1.5 text-text-muted hover:text-text-primary text-xs mt-3 transition-colors">
                          <RefreshCw size={11} /> Regenerate
                        </button>
                      </div>

                      {/* ── Score cards ── */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <ScoreRing
                          label="Business Quality"
                          score={ltOutlook.businessQuality?.score ?? 0}
                          sub={`Moat: ${ltOutlook.businessQuality?.moat ?? '—'}`}
                          subColor={ltOutlook.businessQuality?.moat === 'WIDE' ? 'text-accent-green' :
                            ltOutlook.businessQuality?.moat === 'NARROW' ? 'text-accent-yellow' : 'text-accent-red'}
                        />
                        <ScoreRing
                          label="Growth Profile"
                          score={ltOutlook.growthProfile?.score ?? 0}
                          sub={`${oi.icon} ${ltOutlook.growthProfile?.outlook ?? '—'}`}
                          subColor={oi.color}
                        />
                        <ScoreRing
                          label="Valuation"
                          score={ltOutlook.valuation?.score ?? 0}
                          sub={ltOutlook.valuation?.assessment?.replace(/_/g, ' ') ?? '—'}
                          subColor={VALUATION_COLOR[ltOutlook.valuation?.assessment] ?? 'text-text-muted'}
                        />
                        <ScoreRing
                          label="Financial Health"
                          score={ltOutlook.financialHealth?.score ?? 0}
                          sub={ltOutlook.financialHealth?.strength ?? '—'}
                          subColor={STRENGTH_COLOR[ltOutlook.financialHealth?.strength] ?? 'text-text-muted'}
                        />
                      </div>

                      {/* ── Business Quality ── */}
                      {ltOutlook.businessQuality && (
                        <div className="card">
                          <h3 className="font-semibold text-text-primary mb-4 flex items-center gap-2">
                            <span className="w-6 h-6 rounded bg-accent-blue/10 flex items-center justify-center text-accent-blue text-xs">🏛</span>
                            Business Quality
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                            <div>
                              <div className="text-text-muted text-xs mb-1.5 uppercase tracking-wider">Economic Moat</div>
                              <span className={`${MOAT_COLOR[ltOutlook.businessQuality.moat] ?? 'badge-blue'} text-sm`}>
                                {ltOutlook.businessQuality.moat} MOAT
                              </span>
                              {ltOutlook.businessQuality.moatSources?.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                  {ltOutlook.businessQuality.moatSources.map((s, i) => (
                                    <span key={i} className="text-xs px-2 py-0.5 rounded bg-bg-hover text-text-secondary border border-bg-border">{s}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="text-text-muted text-xs mb-1.5 uppercase tracking-wider">Management Quality</div>
                              <span className={`font-semibold text-sm ${QUALITY_COLOR[ltOutlook.businessQuality.managementQuality] ?? ''}`}>
                                {ltOutlook.businessQuality.managementQuality}
                              </span>
                            </div>
                            <div>
                              <div className="text-text-muted text-xs mb-1.5 uppercase tracking-wider">Capital Allocation</div>
                              <span className={`font-semibold text-sm ${QUALITY_COLOR[ltOutlook.businessQuality.capitalAllocation] ?? ''}`}>
                                {ltOutlook.businessQuality.capitalAllocation}
                              </span>
                            </div>
                          </div>
                          <p className="text-text-secondary text-sm leading-relaxed">{ltOutlook.businessQuality.summary}</p>
                        </div>
                      )}

                      {/* ── Growth Profile ── */}
                      {ltOutlook.growthProfile && (
                        <div className="card">
                          <h3 className="font-semibold text-text-primary mb-4 flex items-center gap-2">
                            <span className="w-6 h-6 rounded bg-accent-green/10 flex items-center justify-center text-accent-green text-xs">📈</span>
                            Growth Profile
                            <span className={`ml-2 text-lg font-bold ${oi.color}`}>{oi.icon}</span>
                            <span className={`text-xs font-medium ${oi.color}`}>{ltOutlook.growthProfile.outlook}</span>
                          </h3>
                          {ltOutlook.growthProfile.tam && (
                            <div className="mb-3 text-sm text-text-secondary bg-bg-hover rounded-lg px-3 py-2 border-l-2 border-accent-blue">
                              <span className="text-text-muted text-xs">Market Opportunity: </span>{ltOutlook.growthProfile.tam}
                            </div>
                          )}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                            {ltOutlook.growthProfile.drivers?.length > 0 && (
                              <div>
                                <div className="text-text-muted text-xs uppercase tracking-wider mb-2">Growth Drivers</div>
                                <ul className="space-y-1.5">
                                  {ltOutlook.growthProfile.drivers.map((d, i) => (
                                    <li key={i} className="flex items-start gap-2 text-sm text-text-secondary">
                                      <span className="text-accent-green mt-0.5 shrink-0">✓</span>{d}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {ltOutlook.growthProfile.headwinds?.length > 0 && (
                              <div>
                                <div className="text-text-muted text-xs uppercase tracking-wider mb-2">Headwinds</div>
                                <ul className="space-y-1.5">
                                  {ltOutlook.growthProfile.headwinds.map((h, i) => (
                                    <li key={i} className="flex items-start gap-2 text-sm text-text-secondary">
                                      <span className="text-accent-red mt-0.5 shrink-0">✗</span>{h}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                          <p className="text-text-secondary text-sm leading-relaxed">{ltOutlook.growthProfile.summary}</p>
                        </div>
                      )}

                      {/* ── Valuation + Financial Health ── */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {ltOutlook.valuation && (
                          <div className="card">
                            <h3 className="font-semibold text-text-primary mb-4 flex items-center gap-2">
                              <span className="w-6 h-6 rounded bg-accent-yellow/10 flex items-center justify-center text-xs">💰</span>
                              Valuation
                            </h3>
                            <div className="space-y-3 mb-4">
                              <div className="flex items-center justify-between">
                                <span className="text-text-muted text-sm">Assessment</span>
                                <span className={`font-semibold text-sm ${VALUATION_COLOR[ltOutlook.valuation.assessment] ?? ''}`}>
                                  {ltOutlook.valuation.assessment.replace(/_/g, ' ')}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-text-muted text-sm">Margin of Safety</span>
                                <span className={`text-xs px-2 py-0.5 rounded font-medium ${SAFETY_COLOR[ltOutlook.valuation.marginOfSafety] ?? 'badge-blue'}`}>
                                  {ltOutlook.valuation.marginOfSafety}
                                </span>
                              </div>
                            </div>
                            <p className="text-text-secondary text-sm leading-relaxed">{ltOutlook.valuation.summary}</p>
                          </div>
                        )}

                        {ltOutlook.financialHealth && (
                          <div className="card">
                            <h3 className="font-semibold text-text-primary mb-4 flex items-center gap-2">
                              <span className="w-6 h-6 rounded bg-accent-purple/10 flex items-center justify-center text-xs">🏦</span>
                              Financial Health
                            </h3>
                            <div className="space-y-3 mb-4">
                              <div className="flex items-center justify-between">
                                <span className="text-text-muted text-sm">Balance Sheet</span>
                                <span className={`font-semibold text-sm ${STRENGTH_COLOR[ltOutlook.financialHealth.strength] ?? ''}`}>
                                  {ltOutlook.financialHealth.strength}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-text-muted text-sm">Cash Flow Quality</span>
                                <span className={`font-semibold text-sm ${QUALITY_COLOR[ltOutlook.financialHealth.cashFlowQuality] ?? ''}`}>
                                  {ltOutlook.financialHealth.cashFlowQuality}
                                </span>
                              </div>
                            </div>
                            <p className="text-text-secondary text-sm leading-relaxed">{ltOutlook.financialHealth.summary}</p>
                          </div>
                        )}
                      </div>

                      {/* ── Risk Matrix ── */}
                      {ltOutlook.risks?.length > 0 && (
                        <div className="card">
                          <h3 className="font-semibold text-text-primary mb-4">Risk Matrix</h3>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[560px]">
                              <thead>
                                <tr className="border-b border-bg-border">
                                  {['Risk Factor', 'Severity', 'Likelihood', 'Mitigation'].map(h => (
                                    <th key={h} className={`py-2 px-3 text-xs font-medium text-text-muted uppercase tracking-wider ${h === 'Risk Factor' ? 'text-left' : 'text-center'}`}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {ltOutlook.risks.map((r, i) => (
                                  <tr key={i} className="border-b border-bg-border/50 hover:bg-bg-hover/30 transition-colors">
                                    <td className="py-3 px-3 text-text-secondary text-sm">{r.factor}</td>
                                    <td className="py-3 px-3 text-center">
                                      <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                                        r.severity === 'HIGH' ? 'badge-red' : r.severity === 'MEDIUM' ? 'badge-yellow' : 'badge-blue'
                                      }`}>{r.severity}</span>
                                    </td>
                                    <td className="py-3 px-3 text-center">
                                      <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                                        r.likelihood === 'HIGH' ? 'badge-red' : r.likelihood === 'MEDIUM' ? 'badge-yellow' : 'badge-blue'
                                      }`}>{r.likelihood}</span>
                                    </td>
                                    <td className="py-3 px-3 text-text-muted text-xs">{r.mitigation}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* ── Watch Metrics ── */}
                      {ltOutlook.watchMetrics?.length > 0 && (
                        <div className="card">
                          <h3 className="font-semibold text-text-primary mb-3">Metrics to Watch</h3>
                          <div className="flex flex-wrap gap-2">
                            {ltOutlook.watchMetrics.map((m, i) => (
                              <span key={i} className="flex items-center gap-1.5 bg-bg-hover border border-bg-border rounded-lg px-3 py-1.5 text-sm text-text-secondary">
                                <span className="w-1.5 h-1.5 rounded-full bg-accent-cyan shrink-0" />{m}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* ── Bottom Line ── */}
                      {ltOutlook.bottomLine && (
                        <div className={`card border ${vs.border} ${vs.bg}`}>
                          <div className="flex items-start gap-3">
                            <span className={`text-xl mt-0.5 shrink-0`}>◈</span>
                            <div>
                              <div className="text-text-muted text-xs uppercase tracking-wider mb-1.5">Bottom Line</div>
                              <p className={`text-sm font-medium leading-relaxed ${vs.text}`}>{ltOutlook.bottomLine}</p>
                            </div>
                          </div>
                        </div>
                      )}

                    </div>
                  )
                })()}
              </div>
            )}

            {/* ── My Decision ── */}
            {tab === 'decision' && (
              <div className="card fade-in">
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-accent-blue/10 flex items-center justify-center">
                      <BookMarked size={15} className="text-accent-blue" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-text-primary">Investment Decision</h2>
                      <p className="text-text-muted text-xs">{activeSymbol}</p>
                    </div>
                  </div>
                  <button onClick={handleSaveDecision} disabled={savingDecision}
                    className="flex items-center gap-2 bg-accent-blue hover:bg-accent-blue/80 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                    <Save size={13} />
                    {savingDecision ? 'Saving…' : savedDecision ? 'Saved!' : 'Save'}
                  </button>
                </div>
                {decisionError && (
                  <div className="mb-4 rounded-xl border border-accent-yellow/20 bg-accent-yellow/10 px-3 py-2.5 text-accent-yellow text-sm">
                    {decisionError}
                  </div>
                )}
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Action</label>
                      <input
                        value={decision.action}
                        onChange={e => setDecision(d => ({ ...d, action: e.target.value }))}
                        placeholder="e.g. Buy more, Hold, Trim, Sell"
                        className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Next Review Date</label>
                      <input
                        type="date"
                        value={decision.next_review_date}
                        onChange={e => setDecision(d => ({ ...d, next_review_date: e.target.value }))}
                        className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-blue/50 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Buy Below</label>
                      <input
                        value={decision.buy_below}
                        onChange={e => setDecision(d => ({ ...d, buy_below: e.target.value }))}
                        placeholder="e.g. ₹2,450 or 18x P/E"
                        className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Trim Above</label>
                      <input
                        value={decision.trim_above}
                        onChange={e => setDecision(d => ({ ...d, trim_above: e.target.value }))}
                        placeholder="e.g. ₹3,100 or valuation becomes stretched"
                        className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Investment Thesis</label>
                    <textarea
                      value={decision.thesis}
                      onChange={e => setDecision(d => ({ ...d, thesis: e.target.value }))}
                      placeholder="Why do you hold or want to trade this position?"
                      rows={4}
                      className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors resize-none"
                    />
                  </div>

                  <div>
                    <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Thesis Breaks If</label>
                    <textarea
                      value={decision.thesis_break}
                      onChange={e => setDecision(d => ({ ...d, thesis_break: e.target.value }))}
                      placeholder="What would prove the original thesis wrong?"
                      rows={3}
                      className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors resize-none"
                    />
                  </div>

                  <div>
                    <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Exit / Entry Triggers</label>
                    <textarea
                      value={decision.triggers}
                      onChange={e => setDecision(d => ({ ...d, triggers: e.target.value }))}
                      placeholder="What would cause you to add, trim, or exit?"
                      rows={3}
                      className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors resize-none"
                    />
                  </div>

                  <div>
                    <label className="text-text-muted text-xs uppercase tracking-wider mb-1.5 block">Notes</label>
                    <textarea
                      value={decision.notes}
                      onChange={e => setDecision(d => ({ ...d, notes: e.target.value }))}
                      placeholder="Any additional notes, news, or observations..."
                      rows={3}
                      className="w-full bg-bg-hover border border-bg-border rounded-lg px-3 py-2.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-blue/50 transition-colors resize-none"
                    />
                  </div>
                </div>
                {decisionUpdatedAt && (
                  <p className="text-text-muted text-xs mt-4">Last updated: {new Date(decisionUpdatedAt).toLocaleString()}</p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

import axios from 'axios'
import type {
  AuthStatus, Decision, Funds, Holding, Position, SearchResult,
  FundamentalData, HistoricalPrice, RecommendationTrend, StockQuote, TimeRange,
  WatchlistItem, AICacheEntry, ChatMessage, QuarterlyIncomeStatement,
} from './types'

const api = axios.create({ baseURL: '/api', timeout: 30000 })

export const getStatus = () => api.get<AuthStatus>('/status').then(r => r.data)
export const getHoldings = () => api.get<Holding[]>('/holdings').then(r => r.data)
export const getPositions = () => api.get<Position[]>('/positions').then(r => r.data)
export const getFunds = () => api.get<Funds>('/funds').then(r => r.data)
export const searchInstruments = (q: string) => api.get<SearchResult[]>(`/search?q=${encodeURIComponent(q)}`).then(r => r.data)
export const getDecision = (symbol: string) => api.get<Decision>(`/decision/${symbol}`).then(r => r.data)
export const saveDecision = (symbol: string, data: Partial<Decision>) => api.post(`/decision/${symbol}`, data).then(r => r.data)
export const getAllDecisions = () => api.get<Record<string, Decision>>('/decisions').then(r => r.data)
export const saveCredentials = (client_id: string, client_secret: string) => api.post('/save-credentials', { client_id, client_secret }).then(r => r.data)
export const logout = () => api.post('/logout').then(r => r.data)

export function isAuthError(error: unknown) {
  if (!axios.isAxiosError(error)) return false
  const payload = error.response?.data as { error?: string } | undefined
  const message = typeof payload?.error === 'string' ? payload.error : error.message || ''
  return error.response?.status === 401 || /re-?login|log in|unauthorized|not authenticated/i.test(message)
}

export function getApiErrorMessage(error: unknown, fallback = 'Something went wrong.') {
  if (axios.isAxiosError(error)) {
    const payload = error.response?.data as { error?: string } | undefined
    const serverMessage = typeof payload?.error === 'string' ? payload.error : ''

    if (isAuthError(error)) {
      return 'Your Upstox session expired. Please log in again.'
    }
    if (!error.response) {
      return 'Could not reach the API server on port 3001. Check that the backend is running.'
    }
    if (serverMessage) {
      return serverMessage
    }
    return `Request failed with status ${error.response.status}.`
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallback
}

export async function getCandles(instrumentKey: string, interval: string, days: number): Promise<number[][]> {
  const to = new Date().toISOString().split('T')[0]
  const from = new Date(Date.now() - days * 86400000).toISOString().split('T')[0]
  const r = await api.get<number[][]>(`/candles?key=${encodeURIComponent(instrumentKey)}&interval=${interval}&from=${from}&to=${to}`)
  return Array.isArray(r.data) ? r.data : []
}

// ─── Yahoo Finance API ──────────────────────────────────────────────────────────

function n(val: unknown): number {
  if (val == null) return 0
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (typeof val === 'object' && val !== null && 'raw' in val) return Number((val as { raw: unknown }).raw) || 0
  return Number(val) || 0
}

function nOrNull(val: unknown): number | null {
  if (val == null) return null
  if (typeof val === 'number') return isNaN(val) ? null : val
  if (typeof val === 'object' && val !== null && 'raw' in val) {
    const parsed = Number((val as { raw: unknown }).raw)
    return isNaN(parsed) ? null : parsed
  }
  const parsed = Number(val)
  return isNaN(parsed) ? null : parsed
}

function s(val: unknown): string {
  return val == null ? '' : String(val)
}

function pct(val: unknown): number {
  return n(val) * 100
}

const RANGE_MAP: Record<TimeRange, string> = {
  '1M': '1mo', '3M': '3mo', '6M': '6mo', '1Y': '1y', '2Y': '2y', '5Y': '5y',
}

export async function fetchQuoteSummary(symbol: string): Promise<{
  fundamentals: FundamentalData
  recommendations: RecommendationTrend[]
  quote: StockQuote
  quarterlyIncomeStatement: QuarterlyIncomeStatement[]
}> {
  const { data } = await axios.get(`/api/quote-summary/${encodeURIComponent(symbol)}`, { timeout: 20000 })

  const profile = data.summaryProfile ?? {}
  const financial = data.financialData ?? {}
  const stats = data.defaultKeyStatistics ?? {}
  const price = data.price ?? {}
  const summary = data.summaryDetail ?? {}

  const fundamentals: FundamentalData = {
    longBusinessSummary: s(profile.longBusinessSummary),
    sector: s(profile.sector),
    industry: s(profile.industry),
    fullTimeEmployees: n(profile.fullTimeEmployees),
    website: s(profile.website),
    country: s(profile.country),
    city: s(profile.city),
    marketCap: n(price.marketCap),
    enterpriseValue: n(stats.enterpriseValue),
    trailingPE: n(summary.trailingPE),
    forwardPE: n(summary.forwardPE),
    pegRatio: n(stats.pegRatio),
    priceToBook: n(stats.priceToBook),
    priceToSales: n(stats.priceToSalesTrailing12Months),
    beta: n(summary.beta),
    earningsQuarterlyGrowth: n(stats.earningsQuarterlyGrowth),
    trailingEps: n(stats.trailingEps),
    forwardEps: n(stats.forwardEps),
    bookValue: n(stats.bookValue),
    sharesOutstanding: n(stats.sharesOutstanding),
    floatShares: n(stats.floatShares),
    heldPercentInsiders: n(stats.heldPercentInsiders),
    heldPercentInstitutions: n(stats.heldPercentInstitutions),
    shortRatio: n(stats.shortRatio),
    fiftyTwoWeekHigh: n(summary.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: n(summary.fiftyTwoWeekLow),
    fiftyDayAverage: n(summary.fiftyDayAverage),
    twoHundredDayAverage: n(summary.twoHundredDayAverage),
    dividendYield: pct(summary.dividendYield),
    dividendRate: n(summary.dividendRate),
    payoutRatio: n(summary.payoutRatio),
    exDividendDate: summary.exDividendDate ? new Date(summary.exDividendDate).toLocaleDateString() : 'N/A',
    fiftyTwoWeekChange: pct(stats['52WeekChange']),
    totalRevenue: n(financial.totalRevenue),
    revenueGrowth: pct(financial.revenueGrowth),
    grossProfits: n(financial.grossProfits),
    grossMargins: pct(financial.grossMargins),
    ebitdaMargins: pct(financial.ebitdaMargins),
    operatingMargins: pct(financial.operatingMargins),
    profitMargins: pct(financial.profitMargins),
    freeCashflow: n(financial.freeCashflow),
    operatingCashflow: n(financial.operatingCashflow),
    returnOnAssets: pct(financial.returnOnAssets),
    returnOnEquity: pct(financial.returnOnEquity),
    totalDebt: n(financial.totalDebt),
    totalCash: n(financial.totalCash),
    debtToEquity: n(financial.debtToEquity),
    currentRatio: n(financial.currentRatio),
    quickRatio: n(financial.quickRatio),
    revenuePerShare: n(financial.revenuePerShare),
    targetHighPrice: n(financial.targetHighPrice),
    targetLowPrice: n(financial.targetLowPrice),
    targetMeanPrice: n(financial.targetMeanPrice),
    targetMedianPrice: n(financial.targetMedianPrice),
    recommendationMean: n(financial.recommendationMean),
    recommendationKey: s(financial.recommendationKey),
    numberOfAnalystOpinions: n(financial.numberOfAnalystOpinions),
    earningsGrowth: pct(financial.earningsGrowth),
  }

  const recTrend: RecommendationTrend[] = (data.recommendationTrend?.trend ?? []).map((t: Record<string, unknown>) => ({
    period: s(t.period),
    strongBuy: n(t.strongBuy),
    buy: n(t.buy),
    hold: n(t.hold),
    sell: n(t.sell),
    strongSell: n(t.strongSell),
  }))

  const quote: StockQuote = {
    symbol,
    shortName: s(price.shortName),
    longName: s(price.longName),
    regularMarketPrice: n(price.regularMarketPrice),
    regularMarketChange: n(price.regularMarketChange),
    regularMarketChangePercent: pct(price.regularMarketChangePercent),
    regularMarketDayHigh: n(price.regularMarketDayHigh),
    regularMarketDayLow: n(price.regularMarketDayLow),
    regularMarketVolume: n(price.regularMarketVolume),
    regularMarketOpen: n(price.regularMarketOpen),
    regularMarketPreviousClose: n(price.regularMarketPreviousClose),
    fiftyTwoWeekHigh: fundamentals.fiftyTwoWeekHigh,
    fiftyTwoWeekLow: fundamentals.fiftyTwoWeekLow,
    marketCap: fundamentals.marketCap,
    currency: s(price.currency) || 'USD',
  }

  const quarterlyIncomeStatement: QuarterlyIncomeStatement[] = (data.incomeStatementHistoryQuarterly?.incomeStatementHistory ?? [])
    .map((entry: Record<string, unknown>) => {
      const rawDate = entry.endDate
      const parsedDate = rawDate ? new Date(String(rawDate)) : null
      return {
        quarterEnd: parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.toISOString().split('T')[0] : '',
        totalRevenue: nOrNull(entry.totalRevenue),
        costOfRevenue: nOrNull(entry.costOfRevenue),
        grossProfit: nOrNull(entry.grossProfit),
        totalOperatingExpenses: nOrNull(entry.totalOperatingExpenses),
        ebit: nOrNull(entry.ebit),
        incomeTaxExpense: nOrNull(entry.incomeTaxExpense),
        netIncome: nOrNull(entry.netIncome),
      }
    })
    .filter((entry: QuarterlyIncomeStatement) => entry.quarterEnd)
    .sort((a: QuarterlyIncomeStatement, b: QuarterlyIncomeStatement) => (
      new Date(b.quarterEnd).getTime() - new Date(a.quarterEnd).getTime()
    ))

  return { fundamentals, recommendations: recTrend, quote, quarterlyIncomeStatement }
}

export async function fetchHistoricalPrices(symbol: string, range: TimeRange): Promise<HistoricalPrice[]> {
  const r = RANGE_MAP[range]
  const { data } = await axios.get(`/api/chart/${encodeURIComponent(symbol)}?range=${r}`, { timeout: 20000 })
  return Array.isArray(data) ? data : []
}

export async function fetchStockSearch(q: string) {
  const { data } = await axios.get(`/api/search-yahoo?q=${encodeURIComponent(q)}`, { timeout: 10000 })
  return data as Array<{ symbol: string; name: string; exchange: string; type: string; sector: string }>
}

export function formatMarketCap(value: number): string {
  if (!value) return 'N/A'
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`
  return `$${value.toFixed(0)}`
}

export function formatNumber(value: number, decimals = 2): string {
  if (value == null || isNaN(value)) return 'N/A'
  if (value >= 1e12) return `${(value / 1e12).toFixed(decimals)}T`
  if (value >= 1e9) return `${(value / 1e9).toFixed(decimals)}B`
  if (value >= 1e6) return `${(value / 1e6).toFixed(decimals)}M`
  if (value >= 1e3) return `${(value / 1e3).toFixed(decimals)}K`
  return value.toFixed(decimals)
}

// ─── AI Summary SSE streaming ──────────────────────────────────────────────────

export interface AISummary {
  verdict: 'BUY_MORE' | 'INITIATE' | 'HOLD' | 'TRIM' | 'SELL'
  verdictLabel: string
  futureScore: number
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW'
  headline: string
  executiveSummary: string
  bullCase: { title: string; detail: string }[]
  bearCase: { title: string; detail: string }[]
  actionPlan: string
  keyMetrics: { metric: string; value: string; interpretation: string; signal: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' }[]
  catalysts: { event: string; impact: 'HIGH' | 'MEDIUM' | 'LOW'; timeframe: string }[]
  riskFactors: { risk: string; severity: 'HIGH' | 'MEDIUM' | 'LOW'; mitigation: string }[]
  valuationTake: string
  timeHorizon: 'SHORT_TERM' | 'MEDIUM_TERM' | 'LONG_TERM'
  priceTargets: { bear: number; base: number; bull: number; note: string }
  bottomLine: string
}

export async function fetchAISummary(
  symbol: string,
  fundamentals: FundamentalData,
  quote: StockQuote,
  holding?: { quantity: number; avgCostBasis: number; currentValue: number; totalGainLossPct: number; percentOfAccount: number },
  onChunk?: (text: string) => void
): Promise<{ summary: AISummary; fetchedAt: string }> {
  const response = await fetch('/api/ai-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, fundamentals, quote, holding }),
  })

  if (!response.ok) {
    const err = await response.json()
    throw new Error(err.error || `HTTP ${response.status}`)
  }

  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  let fetchedAt = new Date().toISOString()

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const payload = line.slice(6)
      const msg = JSON.parse(payload)
      if (msg.error) throw new Error(msg.error)
      if (msg.done) { if (msg.fetchedAt) fetchedAt = msg.fetchedAt; break }
      if (msg.chunk) {
        full += msg.chunk
        onChunk?.(full)
      }
    }
  }

  const jsonMatch = full.match(/\{[\s\S]*\}/)
  if (!jsonMatch) throw new Error('Invalid response from AI')
  return { summary: JSON.parse(jsonMatch[0]), fetchedAt }
}

// ─── Company Profile ──────────────────────────────────────────────────────────

export const fetchCompanyProfile = (symbol: string) =>
  axios.get<import('./types').CompanyProfile>(`/api/company-profile/${encodeURIComponent(symbol)}`).then(r => r.data)

// ─── News & Sentiment ─────────────────────────────────────────────────────────

export const fetchNews = (symbol: string) =>
  axios.get<import('./types').NewsItem[]>(`/api/news/${encodeURIComponent(symbol)}`).then(r => r.data)

export async function fetchNewsSentiment(
  symbol: string,
  headlines: string[],
  onChunk?: (text: string) => void
): Promise<{ sentiment: import('./types').NewsSentiment; fetchedAt: string }> {
  const response = await fetch('/api/news-sentiment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, headlines }),
  })

  if (!response.ok) {
    const err = await response.json()
    throw new Error(err.error || `HTTP ${response.status}`)
  }

  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  let fetchedAt = new Date().toISOString()

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const msg = JSON.parse(line.slice(6))
      if (msg.error) throw new Error(msg.error)
      if (msg.done) { if (msg.fetchedAt) fetchedAt = msg.fetchedAt; break }
      if (msg.chunk) {
        full += msg.chunk
        onChunk?.(full)
      }
    }
  }

  const jsonMatch = full.match(/\{[\s\S]*\}/)
  if (!jsonMatch) throw new Error('Invalid response from AI')
  return { sentiment: JSON.parse(jsonMatch[0]) as import('./types').NewsSentiment, fetchedAt }
}

// ─── Long-Term Outlook SSE streaming ──────────────────────────────────────────

export async function fetchLTOutlook(
  symbol: string,
  fundamentals: FundamentalData,
  quote: StockQuote,
  onChunk?: (text: string) => void
): Promise<{ outlook: import('./types').LongTermOutlook; fetchedAt: string }> {
  const response = await fetch('/api/lt-outlook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, fundamentals, quote }),
  })

  if (!response.ok) {
    const err = await response.json()
    throw new Error(err.error || `HTTP ${response.status}`)
  }

  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  let fetchedAt = new Date().toISOString()

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const msg = JSON.parse(line.slice(6))
      if (msg.error) throw new Error(msg.error)
      if (msg.done) { if (msg.fetchedAt) fetchedAt = msg.fetchedAt; break }
      if (msg.chunk) {
        full += msg.chunk
        onChunk?.(full)
      }
    }
  }

  const jsonMatch = full.match(/\{[\s\S]*\}/)
  if (!jsonMatch) throw new Error('Invalid response from AI')
  return { outlook: JSON.parse(jsonMatch[0]), fetchedAt }
}

export const getLTOutlookCache = (symbol: string) =>
  api.get<{ outlook: import('./types').LongTermOutlook | null; fetchedAt: string | null }>(`/lt-outlook-cache/${encodeURIComponent(symbol)}`).then(r => r.data)

// ─── INR Formatting ─────────────────────────────────────────────────────────────

// ─── Watchlist ────────────────────────────────────────────────────────────────

export const getWatchlist = () => api.get<WatchlistItem[]>('/watchlist').then(r => r.data)
export const addToWatchlist = (symbol: string, name: string) => api.post('/watchlist', { symbol, name }).then(r => r.data)
export const removeFromWatchlist = (symbol: string) => api.delete(`/watchlist/${encodeURIComponent(symbol)}`).then(r => r.data)

// ─── AI Cache ─────────────────────────────────────────────────────────────────

export const getAICache = (symbol: string) => api.get<AICacheEntry>(`/ai-cache/${encodeURIComponent(symbol)}`).then(r => r.data)

// ─── News Sentiment Cache ─────────────────────────────────────────────────────

export const getNewsSentimentCache = (symbol: string) =>
  api.get<{ sentiment: import('./types').NewsSentiment | null; fetchedAt: string | null }>(`/news-sentiment-cache/${encodeURIComponent(symbol)}`).then(r => r.data)

// ─── Chat ─────────────────────────────────────────────────────────────────────

export const getChatHistory = (limit = 60) => api.get<ChatMessage[]>(`/chat/history?limit=${encodeURIComponent(limit)}`).then(r => r.data)
export const clearChatHistory = () => api.delete('/chat/history').then(r => r.data)

export function fmtINR(n: number, decimals = 2): string {
  if (!isFinite(n)) return '—'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(decimals)}Cr`
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(decimals)}L`
  return `${sign}₹${abs.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`
}

export function fmtINRFull(n: number): string {
  if (!isFinite(n)) return '—'
  return '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function fmtPct(n: number, showSign = true): string {
  if (!isFinite(n)) return '—'
  return (showSign && n >= 0 ? '+' : '') + n.toFixed(2) + '%'
}

// ─── Upstox types ───────────────────────────────────────────────────────────────

export interface AuthStatus {
  has_credentials: boolean
  logged_in: boolean
  user_name: string | null
  user_id: string | null
  email: string | null
  client_id: string | null
  oauth_callback_url: string | null
}

export interface Holding {
  isin: string
  instrument_token: string
  trading_symbol: string
  company_name: string
  exchange: string
  quantity: number
  average_price: number
  last_price: number
  close_price: number
  pnl: number
  day_change: number
  day_change_percentage: number
  t1_quantity: number
}

export interface Position {
  instrument_token: string
  trading_symbol: string
  exchange: string
  quantity: number
  average_price: number
  last_price: number
  close_price: number
  pnl: number
  unrealised: number
  realised: number
  buy_price: number
  sell_price: number
  day_buy_quantity: number
  day_sell_quantity: number
  product: string
}

export interface Funds {
  equity?: {
    available_margin: number
    used_margin: number
    notional_cash: number
    payin_amount?: number
    span_margin?: number
    adhoc_margin?: number
    utilised_margin?: number
  }
  commodity?: {
    available_margin: number
    used_margin: number
  }
}

export interface SearchResult {
  instrument_key: string
  trading_symbol: string
  name: string
  exchange: string
  instrument_type: string
  isin?: string
}

export interface Decision {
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

export type Tab = 'overview' | 'quarterly' | 'shareholding' | 'outlook' | 'news' | 'longterm' | 'ai' | 'decision'

export interface QuarterlyIncomeStatement {
  quarterEnd: string
  totalRevenue: number | null
  costOfRevenue: number | null
  grossProfit: number | null
  totalOperatingExpenses: number | null
  ebit: number | null
  incomeTaxExpense: number | null
  netIncome: number | null
}

export interface CompanyProfile {
  officers: Array<{ name: string; title: string; age: number | null; totalPay: number | null }>
  auditRisk: number | null
  boardRisk: number | null
  compensationRisk: number | null
  shareHolderRightsRisk: number | null
  overallRisk: number | null
}

export interface NewsItem {
  uuid: string
  title: string
  publisher: string
  link: string
  publishedAt: string
  thumbnail: string | null
  relatedTickers: string[]
}

export interface NewsSentiment {
  overallSentiment: 'BULLISH' | 'NEUTRAL' | 'BEARISH'
  sentimentScore: number
  confidence: 'HIGH' | 'MEDIUM' | 'LOW'
  summary: string
  keyThemes: string[]
  articleSentiments: Array<{
    index: number
    sentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE'
    reason: string
  }>
}

// ─── Long-Term Outlook ────────────────────────────────────────────────────────

export interface LongTermOutlook {
  verdict: 'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'AVOID'
  verdictLabel: string
  conviction: 'HIGH' | 'MEDIUM' | 'LOW'
  horizon: string
  oneLiner: string
  businessQuality: {
    score: number
    moat: 'WIDE' | 'NARROW' | 'NONE'
    moatSources: string[]
    managementQuality: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'POOR'
    capitalAllocation: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'POOR'
    summary: string
  }
  growthProfile: {
    score: number
    outlook: 'ACCELERATING' | 'STEADY' | 'SLOWING' | 'DECLINING'
    tam: string
    drivers: string[]
    headwinds: string[]
    summary: string
  }
  valuation: {
    score: number
    assessment: 'DEEPLY_UNDERVALUED' | 'UNDERVALUED' | 'FAIRLY_VALUED' | 'OVERVALUED' | 'DEEPLY_OVERVALUED'
    marginOfSafety: 'HIGH' | 'MODERATE' | 'LOW' | 'NEGATIVE'
    summary: string
  }
  financialHealth: {
    score: number
    strength: 'FORTRESS' | 'STRONG' | 'ADEQUATE' | 'STRETCHED' | 'DISTRESSED'
    cashFlowQuality: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'POOR'
    summary: string
  }
  risks: Array<{
    factor: string
    severity: 'HIGH' | 'MEDIUM' | 'LOW'
    likelihood: 'HIGH' | 'MEDIUM' | 'LOW'
    mitigation: string
  }>
  watchMetrics: string[]
  bottomLine: string
}

// ─── Yahoo Finance / Research types ───────────────────────────────────────────

export interface StockQuote {
  symbol: string
  shortName: string
  longName: string
  regularMarketPrice: number
  regularMarketChange: number
  regularMarketChangePercent: number
  regularMarketDayHigh: number
  regularMarketDayLow: number
  regularMarketVolume: number
  regularMarketOpen: number
  regularMarketPreviousClose: number
  fiftyTwoWeekHigh: number
  fiftyTwoWeekLow: number
  marketCap: number
  currency: string
}

export interface FundamentalData {
  longBusinessSummary: string
  sector: string
  industry: string
  fullTimeEmployees: number
  website: string
  country: string
  city: string
  marketCap: number
  enterpriseValue: number
  trailingPE: number
  forwardPE: number
  pegRatio: number
  priceToBook: number
  priceToSales: number
  beta: number
  earningsQuarterlyGrowth: number
  trailingEps: number
  forwardEps: number
  bookValue: number
  sharesOutstanding: number
  floatShares: number
  heldPercentInsiders: number
  heldPercentInstitutions: number
  shortRatio: number
  fiftyTwoWeekHigh: number
  fiftyTwoWeekLow: number
  fiftyDayAverage: number
  twoHundredDayAverage: number
  dividendYield: number
  dividendRate: number
  payoutRatio: number
  exDividendDate: string
  fiftyTwoWeekChange: number
  totalRevenue: number
  revenueGrowth: number
  grossProfits: number
  grossMargins: number
  ebitdaMargins: number
  operatingMargins: number
  profitMargins: number
  freeCashflow: number
  operatingCashflow: number
  returnOnAssets: number
  returnOnEquity: number
  totalDebt: number
  totalCash: number
  debtToEquity: number
  currentRatio: number
  quickRatio: number
  revenuePerShare: number
  targetHighPrice: number
  targetLowPrice: number
  targetMeanPrice: number
  targetMedianPrice: number
  recommendationMean: number
  recommendationKey: string
  numberOfAnalystOpinions: number
  earningsGrowth: number
}

export interface RecommendationTrend {
  period: string
  strongBuy: number
  buy: number
  hold: number
  sell: number
  strongSell: number
}

export interface HistoricalPrice {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface ResearchData {
  quote: StockQuote | null
  fundamentals: FundamentalData | null
  recommendations: RecommendationTrend[]
  historicalPrices: HistoricalPrice[]
  loading: boolean
  error: string | null
}

export type TimeRange = '1M' | '3M' | '6M' | '1Y' | '2Y' | '5Y'
export type SortField = 'symbol' | 'currentValue' | 'todaysGainLossPct' | 'totalGainLossPct' | 'percentOfAccount'
export type SortDirection = 'asc' | 'desc'

export interface WatchlistItem {
  symbol: string
  name: string
  added_at: string
}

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

export interface AICacheEntry {
  summary: AISummary | null
  fetchedAt: string | null
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'
import YahooFinance from 'yahoo-finance2'
import OpenAI from 'openai'
import fs from 'fs'
import os from 'os'
import Database from 'better-sqlite3'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 3001
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:5175'
const OAUTH_CALLBACK_URL = process.env.OAUTH_CALLBACK_URL || `http://localhost:${PORT}/api/callback`

app.use(cors())
app.use(express.json())

// ─── SQLite ───────────────────────────────────────────────────────────────────

const DATA_DIR = path.join(__dirname, 'data')
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })

const db = new Database(path.join(DATA_DIR, 'upstox.db'))
db.pragma('journal_mode = WAL')

db.exec(`
  CREATE TABLE IF NOT EXISTS watchlist (
    symbol TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    added_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ai_cache (
    symbol TEXT PRIMARY KEY,
    summary_json TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS news_sentiment_cache (
    symbol TEXT PRIMARY KEY,
    sentiment_json TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS decisions (
    symbol TEXT PRIMARY KEY,
    action TEXT NOT NULL DEFAULT '',
    thesis TEXT NOT NULL DEFAULT '',
    triggers TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS lt_outlook_cache (
    symbol TEXT PRIMARY KEY,
    outlook_json TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`)

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all()
  if (!columns.some(c => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  }
}

ensureColumn('decisions', 'buy_below', `TEXT NOT NULL DEFAULT ''`)
ensureColumn('decisions', 'trim_above', `TEXT NOT NULL DEFAULT ''`)
ensureColumn('decisions', 'thesis_break', `TEXT NOT NULL DEFAULT ''`)
ensureColumn('decisions', 'next_review_date', `TEXT NOT NULL DEFAULT ''`)

// Migrate existing JSON decisions to SQLite
const DECISIONS_FILE_LEGACY = path.join(os.homedir(), '.hermes', 'dashboard', 'upstox_decisions.json')
if (fs.existsSync(DECISIONS_FILE_LEGACY)) {
  try {
    const existing = JSON.parse(fs.readFileSync(DECISIONS_FILE_LEGACY, 'utf8'))
    const ins = db.prepare(`INSERT OR IGNORE INTO decisions (symbol, action, thesis, triggers, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
    for (const [sym, d] of Object.entries(existing)) {
      ins.run(sym, d.action || '', d.thesis || '', d.triggers || '', d.notes || '', d.updated_at || new Date().toISOString())
    }
    fs.renameSync(DECISIONS_FILE_LEGACY, DECISIONS_FILE_LEGACY + '.migrated')
    console.log(`  ✓  Migrated decisions JSON to SQLite`)
  } catch (e) { console.error('[migration]', e.message) }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const CREDS_FILE = path.join(os.homedir(), '.hermes', 'dashboard', 'upstox_creds.json')

function loadCreds() {
  try {
    if (fs.existsSync(CREDS_FILE)) return JSON.parse(fs.readFileSync(CREDS_FILE, 'utf8'))
  } catch {}
  return {}
}

function saveCreds(data) {
  const dir = path.dirname(CREDS_FILE)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  const existing = loadCreds()
  fs.writeFileSync(CREDS_FILE, JSON.stringify({ ...existing, ...data }, null, 2))
}

function redirectToFrontend(res, params = {}) {
  const url = new URL(FRONTEND_ORIGIN)
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== '') {
      url.searchParams.set(key, String(value))
    }
  }
  res.redirect(url.toString())
}

function formatUpstoxAuthError(data) {
  if (Array.isArray(data?.errors) && data.errors.length) {
    const combined = data.errors
      .map(item => item?.message)
      .filter(Boolean)
      .join(' ')
    if (combined) return combined
  }
  return data?.message || 'Upstox login did not complete.'
}

function trimChatHistory(limit = 100) {
  db.prepare(`
    DELETE FROM chat_messages
    WHERE id NOT IN (
      SELECT id FROM chat_messages ORDER BY id DESC LIMIT ?
    )
  `).run(limit)
}

function isAbortError(err) {
  return err?.name === 'AbortError' || /abort/i.test(err?.message || '')
}

function httpError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

function authHeaders() {
  const token = loadCreds().access_token
  if (!token) throw httpError(401, 'Not authenticated — please log in')
  return {
    'Accept': 'application/json',
    'Api-Version': '2.0',
    'Authorization': `Bearer ${token}`,
  }
}

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] })

// ─── Upstox Auth ─────────────────────────────────────────────────────────────

app.post('/api/save-credentials', (req, res) => {
  const { client_id, client_secret } = req.body
  if (!client_id || !client_secret) return res.status(400).json({ error: 'client_id and client_secret required' })
  saveCreds({ client_id, client_secret })
  res.json({ ok: true })
})

app.get('/api/status', (req, res) => {
  const creds = loadCreds()
  res.json({
    has_credentials: !!(creds.client_id && creds.client_secret),
    logged_in: !!creds.access_token,
    user_name: creds.user_name || null,
    user_id: creds.user_id || null,
    email: creds.email || null,
    client_id: creds.client_id || null,
    oauth_callback_url: OAUTH_CALLBACK_URL,
  })
})

async function handleOAuthCallback(req, res) {
  const { code } = req.query
  const creds = loadCreds()
  if (!code || !creds.client_id || !creds.client_secret) {
    return redirectToFrontend(res, {
      auth: 'error',
      message: 'Missing authorization code or API credentials.',
    })
  }
  try {
    const resp = await fetch('https://api.upstox.com/v2/login/authorization/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: creds.client_id,
        client_secret: creds.client_secret,
        redirect_uri: OAUTH_CALLBACK_URL,
        grant_type: 'authorization_code',
      }),
    })
    const data = await resp.json()
    if (!resp.ok) throw new Error(formatUpstoxAuthError(data))
    saveCreds({
      access_token: data.access_token,
      extended_token: data.extended_token,
      user_id: data.user_id,
      user_name: data.user_name,
      email: data.email,
      exchanges: data.exchanges || [],
    })
    redirectToFrontend(res, { auth: 'success' })
  } catch (e) {
    console.error('[callback]', e.message)
    redirectToFrontend(res, { auth: 'error', message: e.message })
  }
}

app.get('/api/callback', handleOAuthCallback)
app.get('/callback', handleOAuthCallback)

app.post('/api/logout', (req, res) => {
  saveCreds({ access_token: null, logged_in: false })
  res.json({ ok: true })
})

// ─── Upstox Portfolio ─────────────────────────────────────────────────────────

async function upstoxGet(endpoint) {
  const resp = await fetch(`https://api.upstox.com/v2${endpoint}`, { headers: authHeaders() })
  if (resp.status === 401) throw httpError(401, 'Unauthorized — please re-login')
  if (!resp.ok) throw httpError(resp.status, `Upstox API error: ${resp.status}`)
  const data = await resp.json()
  return data.data || []
}

app.get('/api/holdings', async (req, res) => {
  try {
    const holdings = await upstoxGet('/portfolio/long-term-holdings')
    res.json(holdings)
  } catch (e) {
    console.error('[holdings]', e.message)
    res.status(e.status || 500).json({ error: e.message })
  }
})

app.get('/api/positions', async (req, res) => {
  try {
    const positions = await upstoxGet('/portfolio/short-term-positions')
    res.json(positions)
  } catch (e) {
    console.error('[positions]', e.message)
    res.status(e.status || 500).json({ error: e.message })
  }
})

app.get('/api/funds', async (req, res) => {
  try {
    const funds = await upstoxGet('/user/get-funds-and-margin')
    res.json(funds || {})
  } catch (e) {
    console.error('[funds]', e.message)
    if (e.status === 401) {
      return res.status(401).json({ error: e.message })
    }
    // Return empty object so the portfolio page still loads even if funds are temporarily unavailable
    res.json({})
  }
})

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.json([])
  try {
    const headers = authHeaders()
    const resp = await fetch(
      `https://api.upstox.com/v2/instruments/search?query=${encodeURIComponent(q)}&exchange=NSE_EQ`,
      { headers }
    )
    if (resp.status === 404) return res.json([])
    const data = await resp.json()
    const results = (data.data || []).slice(0, 8).map(r => ({
      instrument_key: r.instrument_key || r.instrumentKey || '',
      trading_symbol: r.trading_symbol || r.symbol || q,
      name: r.name || r.trading_symbol || q,
      exchange: r.exchange || 'NSE_EQ',
      instrument_type: r.instrument_type || r.instrumentType || 'EQUITY',
    }))
    res.json(results)
  } catch (e) {
    console.error('[search]', e.message)
    res.json([])
  }
})

// ─── Candles (historical) ──────────────────────────────────────────────────────

app.get('/api/candles', async (req, res) => {
  const { key, interval = 'day', from, to } = req.query
  if (!key) return res.status(400).json({ error: 'instrument key required' })
  try {
    const url = `https://api.upstox.com/v2/historical-candle/${key}/${interval}/${to || new Date().toISOString().split('T')[0]}/${from || new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0]}`
    const resp = await fetch(url, { headers: { 'Accept': 'application/json', 'Api-Version': '2.0' } })
    const data = await resp.json()
    res.json(data.data?.candles || [])
  } catch (e) {
    console.error('[candles]', e.message)
    res.status(500).json({ error: e.message })
  }
})

// ─── Decisions ────────────────────────────────────────────────────────────────

app.get('/api/decisions', (req, res) => {
  const rows = db.prepare('SELECT * FROM decisions').all()
  const out = {}
  for (const r of rows) out[r.symbol] = {
    action: r.action,
    thesis: r.thesis,
    triggers: r.triggers,
    notes: r.notes,
    buy_below: r.buy_below || '',
    trim_above: r.trim_above || '',
    thesis_break: r.thesis_break || '',
    next_review_date: r.next_review_date || '',
    updated_at: r.updated_at,
  }
  res.json(out)
})

app.get('/api/decision/:symbol', (req, res) => {
  const row = db.prepare('SELECT * FROM decisions WHERE symbol = ?').get(req.params.symbol)
  res.json(row || {
    action: '',
    thesis: '',
    triggers: '',
    notes: '',
    buy_below: '',
    trim_above: '',
    thesis_break: '',
    next_review_date: '',
    updated_at: '',
  })
})

app.post('/api/decision/:symbol', (req, res) => {
  const {
    action = '',
    thesis = '',
    triggers = '',
    notes = '',
    buy_below = '',
    trim_above = '',
    thesis_break = '',
    next_review_date = '',
  } = req.body
  const updated_at = new Date().toISOString()
  db.prepare(`INSERT INTO decisions (symbol, action, thesis, triggers, notes, buy_below, trim_above, thesis_break, next_review_date, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(symbol) DO UPDATE SET
      action=excluded.action,
      thesis=excluded.thesis,
      triggers=excluded.triggers,
      notes=excluded.notes,
      buy_below=excluded.buy_below,
      trim_above=excluded.trim_above,
      thesis_break=excluded.thesis_break,
      next_review_date=excluded.next_review_date,
      updated_at=excluded.updated_at`)
    .run(req.params.symbol, action, thesis, triggers, notes, buy_below, trim_above, thesis_break, next_review_date, updated_at)
  res.json({ action, thesis, triggers, notes, buy_below, trim_above, thesis_break, next_review_date, updated_at })
})

// ─── Yahoo Finance Proxies ─────────────────────────────────────────────────────

app.get('/api/quote-summary/:symbol', async (req, res) => {
  const { symbol } = req.params
  try {
    const [quoteSummary, recData] = await Promise.all([
      yahooFinance.quoteSummary(symbol, {
        modules: ['summaryProfile', 'financialData', 'defaultKeyStatistics', 'price', 'summaryDetail', 'incomeStatementHistoryQuarterly'],
      }),
      yahooFinance.quoteSummary(symbol, {
        modules: ['recommendationTrend'],
      }).catch(() => ({ recommendationTrend: null })),
    ])
    res.json({ ...quoteSummary, recommendationTrend: recData.recommendationTrend })
  } catch (err) {
    console.error(`[quote-summary] ${symbol}:`, err.message)
    res.status(500).json({ error: err.message })
  }
})

app.get('/api/chart/:symbol', async (req, res) => {
  const { symbol } = req.params
  const range = req.query.range || '1y'
  const intervalMap = { '1mo': '1d', '3mo': '1d', '6mo': '1d', '1y': '1d', '2y': '1wk', '5y': '1wk' }
  const interval = intervalMap[range] || '1d'
  try {
    const result = await yahooFinance.chart(symbol, { period1: rangeToDate(range), interval })
    const prices = (result.quotes || []).filter(q => q.close != null).map(q => ({
      date: new Date(q.date).toISOString().split('T')[0],
      open: q.open ?? 0, high: q.high ?? 0, low: q.low ?? 0, close: q.close ?? 0, volume: q.volume ?? 0,
    }))
    res.json(prices)
  } catch (err) {
    console.error(`[chart] ${symbol}:`, err.message)
    res.status(500).json({ error: err.message })
  }
})

app.get('/api/search-yahoo', async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.json([])
  try {
    const result = await yahooFinance.search(q)
    const equities = (result.quotes || [])
      .filter(r => r.isYahooFinance && ['EQUITY', 'ETF', 'MUTUALFUND'].includes(r.quoteType))
      .slice(0, 8)
      .map(r => ({
        symbol: r.symbol, name: r.longname || r.shortname || r.symbol,
        exchange: r.exchDisp || r.exchange, type: r.quoteType, sector: r.sector || '',
      }))
    res.json(equities)
  } catch (err) {
    res.json([])
  }
})

// ─── AI Summary (streaming SSE via OpenRouter) ─────────────────────────────────

app.post('/api/ai-summary', async (req, res) => {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return res.status(400).json({ error: 'OPENROUTER_API_KEY not set in .env file.' })

  const { symbol, fundamentals, quote, holding } = req.body
  if (!symbol) return res.status(400).json({ error: 'symbol required' })

  const client = new OpenAI({ apiKey, baseURL: 'https://openrouter.ai/api/v1' })

  const dataSnippet = {
    symbol,
    name: quote?.longName || quote?.shortName || symbol,
    price: quote?.regularMarketPrice,
    marketCap: fundamentals?.marketCap,
    sector: fundamentals?.sector,
    industry: fundamentals?.industry,
    trailingPE: fundamentals?.trailingPE,
    forwardPE: fundamentals?.forwardPE,
    pegRatio: fundamentals?.pegRatio,
    priceToBook: fundamentals?.priceToBook,
    priceToSales: fundamentals?.priceToSales,
    beta: fundamentals?.beta,
    revenueGrowth: fundamentals?.revenueGrowth,
    earningsGrowth: fundamentals?.earningsGrowth,
    profitMargins: fundamentals?.profitMargins,
    grossMargins: fundamentals?.grossMargins,
    operatingMargins: fundamentals?.operatingMargins,
    returnOnEquity: fundamentals?.returnOnEquity,
    returnOnAssets: fundamentals?.returnOnAssets,
    debtToEquity: fundamentals?.debtToEquity,
    currentRatio: fundamentals?.currentRatio,
    freeCashflow: fundamentals?.freeCashflow,
    totalRevenue: fundamentals?.totalRevenue,
    totalDebt: fundamentals?.totalDebt,
    totalCash: fundamentals?.totalCash,
    trailingEps: fundamentals?.trailingEps,
    forwardEps: fundamentals?.forwardEps,
    fiftyTwoWeekChange: fundamentals?.fiftyTwoWeekChange,
    dividendYield: fundamentals?.dividendYield,
    recommendationKey: fundamentals?.recommendationKey,
    recommendationMean: fundamentals?.recommendationMean,
    targetMeanPrice: fundamentals?.targetMeanPrice,
    targetHighPrice: fundamentals?.targetHighPrice,
    targetLowPrice: fundamentals?.targetLowPrice,
    numberOfAnalystOpinions: fundamentals?.numberOfAnalystOpinions,
    fiftyTwoWeekHigh: fundamentals?.fiftyTwoWeekHigh,
    fiftyTwoWeekLow: fundamentals?.fiftyTwoWeekLow,
    heldPercentInsiders: fundamentals?.heldPercentInsiders,
    heldPercentInstitutions: fundamentals?.heldPercentInstitutions,
    ...(holding ? { myPosition: { shares: holding.quantity, avgCost: holding.avgCostBasis, currentValue: holding.currentValue, totalReturn: holding.totalGainLossPct, percentOfPortfolio: holding.percentOfAccount } } : {}),
  }

  const prompt = `You are a senior equity research analyst at a top investment firm. A retail investor has asked for a comprehensive analysis of ${symbol}.

Here is the current fundamental and market data:
${JSON.stringify(dataSnippet, null, 2)}

${holding ? `The investor currently HOLDS this stock: ${holding.quantity} shares at avg cost $${holding.avgCostBasis?.toFixed(2) || 'N/A'}, current total return of ${holding.totalGainLossPct?.toFixed(1) || 'N/A'}%, representing ${holding.percentOfAccount?.toFixed(1) || 'N/A'}% of their portfolio.` : 'The investor does NOT currently hold this stock and is considering initiating a position.'}

Provide a thorough, honest, and actionable analysis. Return ONLY valid JSON with this exact structure (no markdown, no preamble, just the JSON object):

{
  "verdict": "BUY_MORE" | "INITIATE" | "HOLD" | "TRIM" | "SELL",
  "verdictLabel": string,
  "futureScore": number (1.0 to 10.0, one decimal),
  "confidenceLevel": "HIGH" | "MEDIUM" | "LOW",
  "headline": string,
  "executiveSummary": string,
  "bullCase": [{ "title": string, "detail": string }],
  "bearCase": [{ "title": string, "detail": string }],
  "actionPlan": string,
  "keyMetrics": [{ "metric": string, "value": string, "interpretation": string, "signal": "POSITIVE" | "NEUTRAL" | "NEGATIVE" }],
  "catalysts": [{ "event": string, "impact": "HIGH" | "MEDIUM" | "LOW", "timeframe": string }],
  "riskFactors": [{ "risk": string, "severity": "HIGH" | "MEDIUM" | "LOW", "mitigation": string }],
  "valuationTake": string,
  "timeHorizon": "SHORT_TERM" | "MEDIUM_TERM" | "LONG_TERM",
  "priceTargets": { "bear": number, "base": number, "bull": number, "note": string },
  "bottomLine": string
}`

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  function send(payload) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
    if (typeof res.flush === 'function') res.flush()
  }

  try {
    const completion = await client.chat.completions.create({
      model: 'openai/gpt-4o-mini',
      max_tokens: 2500,
      stream: true,
      messages: [{ role: 'user', content: prompt }],
    })
    let full = ''
    for await (const chunk of completion) {
      const text = chunk.choices?.[0]?.delta?.content
      if (text) { full += text; send({ chunk: text }) }
    }
    // Save to cache
    const fetchedAt = new Date().toISOString()
    try {
      db.prepare(`INSERT INTO ai_cache (symbol, summary_json, fetched_at) VALUES (?, ?, ?)
        ON CONFLICT(symbol) DO UPDATE SET summary_json=excluded.summary_json, fetched_at=excluded.fetched_at`)
        .run(symbol, full, fetchedAt)
    } catch (e) { console.error('[ai-cache save]', e.message) }
    send({ done: true, fetchedAt })
    res.end()
  } catch (err) {
    console.error('[ai-summary]', err.message)
    send({ error: err.message })
    res.end()
  }
})

// ─── Company Research (from Upstox stored data) ────────────────────────────────

const RESEARCH_FILE = path.join(os.homedir(), '.hermes', 'dashboard', 'upstox_research.json')
const AI_RESEARCH_FILE = path.join(os.homedir(), '.hermes', 'dashboard', 'upstox_ai_research.json')

app.get('/api/company-research/:symbol', (req, res) => {
  try {
    const data = fs.existsSync(RESEARCH_FILE) ? JSON.parse(fs.readFileSync(RESEARCH_FILE, 'utf8')) : {}
    res.json(data[req.params.symbol] || null)
  } catch { res.json(null) }
})

app.get('/api/ai-research/:symbol', (req, res) => {
  try {
    const data = fs.existsSync(AI_RESEARCH_FILE) ? JSON.parse(fs.readFileSync(AI_RESEARCH_FILE, 'utf8')) : {}
    res.json(data[req.params.symbol] || null)
  } catch { res.json(null) }
})

// ─── Company Profile (executives + governance) ────────────────────────────────

app.get('/api/company-profile/:symbol', async (req, res) => {
  const { symbol } = req.params
  try {
    const data = await yahooFinance.quoteSummary(symbol, { modules: ['assetProfile'] })
    const p = data.assetProfile || {}
    res.json({
      officers: (p.companyOfficers || []).slice(0, 10).map(o => ({
        name: o.name || '',
        title: o.title || '',
        age: o.age || null,
        totalPay: o.totalPay || null,
      })),
      auditRisk: p.auditRisk ?? null,
      boardRisk: p.boardRisk ?? null,
      compensationRisk: p.compensationRisk ?? null,
      shareHolderRightsRisk: p.shareHolderRightsRisk ?? null,
      overallRisk: p.overallRisk ?? null,
    })
  } catch (err) {
    console.error('[company-profile]', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── News ─────────────────────────────────────────────────────────────────────

app.get('/api/news/:symbol', async (req, res) => {
  const { symbol } = req.params
  try {
    const result = await yahooFinance.search(symbol, { newsCount: 20, quotesCount: 0 })
    const news = (result.news || []).map(n => ({
      uuid: n.uuid,
      title: n.title,
      publisher: n.publisher,
      link: n.link,
      publishedAt: n.providerPublishTime,
      thumbnail: n.thumbnail?.resolutions?.find(r => r.tag === '140x140')?.url
        || n.thumbnail?.resolutions?.[0]?.url
        || null,
      relatedTickers: n.relatedTickers || [],
    }))
    res.json(news)
  } catch (err) {
    console.error('[news]', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── News Sentiment (streaming) ───────────────────────────────────────────────

app.post('/api/news-sentiment', async (req, res) => {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return res.status(400).json({ error: 'OPENROUTER_API_KEY not set in .env file.' })

  const { symbol, headlines } = req.body
  if (!headlines?.length) return res.status(400).json({ error: 'headlines required' })

  const client = new OpenAI({ apiKey, baseURL: 'https://openrouter.ai/api/v1' })

  const prompt = `You are a financial news analyst. Analyze the market sentiment from these recent news headlines for ${symbol}.

Headlines (most recent first, numbered):
${headlines.map((h, i) => `${i + 1}. ${h}`).join('\n')}

Assess what these collectively signal for the stock — near-term sentiment, key themes, and any material events.

Return ONLY valid JSON (no markdown, no preamble):

{
  "overallSentiment": "BULLISH" | "NEUTRAL" | "BEARISH",
  "sentimentScore": number (-100 to 100, negative = bearish, 0 = neutral, positive = bullish),
  "confidence": "HIGH" | "MEDIUM" | "LOW",
  "summary": string (2-3 sentences on what the news flow signals for the stock),
  "keyThemes": string[] (3-6 recurring themes or events driving sentiment),
  "articleSentiments": [
    { "index": number (1-based, matching headline number), "sentiment": "POSITIVE" | "NEUTRAL" | "NEGATIVE", "reason": string (one brief sentence) }
  ]
}`

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  function send(payload) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
    if (typeof res.flush === 'function') res.flush()
  }

  try {
    const completion = await client.chat.completions.create({
      model: 'openai/gpt-4o-mini',
      max_tokens: 1500,
      stream: true,
      messages: [{ role: 'user', content: prompt }],
    })
    let full = ''
    for await (const chunk of completion) {
      const text = chunk.choices?.[0]?.delta?.content
      if (text) { full += text; send({ chunk: text }) }
    }
    // Save to cache
    const fetchedAt = new Date().toISOString()
    try {
      db.prepare(`INSERT INTO news_sentiment_cache (symbol, sentiment_json, fetched_at) VALUES (?, ?, ?)
        ON CONFLICT(symbol) DO UPDATE SET sentiment_json=excluded.sentiment_json, fetched_at=excluded.fetched_at`)
        .run(symbol, full, fetchedAt)
    } catch (e) { console.error('[sentiment-cache save]', e.message) }
    send({ done: true, fetchedAt })
    res.end()
  } catch (err) {
    console.error('[news-sentiment]', err.message)
    send({ error: err.message })
    res.end()
  }
})

// ─── Long-Term Outlook (streaming) ────────────────────────────────────────────

app.post('/api/lt-outlook', async (req, res) => {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return res.status(400).json({ error: 'OPENROUTER_API_KEY not set in .env file.' })

  const { symbol, fundamentals, quote } = req.body
  if (!symbol) return res.status(400).json({ error: 'symbol required' })

  const client = new OpenAI({ apiKey, baseURL: 'https://openrouter.ai/api/v1' })

  const data = {
    symbol,
    name: quote?.longName || quote?.shortName || symbol,
    price: quote?.regularMarketPrice,
    marketCap: fundamentals?.marketCap,
    sector: fundamentals?.sector,
    industry: fundamentals?.industry,
    longBusinessSummary: fundamentals?.longBusinessSummary,
    trailingPE: fundamentals?.trailingPE,
    forwardPE: fundamentals?.forwardPE,
    pegRatio: fundamentals?.pegRatio,
    priceToBook: fundamentals?.priceToBook,
    priceToSales: fundamentals?.priceToSales,
    beta: fundamentals?.beta,
    revenueGrowth: fundamentals?.revenueGrowth,
    earningsGrowth: fundamentals?.earningsGrowth,
    earningsQuarterlyGrowth: fundamentals?.earningsQuarterlyGrowth,
    profitMargins: fundamentals?.profitMargins,
    grossMargins: fundamentals?.grossMargins,
    operatingMargins: fundamentals?.operatingMargins,
    ebitdaMargins: fundamentals?.ebitdaMargins,
    returnOnEquity: fundamentals?.returnOnEquity,
    returnOnAssets: fundamentals?.returnOnAssets,
    debtToEquity: fundamentals?.debtToEquity,
    currentRatio: fundamentals?.currentRatio,
    quickRatio: fundamentals?.quickRatio,
    freeCashflow: fundamentals?.freeCashflow,
    operatingCashflow: fundamentals?.operatingCashflow,
    totalRevenue: fundamentals?.totalRevenue,
    totalDebt: fundamentals?.totalDebt,
    totalCash: fundamentals?.totalCash,
    trailingEps: fundamentals?.trailingEps,
    forwardEps: fundamentals?.forwardEps,
    bookValue: fundamentals?.bookValue,
    dividendYield: fundamentals?.dividendYield,
    payoutRatio: fundamentals?.payoutRatio,
    fiftyTwoWeekChange: fundamentals?.fiftyTwoWeekChange,
    fiftyDayAverage: fundamentals?.fiftyDayAverage,
    twoHundredDayAverage: fundamentals?.twoHundredDayAverage,
    heldPercentInsiders: fundamentals?.heldPercentInsiders,
    heldPercentInstitutions: fundamentals?.heldPercentInstitutions,
    sharesOutstanding: fundamentals?.sharesOutstanding,
    recommendationKey: fundamentals?.recommendationKey,
    numberOfAnalystOpinions: fundamentals?.numberOfAnalystOpinions,
    targetMeanPrice: fundamentals?.targetMeanPrice,
    targetHighPrice: fundamentals?.targetHighPrice,
    targetLowPrice: fundamentals?.targetLowPrice,
  }

  const prompt = `You are a seasoned long-term value investor (think Buffett/Munger/Lynch philosophy). Provide a deep long-term investment outlook for ${symbol} — focus on the 3–5 year horizon.

Company data:
${JSON.stringify(data, null, 2)}

Evaluate the business from a long-term compounding perspective: moat durability, management quality, growth runway, valuation vs intrinsic value, balance sheet resilience, and capital allocation discipline.

Return ONLY valid JSON (no markdown, no explanation, just the JSON object):

{
  "verdict": "STRONG_BUY" | "BUY" | "HOLD" | "SELL" | "AVOID",
  "verdictLabel": string,
  "conviction": "HIGH" | "MEDIUM" | "LOW",
  "horizon": string,
  "oneLiner": string,
  "businessQuality": {
    "score": number (1.0–10.0),
    "moat": "WIDE" | "NARROW" | "NONE",
    "moatSources": string[],
    "managementQuality": "EXCELLENT" | "GOOD" | "AVERAGE" | "POOR",
    "capitalAllocation": "EXCELLENT" | "GOOD" | "AVERAGE" | "POOR",
    "summary": string
  },
  "growthProfile": {
    "score": number (1.0–10.0),
    "outlook": "ACCELERATING" | "STEADY" | "SLOWING" | "DECLINING",
    "tam": string,
    "drivers": string[],
    "headwinds": string[],
    "summary": string
  },
  "valuation": {
    "score": number (1.0–10.0, higher = better value / more undervalued),
    "assessment": "DEEPLY_UNDERVALUED" | "UNDERVALUED" | "FAIRLY_VALUED" | "OVERVALUED" | "DEEPLY_OVERVALUED",
    "marginOfSafety": "HIGH" | "MODERATE" | "LOW" | "NEGATIVE",
    "summary": string
  },
  "financialHealth": {
    "score": number (1.0–10.0),
    "strength": "FORTRESS" | "STRONG" | "ADEQUATE" | "STRETCHED" | "DISTRESSED",
    "cashFlowQuality": "EXCELLENT" | "GOOD" | "AVERAGE" | "POOR",
    "summary": string
  },
  "risks": [
    { "factor": string, "severity": "HIGH" | "MEDIUM" | "LOW", "likelihood": "HIGH" | "MEDIUM" | "LOW", "mitigation": string }
  ],
  "watchMetrics": string[],
  "bottomLine": string
}`

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  function send(payload) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
    if (typeof res.flush === 'function') res.flush()
  }

  try {
    const completion = await client.chat.completions.create({
      model: 'openai/gpt-4o-mini',
      max_tokens: 3000,
      stream: true,
      messages: [{ role: 'user', content: prompt }],
    })
    let full = ''
    for await (const chunk of completion) {
      const text = chunk.choices?.[0]?.delta?.content
      if (text) { full += text; send({ chunk: text }) }
    }
    const fetchedAt = new Date().toISOString()
    try {
      db.prepare(`INSERT INTO lt_outlook_cache (symbol, outlook_json, fetched_at) VALUES (?, ?, ?)
        ON CONFLICT(symbol) DO UPDATE SET outlook_json=excluded.outlook_json, fetched_at=excluded.fetched_at`)
        .run(symbol, full, fetchedAt)
    } catch (e) { console.error('[lt-cache save]', e.message) }
    send({ done: true, fetchedAt })
    res.end()
  } catch (err) {
    console.error('[lt-outlook]', err.message)
    send({ error: err.message })
    res.end()
  }
})

// ─── Watchlist ────────────────────────────────────────────────────────────────

app.get('/api/watchlist', (req, res) => {
  const rows = db.prepare('SELECT * FROM watchlist ORDER BY added_at DESC').all()
  res.json(rows)
})

app.post('/api/watchlist', (req, res) => {
  const { symbol, name } = req.body
  if (!symbol) return res.status(400).json({ error: 'symbol required' })
  db.prepare(`INSERT INTO watchlist (symbol, name, added_at) VALUES (?, ?, ?)
    ON CONFLICT(symbol) DO NOTHING`)
    .run(symbol, name || symbol, new Date().toISOString())
  res.json({ ok: true })
})

app.delete('/api/watchlist/:symbol', (req, res) => {
  db.prepare('DELETE FROM watchlist WHERE symbol = ?').run(req.params.symbol)
  res.json({ ok: true })
})

// ─── AI Cache ─────────────────────────────────────────────────────────────────

app.get('/api/ai-cache/:symbol', (req, res) => {
  const row = db.prepare('SELECT * FROM ai_cache WHERE symbol = ?').get(req.params.symbol)
  if (!row) return res.json({ summary: null, fetchedAt: null })
  try {
    const jsonMatch = row.summary_json.match(/\{[\s\S]*\}/)
    const summary = jsonMatch ? JSON.parse(jsonMatch[0]) : null
    res.json({ summary, fetchedAt: row.fetched_at })
  } catch {
    res.json({ summary: null, fetchedAt: null })
  }
})

// ─── LT Outlook Cache ─────────────────────────────────────────────────────────

app.get('/api/lt-outlook-cache/:symbol', (req, res) => {
  const row = db.prepare('SELECT * FROM lt_outlook_cache WHERE symbol = ?').get(req.params.symbol)
  if (!row) return res.json({ outlook: null, fetchedAt: null })
  try {
    const jsonMatch = row.outlook_json.match(/\{[\s\S]*\}/)
    const outlook = jsonMatch ? JSON.parse(jsonMatch[0]) : null
    res.json({ outlook, fetchedAt: row.fetched_at })
  } catch {
    res.json({ outlook: null, fetchedAt: null })
  }
})

// ─── News Sentiment Cache ─────────────────────────────────────────────────────

app.get('/api/news-sentiment-cache/:symbol', (req, res) => {
  const row = db.prepare('SELECT * FROM news_sentiment_cache WHERE symbol = ?').get(req.params.symbol)
  if (!row) return res.json({ sentiment: null, fetchedAt: null })
  try {
    const jsonMatch = row.sentiment_json.match(/\{[\s\S]*\}/)
    const sentiment = jsonMatch ? JSON.parse(jsonMatch[0]) : null
    res.json({ sentiment, fetchedAt: row.fetched_at })
  } catch {
    res.json({ sentiment: null, fetchedAt: null })
  }
})

// ─── Chat ──────────────────────────────────────────────────────────────────────

app.get('/api/chat/history', (req, res) => {
  const limit = Math.max(1, Math.min(Number(req.query.limit) || 60, 100))
  const rows = db.prepare('SELECT * FROM chat_messages ORDER BY id DESC LIMIT ?').all(limit).reverse()
  res.json(rows)
})

app.delete('/api/chat/history', (req, res) => {
  db.prepare('DELETE FROM chat_messages').run()
  res.json({ ok: true })
})

app.post('/api/chat', async (req, res) => {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return res.status(400).json({ error: 'OPENROUTER_API_KEY not set' })

  const { message, portfolio, currentSymbol } = req.body
  if (!message?.trim()) return res.status(400).json({ error: 'message required' })

  const client = new OpenAI({ apiKey, baseURL: 'https://openrouter.ai/api/v1' })
  const abortController = new AbortController()
  let streamCancelled = false

  function cancelStream() {
    if (!streamCancelled && !res.writableEnded) {
      streamCancelled = true
      abortController.abort()
    }
  }

  req.on('aborted', cancelStream)
  res.on('close', cancelStream)

  // Build portfolio context
  let portfolioContext = ''
  if (portfolio) {
    const holdings = portfolio.holdings || []
    const topHoldings = [...holdings]
      .sort((a, b) => (b.current_value || b.currentValue || 0) - (a.current_value || a.currentValue || 0))
      .slice(0, 8)
    portfolioContext = `\nUser's Upstox portfolio: ${holdings.length} holdings`
    if (topHoldings.length) {
      portfolioContext += `\nTop holdings: ${topHoldings.map(h => `${h.trading_symbol || h.symbol} (P&L: ₹${(h.pnl || 0).toFixed(0)})`).join(', ')}`
    }
  }
  if (currentSymbol) {
    portfolioContext += `\nCurrently viewing: ${currentSymbol}`
  }

  // Load last 20 messages for conversation history
  const history = db.prepare('SELECT role, content FROM chat_messages ORDER BY id DESC LIMIT 20').all().reverse()

  const systemPrompt = `You are FinanceGPT — an expert financial analyst specializing in Indian equity markets (NSE/BSE), global markets, portfolio strategy, and fundamental analysis. You have deep knowledge of Upstox, Indian stocks, sector analysis, valuation frameworks, and investment strategy.

Be concise, insightful, and actionable. Use data when available. Format responses with bullet points and bold headers for clarity.
If you are relying on general market knowledge instead of live verified data, say so clearly.
If the user asks for something time-sensitive that is not present in the provided context, say that it should be verified with the broker, exchange, or company filings.${portfolioContext}`

  // Save user message
  const userMsgId = db.prepare('INSERT INTO chat_messages (role, content, created_at) VALUES (?, ?, ?)').run('user', message.trim(), new Date().toISOString()).lastInsertRowid
  trimChatHistory()

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  function send(payload) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
    if (typeof res.flush === 'function') res.flush()
  }

  try {
    const completion = await client.chat.completions.create({
      model: 'openai/gpt-4o-mini',
      max_tokens: 1000,
      stream: true,
      signal: abortController.signal,
      messages: [
        { role: 'system', content: systemPrompt },
        ...history.map(m => ({ role: m.role, content: m.content })),
        { role: 'user', content: message.trim() },
      ],
    })
    let full = ''
    for await (const chunk of completion) {
      if (streamCancelled) break
      const text = chunk.choices?.[0]?.delta?.content
      if (text) { full += text; send({ chunk: text }) }
    }
    if (streamCancelled || !full.trim()) {
      res.end()
      return
    }
    // Save assistant message
    const assistantId = db.prepare('INSERT INTO chat_messages (role, content, created_at) VALUES (?, ?, ?)').run('assistant', full, new Date().toISOString()).lastInsertRowid
    trimChatHistory()
    send({ done: true, id: Number(assistantId), userMsgId: Number(userMsgId) })
    res.end()
  } catch (err) {
    if (isAbortError(err) || streamCancelled) {
      res.end()
      return
    }
    console.error('[chat]', err.message)
    send({ error: err.message })
    res.end()
  }
})

// ─── Utility ───────────────────────────────────────────────────────────────────

function rangeToDate(range) {
  const now = new Date()
  const map = { '1mo': 30, '3mo': 90, '6mo': 180, '1y': 365, '2y': 730, '5y': 1825 }
  const days = map[range] || 365
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}

app.listen(PORT, () => {
  console.log(`  Upstox API server → http://localhost:${PORT}`)
  if (!process.env.OPENROUTER_API_KEY) {
    console.log(`  ⚠  OPENROUTER_API_KEY not set — AI analysis disabled`)
  } else {
    console.log(`  ✓  OpenRouter AI analysis ready`)
  }
})

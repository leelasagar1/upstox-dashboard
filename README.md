# Upstox Portfolio Dashboard

A full-stack personal investment dashboard for Upstox portfolios — built with React, TypeScript, Express, and SQLite. Connects live to your Upstox account via OAuth and gives you deep fundamental research, AI-powered analysis, news sentiment, watchlist, and an AI chat assistant for every holding.

![Tech Stack](https://img.shields.io/badge/React-18-blue) ![TypeScript](https://img.shields.io/badge/TypeScript-5-blue) ![Express](https://img.shields.io/badge/Express-5-green) ![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-orange)

---

## Features

### Portfolio
- Live holdings and positions fetched directly from the Upstox API
- Summary stats: total invested, current value, total P&L, day P&L
- Allocation donut chart and P&L bar chart (top performers)
- Sortable holdings table with search
- Available funds / margin breakdown

### Research Page
Seven tabs for every stock — search by Yahoo Finance symbol, or click any holding directly from the portfolio strip.

| Tab | What's inside |
|-----|---------------|
| **Overview** | Business summary, market data, scorecard (pass/warn/fail across 10 metrics), strengths & concerns, key executives + governance risk scores |
| **Financials** | Income statement, cash flow, balance sheet, returns & efficiency, EPS |
| **Shareholding** | Institutional / insider / public ownership breakdown, float, short ratio |
| **Analyst Outlook** | Price targets, consensus rating, recommendation trend chart |
| **News** | Yahoo Finance articles with AI sentiment analysis (cached per symbol) |
| **Long-Term Outlook** | Deep Buffett/Munger-style analysis — moat, growth runway, valuation, financial health, risks. Results cached in SQLite; refresh on demand |
| **AI Analysis** | GPT-4o-mini streaming analysis — verdict, future score, bull/bear case, key metrics, catalysts, risk factors, price targets. Cached in SQLite; refresh on demand |
| **Decision** | Save your personal verdict, thesis, triggers, and notes per stock |

### My Portfolio Strip
- Quick-access row of your holdings on the Research page
- Each pill shows the stock symbol and total return % (colour-coded)
- Click any pill to instantly load that stock for research

### Watchlist
- Star any stock from the Research page to watch it
- Dedicated Watchlist page with live prices and daily change
- Add stocks directly from the Watchlist search bar

### AI Chat Assistant
- Floating "Ask AI" button accessible from every page
- Expert persona for Indian markets — NSE/BSE stocks, valuation, portfolio strategy
- Automatically aware of your holdings and the stock you're currently viewing
- Streaming responses with markdown rendering
- Conversation history persisted in SQLite

### Decisions
- Dedicated Decisions page showing all saved verdicts across your portfolio
- Fields: action, investment thesis, entry/exit triggers, notes

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Recharts |
| Backend | Node.js, Express 5 |
| Database | SQLite via `better-sqlite3` |
| AI | OpenRouter API → `openai/gpt-4o-mini` |
| Market Data | Yahoo Finance (`yahoo-finance2`) |
| Broker API | Upstox v2 API (OAuth 2.0) |
| Icons | Lucide React |

---

## Getting Started

### Prerequisites
- Node.js 18+
- An [Upstox developer account](https://developer.upstox.com/) with an app created
- An [OpenRouter](https://openrouter.ai) API key (free tier available)

### Installation

```bash
git clone https://github.com/leelasagar1/upstox-dashboard.git
cd upstox-dashboard
npm install                  # server dependencies
cd frontend && npm install   # frontend dependencies
cd ..
```

### Environment Setup

Create a `.env` file in the project root:

```env
OPENROUTER_API_KEY=sk-or-v1-your-key-here
```

### Upstox App Configuration

In your [Upstox developer app](https://developer.upstox.com/):
- Set the **Redirect URL** to: `http://localhost:7655/callback`

### Run

```bash
cd frontend
npm run dev
```

This starts both the API server (port **3001**) and the Vite dev server (port **5175**) concurrently.

Open **http://localhost:5175** in your browser.

### First Login

1. Enter your Upstox **Client ID** and **Client Secret** and click **Save Credentials**
2. Click **Login with Upstox** — you'll be redirected to Upstox to authorise
3. After authorising, you'll be redirected back automatically

---

## Project Structure

```
├── server.js              # Express API server
├── data/
│   └── upstox.db          # SQLite database (auto-created, gitignored)
├── frontend/
│   ├── src/
│   │   ├── App.tsx            # Root component + auth flow
│   │   ├── api.ts             # API client helpers
│   │   ├── types.ts           # Shared TypeScript interfaces
│   │   ├── components/
│   │   │   ├── ChatAssistant.tsx   # Floating AI chat panel
│   │   │   ├── Header.tsx
│   │   │   ├── AllocationChart.tsx
│   │   │   ├── HoldingsTable.tsx
│   │   │   └── PortfolioSummary.tsx
│   │   └── pages/
│   │       ├── Login.tsx      # OAuth login flow
│   │       ├── Portfolio.tsx  # Live holdings & positions
│   │       ├── Research.tsx   # Stock research (7 tabs)
│   │       ├── Watchlist.tsx  # Watchlist page
│   │       └── Decisions.tsx  # Saved investment decisions
│   └── ...config files
├── upstox_dashboard.py    # Legacy Python dashboard
└── .env.example           # Environment variable template
```

---

## Database Schema

| Table | Purpose |
|-------|---------|
| `decisions` | User investment decisions per symbol |
| `ai_cache` | Cached AI analysis per symbol |
| `lt_outlook_cache` | Cached long-term outlook per symbol |
| `news_sentiment_cache` | Cached news sentiment per symbol |
| `watchlist` | Watchlisted symbols |
| `chat_messages` | AI chat conversation history |

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/status` | Auth status |
| GET | `/api/holdings` | Live Upstox holdings |
| GET | `/api/positions` | Live Upstox positions |
| GET | `/api/funds` | Available margin |
| GET | `/api/quote-summary/:symbol` | Yahoo Finance fundamentals |
| GET | `/api/chart/:symbol` | Historical price data |
| POST | `/api/ai-summary` | AI analysis (streaming SSE) |
| POST | `/api/lt-outlook` | Long-term outlook (streaming SSE) |
| POST | `/api/news-sentiment` | News sentiment (streaming SSE) |
| GET | `/api/ai-cache/:symbol` | Cached AI analysis |
| GET | `/api/lt-outlook-cache/:symbol` | Cached long-term outlook |
| GET | `/api/news-sentiment-cache/:symbol` | Cached news sentiment |
| GET/POST/DELETE | `/api/watchlist` | Watchlist management |
| GET/POST | `/api/decision/:symbol` | Investment decisions |
| GET/POST/DELETE | `/api/chat` | AI chat |

---

## Disclaimer

This dashboard is for **personal research and informational purposes only**. Nothing here constitutes financial advice. Always do your own due diligence before making investment decisions.

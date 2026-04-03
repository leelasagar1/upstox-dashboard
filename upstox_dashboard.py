#!/usr/bin/env python3
"""Upstox Dashboard — Portfolio viewer + Stock Research. Runs on port 7655."""

import json
import os
import re
import requests
from bs4 import BeautifulSoup
from pathlib import Path
from datetime import datetime, timedelta
from flask import Flask, jsonify, render_template_string, request, redirect

CREDS_FILE = Path.home() / ".hermes" / "dashboard" / "upstox_creds.json"
API_BASE = "https://api.upstox.com/v2"
REDIRECT_URI = "http://localhost:7655/callback"
RESEARCH_FILE = Path.home() / ".hermes" / "dashboard" / "upstox_research.json"
AI_RESEARCH_FILE = Path.home() / ".hermes" / "dashboard" / "upstox_ai_research.json"

app = Flask(__name__)
FRONTEND_URL = "http://localhost:5175"

@app.after_request
def add_cors(response):
    origin = request.headers.get("Origin", "")
    if "localhost" in origin:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    return response

@app.route("/api/<path:path>", methods=["OPTIONS"])
def options_handler(path):
    return "", 204

# ── Credentials ─────────────────────────────────────────────────────────────

def load_creds():
    if CREDS_FILE.exists():
        return json.loads(CREDS_FILE.read_text())
    return {}

def save_creds(data):
    existing = load_creds()
    existing.update(data)
    CREDS_FILE.parent.mkdir(parents=True, exist_ok=True)
    CREDS_FILE.write_text(json.dumps(existing, indent=2))

def get_token():
    return load_creds().get("access_token")

def auth_headers():
    return {"Accept": "application/json", "Api-Version": "2.0",
            "Authorization": f"Bearer {get_token()}"}

# ── OAuth ────────────────────────────────────────────────────────────────────

@app.route("/callback")
def oauth_callback():
    code = request.args.get("code")
    if not code:
        return "No code received", 400
    creds = load_creds()
    client_id = creds.get("client_id")
    client_secret = creds.get("client_secret")
    if not (client_id and client_secret):
        return "Missing client credentials. Configure API Key/Secret first.", 400
    try:
        resp = requests.post(
            f"{API_BASE}/login/authorization/token",
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": REDIRECT_URI,
                "grant_type": "authorization_code",
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        resp.raise_for_status()
        result = resp.json()
        save_creds({
            "access_token": result.get("access_token"),
            "extended_token": result.get("extended_token"),
            "user_id": result.get("user_id"),
            "user_name": result.get("user_name"),
            "email": result.get("email"),
            "exchanges": result.get("exchanges", []),
        })
        return redirect(FRONTEND_URL + "/?auth=success")
    except Exception as e:
        return f"Auth failed: {e}", 400

@app.route("/api/save-credentials", methods=["POST"])
def save_credentials():
    data = request.json
    save_creds({"client_id": data.get("client_id"), "client_secret": data.get("client_secret")})
    return jsonify({"ok": True})

@app.route("/api/logout", methods=["POST"])
def logout():
    save_creds({"access_token": None})
    return jsonify({"ok": True})

# ── Portfolio ─────────────────────────────────────────────────────────────────

@app.route("/api/positions")
def api_positions():
    try:
        r = requests.get(f"{API_BASE}/portfolio/short-term-positions", headers=auth_headers(), timeout=10)
        r.raise_for_status()
        return jsonify(r.json().get("data", []))
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route("/api/holdings")
def api_holdings():
    try:
        r = requests.get(f"{API_BASE}/portfolio/long-term-holdings", headers=auth_headers(), timeout=10)
        r.raise_for_status()
        return jsonify(r.json().get("data", []))
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route("/api/funds")
def api_funds():
    try:
        r = requests.get(f"{API_BASE}/user/get-funds-and-margin", headers=auth_headers(), timeout=10)
        r.raise_for_status()
        return jsonify(r.json().get("data", {}))
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route("/api/profile")
def api_profile():
    try:
        r = requests.get(f"{API_BASE}/user/profile", headers=auth_headers(), timeout=10)
        r.raise_for_status()
        return jsonify(r.json().get("data", {}))
    except Exception as e:
        return jsonify({"error": str(e)}), 400

# ── Market Data ───────────────────────────────────────────────────────────────

@app.route("/api/quote")
def api_quote():
    symbols = request.args.get("symbol", "") or request.args.get("symbols", "")
    print(f"[DEBUG] Quote request: symbol={symbols}")  # Debug log
    try:
        url = f"{API_BASE}/market-quote/quotes"
        params = {"symbol": symbols}
        print(f"[DEBUG] Calling Upstox: {url} with params={params}")  # Debug log
        r = requests.get(url, params=params, headers=auth_headers(), timeout=10)
        print(f"[DEBUG] Upstox response: status={r.status_code}, url={r.url}")  # Debug log
        r.raise_for_status()
        return jsonify(r.json().get("data", {}))
    except Exception as e:
        print(f"[DEBUG] Quote error: {e}")  # Debug log
        return jsonify({"error": str(e)}), 400

@app.route("/api/candles")
def api_candles():
    key = request.args.get("key", "")
    interval = request.args.get("interval", "day")
    to_date = request.args.get("to", datetime.now().strftime("%Y-%m-%d"))
    from_date = request.args.get("from", (datetime.now() - timedelta(days=365)).strftime("%Y-%m-%d"))
    try:
        url = f"{API_BASE}/historical-candle/{key}/{interval}/{to_date}/{from_date}"
        r = requests.get(url, headers={"Accept": "application/json", "Api-Version": "2.0"}, timeout=10)
        r.raise_for_status()
        candles = r.json().get("data", {}).get("candles", [])
        return jsonify(candles)
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route("/api/search")
def api_search():
    query = request.args.get("q", "")
    try:
        r = requests.get("https://api.upstox.com/v2/instruments/search",
                         params={"query": query}, headers=auth_headers(), timeout=10)
        if r.status_code == 404:
            return jsonify([])
        r.raise_for_status()
        return jsonify(r.json().get("data", [])[:20])
    except Exception as e:
        return jsonify({"error": str(e)}), 400

# ── Status ────────────────────────────────────────────────────────────────────

@app.route("/api/status")
def api_status():
    creds = load_creds()
    return jsonify({
        "has_credentials": bool(creds.get("client_id") and creds.get("client_secret")),
        "logged_in": bool(creds.get("access_token")),
        "user_name": creds.get("user_name"),
        "user_id": creds.get("user_id"),
        "email": creds.get("email"),
        "client_id": creds.get("client_id"),
    })


# ── Research Storage ────────────────────────────────────────────────────────

def load_research():
    if RESEARCH_FILE.exists():
        return json.loads(RESEARCH_FILE.read_text())
    return {}

def save_research(data):
    RESEARCH_FILE.write_text(json.dumps(data, indent=2))

@app.route("/api/research/<symbol>")
def get_research(symbol):
    res = load_research().get(symbol, {})
    return jsonify(res)

@app.route("/api/research/<symbol>", methods=["POST"])
def post_research(symbol):
    data = request.json
    all_res = load_research()
    all_res[symbol] = data
    save_research(all_res)
    return jsonify({"ok": True})

@app.route("/api/decision/<symbol>")
def get_decision(symbol):
    """Get decision tracking data for a stock."""
    research = load_research()
    stock_data = research.get(symbol.upper(), {})
    return jsonify(stock_data.get("decision", {}))

@app.route("/api/decision/<symbol>", methods=["POST"])
def save_decision(symbol):
    """Save decision tracking data for a stock."""
    data = request.json
    research = load_research()
    sym = symbol.upper()
    # If it's an instrument_key (contains |), we need to find the trading symbol
    if "|" in sym:
        # First, try to get from research data (cached)
        research = load_research()
        for cached_sym, data in research.items():
            if data.get("instrument_key") == sym:
                sym = cached_sym
                break
        else:
            # If not cached, search Upstox API
            try:
                # Use the ISIN part to search
                isin = sym.split("|")[1] if "|" in sym else sym
                search_url = f"https://api.upstox.com/v2/instruments/search"
                r = requests.get(search_url, params={"query": isin[:10]}, 
                               headers=auth_headers(), timeout=5)
                if r.status_code == 200:
                    for item in r.json().get("data", []):
                        if item.get("instrument_key") == sym:
                            sym = item.get("trading_symbol", sym)
                            break
            except:
                pass
    # Remove exchange prefix if present (e.g., NSE_EQ: -> nothing)
    if ":" in sym:
        sym = sym.split(":")[-1]
    # If still has pipe, try to extract from Screener.in URL pattern
    if "|" in sym:
        # This shouldn't happen, but fallback to removing everything before |
        sym = sym.split("|")[1] if "|" in sym else sym
    if sym not in research:
        research[sym] = {}
    research[sym]["decision"] = {
        "action": data.get("action", ""),
        "thesis": data.get("thesis", ""),
        "triggers": data.get("triggers", ""),
        "notes": data.get("notes", ""),
        "updated_at": datetime.now().isoformat()
    }
    save_research(research)
    return jsonify({"ok": True})

@app.route("/api/decisions")
def get_all_decisions():
    """Get all stocks with decision tracking data."""
    research = load_research()
    decisions = {}
    for sym, data in research.items():
        if "decision" in data and data["decision"].get("action"):
            decisions[sym] = data["decision"]
    return jsonify(decisions)

@app.route("/api/fundamentals/<symbol>")
def api_fundamentals(symbol):
    try:
        r = requests.get(f"https://www.screener.in/company/{symbol.upper()}/",
                         timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        soup = BeautifulSoup(r.text, 'html.parser')
        stats = {}
        # Screener top ratios
        for li in soup.select('#top-ratios li'):
            name_el = li.select_one('.name')
            val_el = li.select_one('.value')
            if name_el and val_el:
                stats[name_el.get_text(strip=True)] = val_el.get_text(strip=True)
        return jsonify({"stats": stats, "source": "Screener.in"})
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route("/api/company-research/<symbol>")
def api_company_research(symbol):
    sym = symbol.upper()
    # If it's an instrument_key (contains |), we need to find the trading symbol
    if "|" in sym:
        # First, try to get from research data (cached)
        research = load_research()
        for cached_sym, data in research.items():
            if data.get("instrument_key") == sym:
                sym = cached_sym
                break
        else:
            # If not cached, search Upstox API
            try:
                # Use the ISIN part to search
                isin = sym.split("|")[1] if "|" in sym else sym
                search_url = f"https://api.upstox.com/v2/instruments/search"
                r = requests.get(search_url, params={"query": isin[:10]}, 
                               headers=auth_headers(), timeout=5)
                if r.status_code == 200:
                    for item in r.json().get("data", []):
                        if item.get("instrument_key") == sym:
                            sym = item.get("trading_symbol", sym)
                            break
            except:
                pass
    # Remove exchange prefix if present (e.g., NSE_EQ: -> nothing)
    if ":" in sym:
        sym = sym.split(":")[-1]
    # If still has pipe, try to extract from Screener.in URL pattern
    if "|" in sym:
        # This shouldn't happen, but fallback to removing everything before |
        sym = sym.split("|")[1] if "|" in sym else sym
    result = {"symbol": sym}
    try:
        r = requests.get(f"https://www.screener.in/company/{sym}/",
                         timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        html = r.text

        # Company name
        h1 = BeautifulSoup(html, 'html.parser').select_one('h1')
        result["company_name"] = h1.get_text(strip=True) if h1 else sym

        # About
        about_match = re.search(r'class="sub show-more-box about"[^>]*>(.*?)</div>', html, re.DOTALL)
        if about_match:
            result["about"] = re.sub(r'<[^>]+>', '', about_match.group(1)).strip()[:600]
        else:
            result["about"] = ""

        # Top ratios
        ratios = {}
        soup = BeautifulSoup(html, 'html.parser')
        for li in soup.select('#top-ratios li'):
            name_el = li.select_one('.name')
            val_el = li.select_one('.value')
            if name_el and val_el:
                ratios[name_el.get_text(strip=True)] = val_el.get_text(strip=True)
        result["ratios"] = ratios

        # Pros and Cons
        pros, cons = [], []
        analysis_match = re.search(r'id="analysis"(.*?)(?=id="(?:peers|quarters|chart|$))', html, re.DOTALL)
        if analysis_match:
            ahtml = analysis_match.group(1)
            # Find lists after Pros and Cons headers
            lists = re.findall(r'<ul[^>]*>(.*?)</ul>', ahtml, re.DOTALL)
            if len(lists) >= 2:
                pros = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[0], re.DOTALL)]
                pros = [p for p in pros if p and len(p) > 5]
                cons = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[1], re.DOTALL)]
                cons = [c for c in cons if c and len(c) > 5]
        result["pros"] = pros
        result["cons"] = cons

        # Quarterly results - parse from raw text between sections
        quarterly = {"headers": [], "rows": []}
        q_match = re.search(r'id="quarters"(.*?)(?=<div class="card |<section|id="analysis")', html, re.DOTALL)
        if not q_match:
            q_match = re.search(r'id="quarters"(.*?)id="(?:analysis|peers|chart)"', html, re.DOTALL)
        if q_match:
            text = re.sub(r'<[^>]+>', '\n', q_match.group(1))
            text = text.replace('&nbsp;', ' ').replace('\xa0', ' ')
            lines = [l.strip() for l in text.split('\n') if l.strip()]
            # Find quarters (e.g., Mar 2023)
            q_headers = []
            data_start = 0
            for i, line in enumerate(lines):
                if re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line):
                    q_headers.append(line)
                elif q_headers and not re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line) and line not in ['Quarterly Results', 'Standalone Figures in Rs. Crores', '/', 'View Consolidated', 'Close Segments', 'Product Segments']:
                    data_start = i
                    break
            # Parse metrics
            metrics = ['Sales', 'Sales ', 'Expenses', 'Expenses ', 'Operating Profit', 'OPM %', 'Other Income', 'Other Income ', 'Interest', 'Depreciation', 'Profit before tax', 'Tax %', 'Net Profit', 'EPS in Rs', 'EPS in Rs ']
            current_metric = None
            metric_values = {}
            for line in lines[data_start:]:
                clean = line.rstrip(' +')
                if clean in metrics or clean.rstrip() in metrics:
                    if current_metric and current_metric not in metric_values:
                        metric_values[current_metric] = []
                    current_metric = clean.rstrip(' +')
                    if current_metric.endswith(' '):
                        current_metric = current_metric[:-1]
                elif current_metric and (re.match(r'^[-]?[\d,]+(?:\.\d+)?%?$', line) or line == '-'):
                    metric_values.setdefault(current_metric, []).append(line)
            quarterly["headers"] = q_headers[:12]
            for metric, vals in metric_values.items():
                quarterly["rows"].append([metric] + vals[:12])
        result["quarterly"] = quarterly

        # Shareholding
        shareholding = {"headers": [], "rows": []}
        sh_idx = html.find('Shareholding Pattern')
        if sh_idx > -1:
            chunk = html[sh_idx:sh_idx+8000]
            text = re.sub(r'<[^>]+>', '\n', chunk)
            text = text.replace('&nbsp;', ' ').replace('\xa0', ' ')
            lines = [l.strip() for l in text.split('\n') if l.strip()]
            sh_headers = []
            data_start = 0
            for i, line in enumerate(lines):
                if re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line):
                    sh_headers.append(line)
                elif sh_headers and not re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line) and line not in ['Shareholding Pattern', 'Numbers in percentages', 'Quarterly', 'Yearly', 'Trades']:
                    if 'Recently' not in line:
                        data_start = i
                        break
            current_holder = None
            holder_values = {}
            holder_labels = ['Promoters', 'FIIs', 'DIIs', 'Government', 'Public', 'Others', 'No. of Shareholders']
            for line in lines[data_start:]:
                clean = line.rstrip(' +')
                if clean in holder_labels:
                    current_holder = clean
                elif current_holder and re.match(r'^[\d,.]+%?$', line):
                    holder_values.setdefault(current_holder, []).append(line)
            shareholding["headers"] = sh_headers[:12]
            for holder, vals in holder_values.items():
                shareholding["rows"].append([holder] + vals[:12])
        result["shareholding"] = shareholding

        # Growth tables
        growth = {}
        for table_match in re.finditer(r'<table[^>]*>(.*?)</table>', html, re.DOTALL):
            ttext = re.sub(r'<[^>]+>', ' ', table_match.group(1)).strip()
            if 'Compounded Sales Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Sales Growth'] = {f"{n[0]} Years": n[1] for n in nums}
            elif 'Compounded Profit Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Profit Growth'] = {f"{n[0]} Years": n[1] for n in nums}
            elif 'Stock Price CAGR' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Stock Price CAGR'] = {f"{n[0]} Years": n[1] for n in nums}
            elif 'Return on Equity' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['ROE'] = {f"{n[0]} Years": n[1] for n in nums}
        result["growth"] = growth

        # Peers - get from the peers table section
        peers = []
        peers_idx = html.find('id="peers"')
        if peers_idx > -1:
            chunk = html[peers_idx:peers_idx+15000]
            table_match = re.search(r'<table[^>]*>(.*?)</table>', chunk, re.DOTALL)
            if table_match:
                rows = re.findall(r'<tr[^>]*>(.*?)</tr>', table_match.group(1), re.DOTALL)
                for row in rows[:8]:
                    cells = [re.sub(r'<[^>]+>', '', c).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.DOTALL)]
                    if cells and len(cells) >= 3:
                        peers.append(cells[:8])
        result["peers"] = peers

        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e), "symbol": sym}), 400


@app.route("/api/outlook/<symbol>")
def api_outlook(symbol):
    """Expert portfolio manager long-term outlook based on all scraped fundamentals."""
    sym = symbol.upper()
    try:
        r = requests.get(f"https://www.screener.in/company/{sym}/",
                         timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        r.raise_for_status()
        html = r.text
        soup = BeautifulSoup(html, 'html.parser')
        result = {"symbol": sym}

        # ── Parse all data ──
        # Top ratios
        ratios = {}
        for li in soup.select('#top-ratios li'):
            name_el = li.select_one('.name')
            val_el = li.select_one('.value')
            if name_el and val_el:
                ratios[name_el.get_text(strip=True)] = val_el.get_text(strip=True)

        # Company name and about
        h1 = soup.select_one('h1')
        result["company_name"] = h1.get_text(strip=True) if h1 else sym
        about_match = re.search(r'class="sub show-more-box about"[^>]*>(.*?)</div>', html, re.DOTALL)
        result["about"] = re.sub(r'<[^>]+>', '', about_match.group(1)).strip()[:500] if about_match else ""

        # Growth tables
        growth = {}
        for table_match in re.finditer(r'<table[^>]*>(.*?)</table>', html, re.DOTALL):
            ttext = re.sub(r'<[^>]+>', ' ', table_match.group(1)).strip()
            if 'Compounded Sales Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Sales Growth'] = {f"{n[0]}Y": n[1] for n in nums}
            elif 'Compounded Profit Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Profit Growth'] = {f"{n[0]}Y": n[1] for n in nums}
            elif 'Stock Price CAGR' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Stock Price CAGR'] = {f"{n[0]}Y": n[1] for n in nums}
            elif 'Return on Equity' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['ROE'] = {f"{n[0]}Y": n[1] for n in nums}

        # Pros and Cons
        pros, cons = [], []
        analysis_match = re.search(r'id="analysis"(.*?)(?=id="(?:peers|quarters|chart|$))', html, re.DOTALL)
        if analysis_match:
            ahtml = analysis_match.group(1)
            lists = re.findall(r'<ul[^>]*>(.*?)</ul>', ahtml, re.DOTALL)
            if len(lists) >= 2:
                pros = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[0], re.DOTALL)]
                pros = [p for p in pros if p and len(p) > 5]
                cons = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[1], re.DOTALL)]
                cons = [c for c in cons if c and len(c) > 5]

        # Quarterly data
        quarterly = {"headers": [], "rows": []}
        q_match = re.search(r'id="quarters"(.*?)(?=<div class="card |<section|id="analysis")', html, re.DOTALL)
        if not q_match:
            q_match = re.search(r'id="quarters"(.*?)id="(?:analysis|peers|chart)"', html, re.DOTALL)
        if q_match:
            text = re.sub(r'<[^>]+>', '\n', q_match.group(1))
            text = text.replace('&nbsp;', ' ').replace('\xa0', ' ')
            lines = [l.strip() for l in text.split('\n') if l.strip()]
            q_headers = []
            data_start = 0
            for i, line in enumerate(lines):
                if re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line):
                    q_headers.append(line)
                elif q_headers and not re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line) and line not in ['Quarterly Results', 'Standalone Figures in Rs. Crores', '/', 'View Consolidated', 'Close Segments', 'Product Segments']:
                    data_start = i
                    break
            metrics = ['Sales', 'Sales ', 'Expenses', 'Expenses ', 'Operating Profit', 'OPM %', 'Other Income', 'Other Income ', 'Interest', 'Depreciation', 'Profit before tax', 'Tax %', 'Net Profit', 'EPS in Rs', 'EPS in Rs ']
            current_metric = None
            metric_values = {}
            for line in lines[data_start:]:
                clean = line.rstrip(' +')
                if clean in metrics or clean.rstrip() in metrics:
                    if current_metric and current_metric not in metric_values:
                        metric_values[current_metric] = []
                    current_metric = clean.rstrip(' +')
                    if current_metric.endswith(' '):
                        current_metric = current_metric[:-1]
                elif current_metric and (re.match(r'^[-]?[\d,]+(?:\.\d+)?%?$', line) or line == '-'):
                    metric_values.setdefault(current_metric, []).append(line)
            quarterly["headers"] = q_headers[:12]
            for metric, vals in metric_values.items():
                quarterly["rows"].append([metric] + vals[:12])

        # Shareholding
        shareholding = {"headers": [], "rows": []}
        sh_idx = html.find('Shareholding Pattern')
        if sh_idx > -1:
            chunk = html[sh_idx:sh_idx+8000]
            text = re.sub(r'<[^>]+>', '\n', chunk)
            text = text.replace('&nbsp;', ' ').replace('\xa0', ' ')
            lines = [l.strip() for l in text.split('\n') if l.strip()]
            sh_headers = []
            data_start = 0
            for i, line in enumerate(lines):
                if re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line):
                    sh_headers.append(line)
                elif sh_headers and not re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line) and line not in ['Shareholding Pattern', 'Numbers in percentages', 'Quarterly', 'Yearly', 'Trades']:
                    if 'Recently' not in line:
                        data_start = i
                        break
            current_holder = None
            holder_values = {}
            holder_labels = ['Promoters', 'FIIs', 'DIIs', 'Government', 'Public', 'Others', 'No. of Shareholders']
            for line in lines[data_start:]:
                clean = line.rstrip(' +')
                if clean in holder_labels:
                    current_holder = clean
                elif current_holder and re.match(r'^[\d,.]+%?$', line):
                    holder_values.setdefault(current_holder, []).append(line)
            shareholding["headers"] = sh_headers[:12]
            for holder, vals in holder_values.items():
                shareholding["rows"].append([holder] + vals[:12])

        # Peers
        peers = []
        peers_idx = html.find('id="peers"')
        if peers_idx > -1:
            chunk = html[peers_idx:peers_idx+15000]
            table_match = re.search(r'<table[^>]*>(.*?)</table>', chunk, re.DOTALL)
            if table_match:
                rows = re.findall(r'<tr[^>]*>(.*?)</tr>', table_match.group(1), re.DOTALL)
                for row in rows[:8]:
                    cells = [re.sub(r'<[^>]+>', '', c).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.DOTALL)]
                    if cells and len(cells) >= 3:
                        peers.append(cells[:8])

        # ── Compute Expert Analysis ──
        analysis = {}

        # Helper to parse numeric values
        def parse_num(s):
            if not s or s == '-': return None
            try:
                return float(str(s).replace('%', '').replace(',', '').replace('Rs.', '').strip())
            except: return None

        # 1. BUSINESS QUALITY
        quality = {"score": 0, "max": 5, "points": []}
        roe_val = parse_num(ratios.get('ROE', ''))
        if roe_val:
            if roe_val > 20:
                quality["points"].append(f"Excellent ROE of {roe_val:.1f}% — capital-efficient business")
                quality["score"] += 2
            elif roe_val > 15:
                quality["points"].append(f"Good ROE of {roe_val:.1f}% — decent capital efficiency")
                quality["score"] += 1
            else:
                quality["points"].append(f"Low ROE of {roe_val:.1f}% — capital-intensive or inefficient")

        roce_val = parse_num(ratios.get('ROCE', ''))
        if roce_val:
            if roce_val > 20:
                quality["points"].append(f"Strong ROCE of {roe_val:.1f}% — high return on capital")
                quality["score"] += 1
            elif roce_val > 12:
                quality["points"].append(f"Moderate ROCE of {roe_val:.1f}%")
            else:
                quality["points"].append(f"Weak ROCE of {roe_val:.1f}% — poor capital allocation")

        # Debt analysis
        debt_eq = parse_num(ratios.get('Debt to equity', ''))
        if debt_eq is not None:
            if debt_eq < 0.3:
                quality["points"].append(f"Low debt (D/E {debt_eq:.2f}) — financially stable")
                quality["score"] += 1
            elif debt_eq < 1:
                quality["points"].append(f"Moderate debt (D/E {debt_eq:.2f}) — manageable")
            else:
                quality["points"].append(f"High debt (D/E {debt_eq:.2f}) — leveraged, watch interest costs")
                quality["score"] -= 1

        # Promoter holding
        if shareholding["rows"]:
            for row in shareholding["rows"]:
                if row[0] == "Promoters" and len(row) >= 3:
                    latest = parse_num(row[1])
                    prev = parse_num(row[2]) if len(row) > 2 else None
                    if latest and latest > 50:
                        quality["points"].append(f"High promoter holding ({latest:.1f}%) — aligned interests")
                        quality["score"] += 1
                    elif latest and latest < 25:
                        quality["points"].append(f"Low promoter holding ({latest:.1f}%) — potential governance risk")
                    if latest and prev and latest < prev:
                        quality["points"].append("Promoter stake declining — watch for pledging/offloading")
                    elif latest and prev and latest > prev:
                        quality["points"].append("Promoters increasing stake — positive signal")
                    break

        analysis["business_quality"] = quality

        # 2. GROWTH PROFILE
        growth_profile = {"score": 0, "max": 5, "points": []}
        pg = growth.get("Profit Growth", {})
        sg = growth.get("Sales Growth", {})

        pg_3y = parse_num(pg.get("3Y", ""))
        pg_5y = parse_num(pg.get("5Y", ""))
        pg_10y = parse_num(pg.get("10Y", ""))
        sg_3y = parse_num(sg.get("3Y", ""))
        sg_5y = parse_num(sg.get("5Y", ""))

        if pg_3y and pg_3y > 20:
            growth_profile["points"].append(f"Strong 3Y profit CAGR of {pg_3y:.0f}%")
            growth_profile["score"] += 2
        elif pg_3y and pg_3y > 10:
            growth_profile["points"].append(f"Decent 3Y profit CAGR of {pg_3y:.0f}%")
            growth_profile["score"] += 1
        elif pg_3y:
            growth_profile["points"].append(f"Weak 3Y profit CAGR of {pg_3y:.0f}% — earnings pressure")

        if sg_3y and sg_3y > 15:
            growth_profile["points"].append(f"Strong 3Y sales CAGR of {sg_3y:.0f}% — revenue momentum")
            growth_profile["score"] += 1
        elif sg_3y and sg_3y < 8:
            growth_profile["points"].append(f"Sluggish 3Y sales CAGR of {sg_3y:.0f}%")

        # Recent quarterly trend
        if quarterly["rows"]:
            np_row = None
            for row in quarterly["rows"]:
                if row[0] == "Net Profit":
                    np_row = row
                    break
            if np_row and len(np_row) >= 5:
                vals = [parse_num(v) for v in np_row[1:] if parse_num(v) is not None]
                if len(vals) >= 4:
                    recent_avg = sum(vals[:4]) / 4
                    older_avg = sum(vals[4:8]) / min(4, len(vals[4:8])) if len(vals) > 4 else recent_avg
                    if older_avg and older_avg != 0:
                        trend = ((recent_avg - older_avg) / abs(older_avg)) * 100
                        if trend > 15:
                            growth_profile["points"].append(f"Recent quarterly profits up {trend:.0f}% — accelerating")
                            growth_profile["score"] += 1
                        elif trend < -15:
                            growth_profile["points"].append(f"Recent quarterly profits down {abs(trend):.0f}% — decelerating")
                            growth_profile["score"] -= 1
                        else:
                            growth_profile["points"].append("Quarterly profits relatively stable")

            # OPM trend
            opm_row = None
            for row in quarterly["rows"]:
                if row[0] == "OPM %":
                    opm_row = row
                    break
            if opm_row and len(opm_row) >= 5:
                vals = [parse_num(v) for v in opm_row[1:] if parse_num(v) is not None]
                if len(vals) >= 4:
                    recent_avg = sum(vals[:4]) / 4
                    if recent_avg > 20:
                        growth_profile["points"].append(f"Healthy operating margins (~{recent_avg:.1f}%)")
                        growth_profile["score"] += 1
                    elif recent_avg < 10:
                        growth_profile["points"].append(f"Tight operating margins (~{recent_avg:.1f}%)")

        analysis["growth_profile"] = growth_profile

        # 3. VALUATION CHECK
        valuation = {"score": 0, "max": 5, "points": []}
        pe_val = parse_num(ratios.get('Stock P/E', ratios.get('P/E', '')))
        ind_pe = parse_num(ratios.get('Industry PE', ratios.get('Industry P/E', '')))

        if pe_val:
            if pe_val < 15:
                valuation["points"].append(f"Attractive P/E of {pe_val:.1f} — potentially undervalued")
                valuation["score"] += 2
            elif pe_val < 25:
                valuation["points"].append(f"Fair P/E of {pe_val:.1f} — reasonably priced")
                valuation["score"] += 1
            elif pe_val < 40:
                valuation["points"].append(f"Elevated P/E of {pe_val:.1f} — priced for growth")
            else:
                valuation["points"].append(f"Expensive P/E of {pe_val:.1f} — high expectations baked in")
                valuation["score"] -= 1

            if ind_pe and pe_val:
                if pe_val < ind_pe * 0.7:
                    valuation["points"].append(f"Trading below industry PE ({ind_pe:.1f}) — potential value")
                    valuation["score"] += 1
                elif pe_val > ind_pe * 1.3:
                    valuation["points"].append(f"Premium to industry PE ({ind_pe:.1f}) — needs growth to justify")

        pb_val = parse_num(ratios.get('P/B', ratios.get('Price to Book', '')))
        if pb_val:
            if pb_val < 2:
                valuation["points"].append(f"Low P/B of {pb_val:.1f} — asset-backed")
            elif pb_val > 8:
                valuation["points"].append(f"High P/B of {pb_val:.1f} — intangible value heavy")

        div_yield = parse_num(ratios.get('Dividend Yield', ''))
        if div_yield and div_yield > 2:
            valuation["points"].append(f"Decent dividend yield ({div_yield:.1f}%) — income component")
            valuation["score"] += 1

        # PEG ratio approximation
        if pe_val and pg_3y and pg_3y > 0:
            peg = pe_val / pg_3y
            if peg < 1:
                valuation["points"].append(f"PEG ~{peg:.1f} — growth not fully priced in")
                valuation["score"] += 1
            elif peg > 2:
                valuation["points"].append(f"PEG ~{peg:.1f} — expensive relative to growth")

        analysis["valuation"] = valuation

        # 4. RISK FACTORS
        risks = {"score": 5, "max": 5, "points": []}

        for con in cons[:5]:
            risks["points"].append(con)

        if debt_eq and debt_eq > 1:
            risks["points"].append("High leverage amplifies downside in tough periods")
            risks["score"] -= 1

        # Check if margins declining
        if quarterly["rows"]:
            opm_row = None
            for row in quarterly["rows"]:
                if row[0] == "OPM %":
                    opm_row = row
                    break
            if opm_row and len(opm_row) >= 7:
                vals = [parse_num(v) for v in opm_row[1:] if parse_num(v) is not None]
                if len(vals) >= 6:
                    recent = sum(vals[:3]) / 3
                    older = sum(vals[3:6]) / 3
                    if older and recent < older * 0.85:
                        risks["points"].append("Operating margins compressing — cost pressure evident")
                        risks["score"] -= 1

        # FII selling
        if shareholding["rows"]:
            for row in shareholding["rows"]:
                if row[0] == "FIIs" and len(row) >= 3:
                    latest = parse_num(row[1])
                    prev = parse_num(row[2])
                    if latest and prev and latest < prev - 2:
                        risks["points"].append(f"FIIs reducing stake ({prev:.1f}% -> {latest:.1f}%)")
                        risks["score"] -= 1
                    break

        analysis["risks"] = risks

        # 5. LONG-TERM VERDICT
        total_score = quality["score"] + growth_profile["score"] + valuation["score"] + risks["score"]
        max_score = quality["max"] + growth_profile["max"] + valuation["max"] + risks["max"]
        pct = (total_score / max_score) * 100 if max_score > 0 else 0

        if pct >= 75:
            verdict = "STRONG BUY"
            verdict_class = "pos"
            reasoning = "High-quality business with strong growth, reasonable valuation, and manageable risks."
        elif pct >= 60:
            verdict = "BUY / ADD"
            verdict_class = "pos"
            reasoning = "Good business fundamentals with decent growth prospects. Suitable for accumulation."
        elif pct >= 45:
            verdict = "HOLD"
            verdict_class = "neu"
            reasoning = "Mixed signals. Quality exists but valuation or growth trajectory needs monitoring."
        elif pct >= 30:
            verdict = "TRIM / CAUTION"
            verdict_class = "neg"
            weakening = "Growth slowing or valuation stretched. Consider reducing position size."
            reasoning = weakening
        else:
            verdict = "EXIT / AVOID"
            verdict_class = "neg"
            reasoning = "Multiple red flags — poor growth, high valuation, or structural risks dominate."

        # Add context-specific reasoning
        context_notes = []
        if pe_val and pe_val > 50:
            context_notes.append("Valuation demands sustained high growth — any miss will hurt.")
        if roe_val and roe_val < 10:
            context_notes.append("Low ROE suggests the business doesn't compound capital well.")
        if pg_3y and pg_3y < 0:
            context_notes.append("Declining profits over 3 years — need to understand if cyclic or structural.")
        if debt_eq and debt_eq > 1.5:
            context_notes.append("High debt in a rising rate environment is a headwind.")
        if len(cons) > len(pros):
            context_notes.append("Cons outnumber pros — extra diligence needed.")

        analysis["verdict"] = {
            "recommendation": verdict,
            "class": verdict_class,
            "score": f"{total_score}/{max_score}",
            "reasoning": reasoning,
            "context_notes": context_notes
        }

        result["analysis"] = analysis
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e), "symbol": sym}), 400

@app.route("/api/news/<symbol>")
def api_news(symbol):
    url = f"https://www.moneycontrol.com/news/tags/{symbol.lower()}.html"
    try:
        r = requests.get(url, timeout=5, headers={"User-Agent": "Mozilla/5.0"})
        soup = BeautifulSoup(r.text, 'html.parser')
        news_items = []
        # Moneycontrol news tag page structure
        for item in soup.select('#main_content_left li.clearfix'):
            a_tag = item.find('a')
            if a_tag and a_tag.get('title'):
                news_items.append({
                    "title": a_tag.get('title'),
                    "link": a_tag.get('href'),
                    "date": item.select_one('span').get_text(strip=True) if item.select_one('span') else ""
                })
        return jsonify(news_items[:10])
    except Exception as e:
        return jsonify({"error": str(e)}), 400

# ── AI Research ──────────────────────────────────────────────────────────────

def load_ai_research():
    if AI_RESEARCH_FILE.exists():
        return json.loads(AI_RESEARCH_FILE.read_text())
    return {}

def save_ai_research(data):
    AI_RESEARCH_FILE.write_text(json.dumps(data, indent=2))

def analyze_sentiment(text):
    """Keyword-based sentiment analysis for financial text. Returns score -1 to +1 and label."""
    text_lower = text.lower()
    positive_words = [
        'profit', 'growth', 'surge', 'gain', 'record', 'high', 'beat', 'strong',
        'bullish', 'upgrade', 'outperform', 'buy', 'positive', 'rally', 'breakout',
        'dividend', 'bonus', 'expansion', 'launch', 'partnership', 'order win',
        'revenue growth', 'margin expansion', 'debt free', 'debt reduction',
        'market share', 'capacity addition', 'new project', 'contract', 'approval',
        'quarterly profit', 'results beat', 'above expectation', 'double digit',
        'robust', 'solid', 'impressive', 'excellent', 'recovery', 'turnaround',
        'momentum', 'accumulate', 'overweight', 'raise', 'hike', 'boost'
    ]
    negative_words = [
        'loss', 'decline', 'fall', 'drop', 'crash', 'weak', 'bearish', 'downgrade',
        'sell', 'negative', 'plunge', 'slump', 'debt', 'fraud', 'scam', 'penalty',
        'warning', 'concern', 'risk', 'downside', 'overvalued', 'expensive',
        'margin pressure', 'cost increase', 'slowdown', 'recession', 'layoff',
        'delay', 'cancel', 'investigation', 'fine', 'ban', 'default', 'bankrupt',
        'restructuring', 'impairment', 'write off', 'provision', 'below expectation',
        'disappointing', 'underperform', 'reduce', 'underweight', 'cut', 'slash',
        'headwind', 'challenge', 'uncertainty', 'volatile'
    ]
    pos_count = sum(1 for w in positive_words if w in text_lower)
    neg_count = sum(1 for w in negative_words if w in text_lower)
    total = pos_count + neg_count
    if total == 0:
        return {"score": 0, "label": "Neutral", "confidence": "low"}
    score = (pos_count - neg_count) / total
    if score > 0.3:
        label = "Bullish"
    elif score < -0.3:
        label = "Bearish"
    else:
        label = "Neutral"
    confidence = "high" if total >= 3 else "medium" if total >= 2 else "low"
    return {"score": round(score, 2), "label": label, "confidence": confidence, "positive_signals": pos_count, "negative_signals": neg_count}

def scrape_news_extended(symbol):
    """Scrape news from multiple sources for better coverage."""
    all_news = []
    
    # Source 1: Google News RSS (works reliably)
    try:
        url = f"https://news.google.com/rss/search?q={symbol}+stock+india&hl=en-IN&gl=IN&ceid=IN:en"
        r = requests.get(url, timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        soup = BeautifulSoup(r.text, 'html.parser')
        for item in soup.find_all('item')[:10]:
            title = item.find('title')
            link = item.find('link')
            pub_date = item.find('pubdate')
            if title:
                all_news.append({
                    "title": title.get_text(strip=True),
                    "link": link.get_text(strip=True) if link else "#",
                    "date": pub_date.get_text(strip=True)[:16] if pub_date else "",
                    "source": "Google News"
                })
    except Exception as e:
        print(f"Google News scrape failed: {e}")
    
    # Source 2: Moneycontrol (may be blocked)
    if len(all_news) < 5:
        try:
            url = f"https://www.moneycontrol.com/news/tags/{symbol.lower()}.html"
            r = requests.get(url, timeout=8, headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"})
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, 'html.parser')
                for item in soup.select('#main_content_left li.clearfix'):
                    a_tag = item.find('a')
                    if a_tag and a_tag.get('title'):
                        all_news.append({
                            "title": a_tag.get('title'),
                            "link": a_tag.get('href'),
                            "date": item.select_one('span').get_text(strip=True) if item.select_one('span') else "",
                            "source": "Moneycontrol"
                        })
        except: pass
    
    # Source 3: Economic Times
    if len(all_news) < 5:
        try:
            url = f"https://economictimes.indiatimes.com/topic/{symbol.lower()}"
            r = requests.get(url, timeout=8, headers={"User-Agent": "Mozilla/5.0"})
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, 'html.parser')
                for item in soup.select('.storyList li, .eachStory'):
                    a_tag = item.find('a')
                    if a_tag:
                        title = a_tag.get_text(strip=True)
                        href = a_tag.get('href', '')
                        if len(title) > 15:
                            if not href.startswith('http'):
                                href = "https://economictimes.indiatimes.com" + href
                            all_news.append({
                                "title": title,
                                "link": href,
                                "date": "",
                                "source": "Economic Times"
                            })
        except: pass
    
    # Deduplicate by title
    seen = set()
    unique = []
    for n in all_news:
        t = n["title"].lower()[:50]
        if t not in seen:
            seen.add(t)
            unique.append(n)
    
    return unique[:20]



def generate_ai_insights(symbol, fundamentals, quarterly, growth, pros, cons, shareholding, peers, news_sentiments):
    """Generate AI-powered investment insights using OpenRouter LLM."""
    OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "")
    OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
    
    # Build company data summary for the prompt
    ratios = fundamentals.get("ratios", {})
    
    # Format quarterly data
    q_summary = ""
    if quarterly.get("rows"):
        for row in quarterly["rows"][:6]:
            metric = row[0]
            values = row[1:8]
            q_summary += f"  {metric}: {', '.join(values)}\n"
    
    # Format growth data
    growth_summary = ""
    for cat, periods in growth.items():
        growth_summary += f"  {cat}: {periods}\n"
    
    # Format shareholding
    sh_summary = ""
    if shareholding.get("rows"):
        for row in shareholding["rows"][:5]:
            holder = row[0]
            values = row[1:4]
            sh_summary += f"  {holder}: {', '.join(values)}\n"
    
    # Format peers
    peer_summary = ""
    for p in peers[:5]:
        if len(p) >= 4:
            peer_summary += f"  {p[0]}: P/E={p[2]}, MCap={p[3]}\n"
    
    # Format news
    news_summary = ""
    for n in news_sentiments[:8]:
        sent = n.get("sentiment", {})
        news_summary += f"  [{sent.get('label', '?')}] {n.get('title', '')[:80]}\n"
    
    # Build the prompt
    json_example = """{
  "thesis": "A 2-3 sentence investment thesis summarizing the bull/bear case",
  "insights": ["insight1", "insight2", "insight3", "insight4"],
  "signals": ["bullish signal 1", "bullish signal 2"],
  "risk_factors": ["risk 1", "risk 2", "risk 3"],
  "catalysts": ["upcoming catalyst 1", "catalyst 2"],
  "verdict": "BULLISH or NEUTRAL or BEARISH or CAUTIOUSLY BULLISH or CAUTIOUSLY BEARISH"
}"""
    prompt = f"""You are an expert Indian equity research analyst. Analyze this stock and provide actionable investment insights.

COMPANY: {symbol}

KEY RATIOS:
{json.dumps(ratios, indent=2)}

QUARTERLY RESULTS (recent):
{q_summary or "Not available"}

GROWTH METRICS:
{growth_summary or "Not available"}

SHAREHOLDING PATTERN:
{sh_summary or "Not available"}"""
    
    prompt += f"""

PEER COMPARISON:
{peer_summary or "Not available"}

PROS:
{chr(10).join('- ' + p for p in pros[:5]) if pros else "None listed"}

CONS:
{chr(10).join('- ' + c for c in cons[:5]) if cons else "None listed"}

NEWS SENTIMENT:
{news_summary or "No news data"}

Based on ALL the above data, provide a structured analysis as a valid JSON object with these exact keys:
{json_example}

Be specific with numbers. Reference actual ratios, growth rates, and trends from the data. Do NOT be generic."""

    print(f"[AI] Calling OpenRouter for {symbol}...")
    try:
        response = requests.post(
            OPENROUTER_URL,
            headers={
                "Authorization": f"Bearer {OPENROUTER_API_KEY}",
                "Content-Type": "application/json",
                "HTTP-Referer": "http://localhost:7655",
            },
            json={
                "model": "anthropic/claude-sonnet-4",
                "messages": [
                    {"role": "system", "content": "You are an expert Indian stock market analyst. Always respond with valid JSON only, no markdown fences."},
                    {"role": "user", "content": prompt}
                ],
                "temperature": 0.3,
                "max_tokens": 1500,
            },
            timeout=30
        )
        
        if response.status_code == 200:
            result = response.json()
            llm_text = result["choices"][0]["message"]["content"].strip()
            
            # Clean up potential markdown fences
            if llm_text.startswith("```"):
                llm_text = llm_text.split("\n", 1)[1] if "\n" in llm_text else llm_text[3:]
            if llm_text.endswith("```"):
                llm_text = llm_text[:-3]
            if llm_text.startswith("json"):
                llm_text = llm_text[4:].strip()
            
            # Parse JSON
            ai_data = json.loads(llm_text)
            
            # Count signals
            bullish = len(ai_data.get("signals", []))
            bearish = len(ai_data.get("risk_factors", []))
            
            return {
                "thesis": {
                    "label": ai_data.get("verdict", "NEUTRAL"),
                    "text": ai_data.get("thesis", ""),
                    "class": "pos" if "BULLISH" in ai_data.get("verdict", "") else "neg" if "BEARISH" in ai_data.get("verdict", "") else "neu"
                },
                "insights": ai_data.get("insights", []),
                "signals": ai_data.get("signals", []),
                "risk_factors": ai_data.get("risk_factors", []),
                "catalysts": ai_data.get("catalysts", []),
                "signal_count": {"bullish": bullish, "bearish": bearish},
                "source": "Claude Sonnet via OpenRouter"
            }
        else:
            print(f"OpenRouter error: {response.status_code} - {response.text[:200]}")
            return _fallback_insights(symbol, fundamentals, quarterly, growth, pros, cons)
    except Exception as e:
        import traceback
        print(f"LLM call failed: {e}")
        traceback.print_exc()
        return _fallback_insights(symbol, fundamentals, quarterly, growth, pros, cons)


def _fallback_insights(symbol, fundamentals, quarterly, growth, pros, cons):
    """Fallback rule-based analysis if LLM fails."""
    insights = []
    signals = []
    risks = list(cons[:5]) if cons else ["No specific risks identified"]
    catalysts = []
    
    ratios = fundamentals.get("ratios", {})
    roe = None
    try:
        roe = float(ratios.get("ROE", "0").replace("%", "").replace(",", ""))
    except: pass
    
    pe = None
    try:
        pe = float(ratios.get("Stock P/E", ratios.get("P/E", "0")).replace(",", ""))
    except: pass
    
    if roe and roe > 15:
        signals.append(f"Strong ROE of {roe:.1f}%")
        insights.append("Company generates good returns on equity")
    elif roe:
        insights.append(f"ROE of {roe:.1f}% is below ideal threshold of 15%")
    
    if pe and pe < 20:
        signals.append(f"Reasonable P/E of {pe:.1f}")
    elif pe and pe > 40:
        risks.append(f"High P/E of {pe:.1f} demands sustained growth")
    
    if pros:
        for p in pros[:3]:
            signals.append(p)
    
    return {
        "thesis": {
            "label": "NEUTRAL",
            "text": f"{symbol} shows mixed fundamentals. ROE {roe or 'N/A'}, P/E {pe or 'N/A'}.",
            "class": "neu"
        },
        "insights": insights or ["Analysis pending - limited data available"],
        "signals": signals,
        "risk_factors": risks,
        "catalysts": catalysts,
        "signal_count": {"bullish": len(signals), "bearish": len(risks)},
        "source": "Rule-based fallback"
    }

@app.route("/api/ai-research/<symbol>")
def api_ai_research(symbol):
    """AI-powered research: news sentiment, intelligent insights, forward-looking signals."""
    sym = symbol.upper()
    if "|" in sym:
        research = load_research()
        for cached_sym, data in research.items():
            if data.get("instrument_key") == sym:
                sym = cached_sym
                break
    if ":" in sym:
        sym = sym.split(":")[-1]
    if "|" in sym:
        sym = sym.split("|")[1] if "|" in sym else sym

    # Check cache (valid for 1 hour)
    cache = load_ai_research()
    cached = cache.get(sym, {})
    if cached.get("timestamp"):
        from datetime import datetime as dt
        try:
            cached_time = dt.fromisoformat(cached["timestamp"])
            if (dt.now() - cached_time).total_seconds() < 3600:
                return jsonify(cached)
        except: pass

    try:
        # Fetch fundamentals from Screener.in
        r = requests.get(f"https://www.screener.in/company/{sym}/",
                         timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        r.raise_for_status()
        html = r.text
        soup = BeautifulSoup(html, 'html.parser')

        # Parse ratios
        ratios = {}
        for li in soup.select('#top-ratios li'):
            name_el = li.select_one('.name')
            val_el = li.select_one('.value')
            if name_el and val_el:
                ratios[name_el.get_text(strip=True)] = val_el.get_text(strip=True)

        # Company name
        h1 = soup.select_one('h1')
        company_name = h1.get_text(strip=True) if h1 else sym

        # Pros and Cons
        pros, cons = [], []
        analysis_match = re.search(r'id="analysis"(.*?)(?=id="(?:peers|quarters|chart|$))', html, re.DOTALL)
        if analysis_match:
            ahtml = analysis_match.group(1)
            lists = re.findall(r'<ul[^>]*>(.*?)</ul>', ahtml, re.DOTALL)
            if len(lists) >= 2:
                pros = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[0], re.DOTALL)]
                pros = [p for p in pros if p and len(p) > 5]
                cons = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[1], re.DOTALL)]
                cons = [c for c in cons if c and len(c) > 5]

        # Quarterly data
        quarterly = {"headers": [], "rows": []}
        q_match = re.search(r'id="quarters"(.*?)(?=<div class="card |<section|id="analysis")', html, re.DOTALL)
        if not q_match:
            q_match = re.search(r'id="quarters"(.*?)id="(?:analysis|peers|chart)"', html, re.DOTALL)
        if q_match:
            text = re.sub(r'<[^>]+>', '\n', q_match.group(1))
            text = text.replace('&nbsp;', ' ').replace('\xa0', ' ')
            lines = [l.strip() for l in text.split('\n') if l.strip()]
            q_headers = []
            data_start = 0
            for i, line in enumerate(lines):
                if re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line):
                    q_headers.append(line)
                elif q_headers and not re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line) and line not in ['Quarterly Results', 'Standalone Figures in Rs. Crores', '/', 'View Consolidated', 'Close Segments', 'Product Segments']:
                    data_start = i
                    break
            metrics = ['Sales', 'Sales ', 'Expenses', 'Expenses ', 'Operating Profit', 'OPM %', 'Other Income', 'Other Income ', 'Interest', 'Depreciation', 'Profit before tax', 'Tax %', 'Net Profit', 'EPS in Rs', 'EPS in Rs ']
            current_metric = None
            metric_values = {}
            for line in lines[data_start:]:
                clean = line.rstrip(' +')
                if clean in metrics or clean.rstrip() in metrics:
                    if current_metric and current_metric not in metric_values:
                        metric_values[current_metric] = []
                    current_metric = clean.rstrip(' +')
                    if current_metric.endswith(' '):
                        current_metric = current_metric[:-1]
                elif current_metric and (re.match(r'^[-]?[\d,]+(?:\.\d+)?%?$', line) or line == '-'):
                    metric_values.setdefault(current_metric, []).append(line)
            quarterly["headers"] = q_headers[:12]
            for metric, vals in metric_values.items():
                quarterly["rows"].append([metric] + vals[:12])

        # Growth tables
        growth = {}
        for table_match in re.finditer(r'<table[^>]*>(.*?)</table>', html, re.DOTALL):
            ttext = re.sub(r'<[^>]+>', ' ', table_match.group(1)).strip()
            if 'Compounded Sales Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Sales Growth'] = {f"{n[0]}Y": n[1] for n in nums}
            elif 'Compounded Profit Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Profit Growth'] = {f"{n[0]}Y": n[1] for n in nums}

        # Shareholding
        shareholding = {"headers": [], "rows": []}
        sh_idx = html.find('Shareholding Pattern')
        if sh_idx > -1:
            chunk = html[sh_idx:sh_idx+8000]
            text = re.sub(r'<[^>]+>', '\n', chunk)
            text = text.replace('&nbsp;', ' ').replace('\xa0', ' ')
            lines = [l.strip() for l in text.split('\n') if l.strip()]
            sh_headers = []
            data_start = 0
            for i, line in enumerate(lines):
                if re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line):
                    sh_headers.append(line)
                elif sh_headers and not re.match(r'^(?:Mar|Jun|Sep|Dec) \d{4}$', line) and line not in ['Shareholding Pattern', 'Numbers in percentages', 'Quarterly', 'Yearly', 'Trades']:
                    if 'Recently' not in line:
                        data_start = i
                        break
            current_holder = None
            holder_values = {}
            holder_labels = ['Promoters', 'FIIs', 'DIIs', 'Government', 'Public', 'Others', 'No. of Shareholders']
            for line in lines[data_start:]:
                clean = line.rstrip(' +')
                if clean in holder_labels:
                    current_holder = clean
                elif current_holder and re.match(r'^[\d,.]+%?$', line):
                    holder_values.setdefault(current_holder, []).append(line)
            shareholding["headers"] = sh_headers[:12]
            for holder, vals in holder_values.items():
                shareholding["rows"].append([holder] + vals[:12])

        # Peers
        peers = []
        peers_idx = html.find('id="peers"')
        if peers_idx > -1:
            chunk = html[peers_idx:peers_idx+15000]
            table_match = re.search(r'<table[^>]*>(.*?)</table>', chunk, re.DOTALL)
            if table_match:
                rows = re.findall(r'<tr[^>]*>(.*?)</tr>', table_match.group(1), re.DOTALL)
                for row in rows[:8]:
                    cells = [re.sub(r'<[^>]+>', '', c).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.DOTALL)]
                    if cells and len(cells) >= 3:
                        peers.append(cells[:8])

        # ── News Sentiment Analysis ──
        news = scrape_news_extended(sym)
        news_with_sentiment = []
        for item in news:
            sentiment = analyze_sentiment(item.get('title', ''))
            news_with_sentiment.append({**item, "sentiment": sentiment})

        # ── Generate AI Insights ──
        fundamentals = {"ratios": ratios}
        ai_analysis = generate_ai_insights(
            sym, fundamentals, quarterly, growth, pros, cons, shareholding, peers, news_with_sentiment
        )

        # Aggregate sentiment
        if news_with_sentiment:
            avg_score = sum(n["sentiment"]["score"] for n in news_with_sentiment) / len(news_with_sentiment)
            if avg_score > 0.2:
                overall_sentiment = "Bullish"
            elif avg_score < -0.2:
                overall_sentiment = "Bearish"
            else:
                overall_sentiment = "Neutral"
        else:
            avg_score = 0
            overall_sentiment = "No Data"

        result = {
            "symbol": sym,
            "company_name": company_name,
            "timestamp": datetime.now().isoformat(),
            "sentiment": {
                "overall": overall_sentiment,
                "score": round(avg_score, 2),
                "news_count": len(news_with_sentiment),
                "bullish_count": sum(1 for n in news_with_sentiment if n["sentiment"]["label"] == "Bullish"),
                "bearish_count": sum(1 for n in news_with_sentiment if n["sentiment"]["label"] == "Bearish"),
                "neutral_count": sum(1 for n in news_with_sentiment if n["sentiment"]["label"] == "Neutral"),
            },
            "news": news_with_sentiment[:15],
            "analysis": ai_analysis,
            "fundamentals_snapshot": {
                "P/E": ratios.get("Stock P/E", ratios.get("P/E", "N/A")),
                "ROE": ratios.get("ROE", "N/A"),
                "Debt to Equity": ratios.get("Debt to equity", "N/A"),
                "OPM": ratios.get("OPM %", "N/A"),
                "Dividend Yield": ratios.get("Dividend Yield", "N/A"),
            }
        }

        # Cache result
        cache[sym] = result
        save_ai_research(cache)

        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e), "symbol": sym}), 400


@app.route("/api/sentiment/<symbol>")
def api_sentiment(symbol):
    """News & sentiment analysis for a stock using Claude."""
    sym = symbol.upper()
    try:
        # Scrape news from multiple sources
        news = scrape_news_extended(sym)
        
        if not news:
            return jsonify({"symbol": sym, "news": [], "sentiment": {"overall": "No Data", "score": 0, "articles": 0}, "analysis": "No news articles found."})
        
        # Analyze each headline with keyword sentiment
        for item in news:
            item["sentiment"] = analyze_sentiment(item.get("title", ""))
        
        # Aggregate
        scores = [n["sentiment"]["score"] for n in news]
        avg_score = sum(scores) / len(scores) if scores else 0
        bullish = sum(1 for n in news if n["sentiment"]["label"] == "Bullish")
        bearish = sum(1 for n in news if n["sentiment"]["label"] == "Bearish")
        neutral = len(news) - bullish - bearish
        
        if avg_score > 0.15:
            overall = "Bullish"
        elif avg_score < -0.15:
            overall = "Bearish"
        else:
            overall = "Neutral"
        
        # Use Claude to generate a sentiment summary
        headlines_text = "\n".join([f"[{n['sentiment']['label']}] {n['title']}" for n in news[:12]])
        
        try:
            resp = requests.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {_get_openrouter_key()}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "anthropic/claude-sonnet-4",
                    "messages": [
                        {"role": "system", "content": "You are a financial news analyst. Be concise. 2-3 sentences max."},
                        {"role": "user", "content": f"Based on these news headlines about {sym}, summarize the overall sentiment and key themes. Are there any notable events, risks, or positive developments?\n\n{headlines_text}"}
                    ],
                    "temperature": 0.3,
                    "max_tokens": 300,
                },
                timeout=20
            )
            if resp.status_code == 200:
                ai_summary = resp.json()["choices"][0]["message"]["content"]
            else:
                ai_summary = "AI summary unavailable."
        except:
            ai_summary = "AI summary unavailable."
        
        return jsonify({
            "symbol": sym,
            "news": news[:15],
            "sentiment": {
                "overall": overall,
                "score": round(avg_score, 2),
                "articles": len(news),
                "bullish": bullish,
                "bearish": bearish,
                "neutral": neutral,
            },
            "summary": ai_summary
        })
    except Exception as e:
        return jsonify({"error": str(e), "symbol": sym}), 400


def _get_openrouter_key():
    """Get OpenRouter API key from config."""
    import re
    config_text = (Path.home() / ".hermes" / "config.yaml").read_text()
    match = re.search(r'api_key:\s*(sk-or-[a-zA-Z0-9-]+)', config_text)
    return match.group(1) if match else ""

@app.route("/api/scorecard/<symbol>")
def api_scorecard(symbol):
    """Compute real scores from scraped Screener.in data."""
    sym = symbol.upper()
    # If it's an instrument_key (contains |), we need to find the trading symbol
    if "|" in sym:
        # First, try to get from research data (cached)
        research = load_research()
        for cached_sym, data in research.items():
            if data.get("instrument_key") == sym:
                sym = cached_sym
                break
        else:
            # If not cached, search Upstox API
            try:
                # Use the ISIN part to search
                isin = sym.split("|")[1] if "|" in sym else sym
                search_url = f"https://api.upstox.com/v2/instruments/search"
                r = requests.get(search_url, params={"query": isin[:10]}, 
                               headers=auth_headers(), timeout=5)
                if r.status_code == 200:
                    for item in r.json().get("data", []):
                        if item.get("instrument_key") == sym:
                            sym = item.get("trading_symbol", sym)
                            break
            except:
                pass
    # Remove exchange prefix if present (e.g., NSE_EQ: -> nothing)
    if ":" in sym:
        sym = sym.split(":")[-1]
    # If still has pipe, try to extract from Screener.in URL pattern
    if "|" in sym:
        # This shouldn't happen, but fallback to removing everything before |
        sym = sym.split("|")[1] if "|" in sym else sym
    try:
        # Reuse the company-research scraping logic
        r = requests.get(f"https://www.screener.in/company/{sym}/",
                         timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        r.raise_for_status()
        html = r.text
        soup = BeautifulSoup(html, 'html.parser')
        
        # 1. Parse top ratios
        ratios = {}
        for li in soup.select('#top-ratios li'):
            name_el = li.select_one('.name')
            val_el = li.select_one('.value')
            if name_el and val_el:
                ratios[name_el.get_text(strip=True)] = val_el.get_text(strip=True)
        
        # 2. Parse quarterly data for trends
        quarterly_profit = []
        quarterly_opm = []
        q_match = re.search(r'id="quarters"(.*?)(?=<div class="card |<section|id="analysis")', html, re.DOTALL)
        if not q_match:
            q_match = re.search(r'id="quarters"(.*?)id="(?:analysis|peers|chart)"', html, re.DOTALL)
        if q_match:
            text = re.sub(r'<[^>]+>', '\n', q_match.group(1))
            text = text.replace('&nbsp;', ' ').replace('\xa0', ' ')
            lines = [l.strip() for l in text.split('\n') if l.strip()]
            
            # Find Net Profit values
            np_start = None
            opm_start = None
            for i, line in enumerate(lines):
                clean = line.rstrip(' +')
                if clean in ['Net Profit', 'Net Profit ']:
                    np_start = i + 1
                elif clean in ['OPM %', 'OPM % ']:
                    opm_start = i + 1
            
            # Collect values after finding the metric
            if np_start:
                for line in lines[np_start:]:
                    clean = line.rstrip()
                    if re.match(r'^[-]?[\d,]+(?:\.\d+)?$', clean):
                        try:
                            quarterly_profit.append(float(clean.replace(',', '')))
                        except:
                            pass
                    elif clean in ['Sales', 'Expenses', 'Operating Profit', 'OPM %', 'Other Income', 
                                   'Interest', 'Depreciation', 'Profit before tax', 'Tax %', 'EPS in Rs',
                                   'Sales ', 'Expenses ', 'Other Income ', 'EPS in Rs ']:
                        break
                    elif len(quarterly_profit) >= 8:
                        break
            
            if opm_start:
                for line in lines[opm_start:]:
                    clean = line.rstrip()
                    if re.match(r'^[-]?[\d,]+(?:\.\d+)?%?$', clean):
                        try:
                            val = float(clean.replace('%', '').replace(',', ''))
                            quarterly_opm.append(val)
                        except:
                            pass
                    elif len(quarterly_opm) >= 8:
                        break
        
        # 3. Parse growth metrics
        growth = {}
        for table_match in re.finditer(r'<table[^>]*>(.*?)</table>', html, re.DOTALL):
            ttext = re.sub(r'<[^>]+>', ' ', table_match.group(1)).strip()
            if 'Compounded Sales Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Sales Growth'] = {f"{n[0]} Years": n[1] for n in nums}
            elif 'Compounded Profit Growth' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['Profit Growth'] = {f"{n[0]} Years": n[1] for n in nums}
            elif 'Return on Equity' in ttext:
                nums = re.findall(r'(\d+)\s*Years?:\s*(\d+%|[-])', ttext)
                growth['ROE'] = {f"{n[0]} Years": n[1] for n in nums}
        
        # 4. Parse pros and cons
        pros, cons = [], []
        analysis_match = re.search(r'id="analysis"(.*?)(?=id="(?:peers|quarters|chart|$))', html, re.DOTALL)
        if analysis_match:
            ahtml = analysis_match.group(1)
            lists = re.findall(r'<ul[^>]*>(.*?)</ul>', ahtml, re.DOTALL)
            if len(lists) >= 2:
                pros = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[0], re.DOTALL)]
                pros = [p for p in pros if p and len(p) > 5]
                cons = [re.sub(r'<[^>]+>', '', li).strip() for li in re.findall(r'<li[^>]*>(.*?)</li>', lists[1], re.DOTALL)]
                cons = [c for c in cons if c and len(c) > 5]
        
        # ── Compute Scores ──
        scores = {}
        
        # Earnings Momentum: based on recent quarterly profit trend
        if len(quarterly_profit) >= 4:
            recent = quarterly_profit[:4]
            older = quarterly_profit[4:8] if len(quarterly_profit) >= 8 else quarterly_profit[4:]
            if older:
                recent_avg = sum(recent) / len(recent)
                older_avg = sum(older) / len(older)
                if older_avg > 0:
                    change = ((recent_avg - older_avg) / abs(older_avg)) * 100
                    if change > 20:
                        scores["Earnings Momentum"] = "Strong"
                    elif change > 5:
                        scores["Earnings Momentum"] = "Improving"
                    elif change > -5:
                        scores["Earnings Momentum"] = "Stable"
                    elif change > -20:
                        scores["Earnings Momentum"] = "Declining"
                    else:
                        scores["Earnings Momentum"] = "Weak"
                else:
                    scores["Earnings Momentum"] = "Stable" if recent_avg > 0 else "Weak"
            else:
                scores["Earnings Momentum"] = "Stable"
        else:
            scores["Earnings Momentum"] = "N/A"
        
        # Margin Trend: based on OPM% trend
        if len(quarterly_opm) >= 4:
            recent_opm = quarterly_opm[:4]
            older_opm = quarterly_opm[4:8] if len(quarterly_opm) >= 8 else quarterly_opm[4:]
            if older_opm:
                recent_avg = sum(recent_opm) / len(recent_opm)
                older_avg = sum(older_opm) / len(older_opm)
                diff = recent_avg - older_avg
                if diff > 3:
                    scores["Margin Trend"] = "Improving"
                elif diff > -3:
                    scores["Margin Trend"] = "Stable"
                else:
                    scores["Margin Trend"] = "Declining"
            else:
                scores["Margin Trend"] = "Stable"
        else:
            scores["Margin Trend"] = "N/A"
        
        # ROE: from ratios or growth data
        roe_val = None
        roe_str = ratios.get('ROE', '')
        if roe_str:
            try:
                roe_val = float(roe_str.replace('%', '').replace(',', ''))
            except:
                pass
        if roe_val is None and growth.get('ROE'):
            # Try to get latest ROE
            for period in ['3 Years', '5 Years', '10 Years']:
                val = growth['ROE'].get(period)
                if val and val != '-':
                    try:
                        roe_val = float(val.replace('%', '').replace(',', ''))
                        break
                    except:
                        pass
        
        if roe_val is not None:
            if roe_val > 20:
                scores["ROE"] = f"High ({roe_val:.1f}%)"
            elif roe_val > 12:
                scores["ROE"] = f"Moderate ({roe_val:.1f}%)"
            else:
                scores["ROE"] = f"Low ({roe_val:.1f}%)"
        else:
            scores["ROE"] = "N/A"
        
        # Valuation: based on P/E
        pe_str = ratios.get('Stock P/E', ratios.get('P/E', ''))
        pe_val = None
        if pe_str:
            try:
                pe_val = float(pe_str.replace(',', ''))
            except:
                pass
        
        if pe_val is not None:
            if pe_val < 15:
                scores["Valuation"] = f"Cheap (P/E {pe_val:.1f})"
            elif pe_val < 25:
                scores["Valuation"] = f"Fair (P/E {pe_val:.1f})"
            elif pe_val < 40:
                scores["Valuation"] = f"Pricey (P/E {pe_val:.1f})"
            else:
                scores["Valuation"] = f"Expensive (P/E {pe_val:.1f})"
        else:
            scores["Valuation"] = "N/A"
        
        # Growth Quality: based on 3Y/5Y profit CAGR
        profit_growth = growth.get('Profit Growth', {})
        pg_3y = profit_growth.get('3 Years', '-')
        pg_5y = profit_growth.get('5 Years', '-')
        latest_growth = None
        for v in [pg_3y, pg_5y]:
            if v and v != '-':
                try:
                    latest_growth = float(v.replace('%', '').replace(',', ''))
                    break
                except:
                    pass
        
        if latest_growth is not None:
            if latest_growth > 20:
                scores["Profit Growth"] = f"Strong ({latest_growth:.0f}%)"
            elif latest_growth > 10:
                scores["Profit Growth"] = f"Good ({latest_growth:.0f}%)"
            elif latest_growth > 0:
                scores["Profit Growth"] = f"Moderate ({latest_growth:.0f}%)"
            else:
                scores["Profit Growth"] = f"Weak ({latest_growth:.0f}%)"
        else:
            scores["Profit Growth"] = "N/A"
        
        # Red Flags: based on cons
        if len(cons) >= 3:
            scores["Red Flags"] = f"{len(cons)} concerns"
        elif len(cons) >= 1:
            scores["Red Flags"] = f"{len(cons)} concern"
        else:
            scores["Red Flags"] = "None"
        
        # Overall Grade: weighted scoring
        grade_points = {
            "Strong": 4, "Improving": 3.5, "Good": 3.5,
            "Stable": 3, "Moderate": 3, "Fair": 3,
            "Declining": 2, "Weak": 1.5, "Low": 1.5, "Cheap": 4, "Expensive": 1.5, "Pricey": 2
        }
        weights = {
            "Earnings Momentum": 0.25,
            "Margin Trend": 0.15,
            "Profit Growth": 0.25,
            "ROE": 0.15,
            "Valuation": 0.20
        }
        
        total_score = 0
        total_weight = 0
        for key, weight in weights.items():
            val = scores.get(key, 'N/A')
            if val != 'N/A':
                # Extract the label before any parentheses
                label = val.split(' (')[0]
                points = grade_points.get(label, 2.5)
                total_score += points * weight
                total_weight += weight
        
        if total_weight > 0:
            avg = total_score / total_weight
            if avg >= 3.5:
                scores["Overall Grade"] = "A"
            elif avg >= 3.0:
                scores["Overall Grade"] = "B+"
            elif avg >= 2.5:
                scores["Overall Grade"] = "B"
            elif avg >= 2.0:
                scores["Overall Grade"] = "C"
            else:
                scores["Overall Grade"] = "D"
        else:
            scores["Overall Grade"] = "N/A"
        
        return jsonify(scores)
    except Exception as e:
        return jsonify({"error": str(e)}), 400

# ── HTML ──────────────────────────────────────────────────────────────────────

HTML = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Upstox Dashboard</title>
<style>
:root{--bg:#0f1117;--surface:#1a1d27;--surface2:#1e2234;--border:#2a2d3e;--accent:#7c6af7;--accent2:#4fc3f7;--green:#4caf87;--red:#e05c5c;--yellow:#f0c040;--text:#e2e4f0;--muted:#6b7090;--radius:10px}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'SF Mono','Fira Code',monospace;font-size:13px;min-height:100vh}
header{background:var(--surface);border-bottom:1px solid var(--border);padding:14px 24px;display:flex;align-items:center;gap:12px}
header h1{font-size:17px;font-weight:700;color:var(--accent)}
.user-badge{margin-left:auto;background:var(--surface2);border:1px solid var(--border);padding:5px 12px;border-radius:20px;font-size:11px;color:var(--muted)}
.user-badge span{color:var(--text)}
.logout-btn{background:none;border:1px solid var(--border);color:var(--muted);padding:4px 10px;border-radius:6px;cursor:pointer;font-size:11px}
.logout-btn:hover{border-color:var(--red);color:var(--red)}
nav{background:var(--surface);border-bottom:1px solid var(--border);padding:0 24px;display:flex;gap:4px}
.tab{padding:10px 18px;cursor:pointer;border-bottom:2px solid transparent;color:var(--muted);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.5px;transition:.15s}
.tab:hover{color:var(--text)}
.tab.active{color:var(--accent);border-bottom-color:var(--accent)}
main{padding:24px;max-width:1400px;margin:0 auto}
.page{display:none}.page.active{display:block}
/* Cards */
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:24px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:16px}
.card .label{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px}
.card .val{font-size:20px;font-weight:700}
.card .sub{color:var(--muted);font-size:10px;margin-top:3px}
/* Table */
table{width:100%;border-collapse:collapse}
th{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.5px;padding:8px 10px;text-align:left;border-bottom:1px solid var(--border)}
td{padding:10px 10px;border-bottom:1px solid var(--surface2)}
tr:hover td{background:var(--surface2)}
.pos{color:var(--green)}.neg{color:var(--red)}.neu{color:var(--muted)}
.tag{background:var(--surface2);border-radius:4px;padding:2px 7px;font-size:10px}
/* Setup */
.setup-box{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:28px;max-width:480px;margin:40px auto}
.setup-box h2{font-size:15px;margin-bottom:6px}
.setup-box p{color:var(--muted);font-size:12px;margin-bottom:20px;line-height:1.6}
.form-group{margin-bottom:14px}
.form-group label{display:block;font-size:11px;color:var(--muted);margin-bottom:5px;text-transform:uppercase}
.form-group input{width:100%;background:var(--bg);border:1px solid var(--border);color:var(--text);padding:9px 12px;border-radius:6px;font-family:inherit;font-size:12px}
.form-group input:focus{outline:none;border-color:var(--accent)}
.btn{background:var(--accent);color:white;border:none;padding:10px 20px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:600;width:100%;margin-top:6px}
.btn:hover{opacity:.9}
.btn.secondary{background:var(--surface2);border:1px solid var(--border);color:var(--text)}
.login-link{display:block;background:var(--green);color:white;text-align:center;padding:10px;border-radius:7px;text-decoration:none;font-weight:600;font-size:13px;margin-top:10px}
/* Research */
.search-bar{display:flex;gap:10px;margin-bottom:20px}
.search-bar input{flex:1;background:var(--surface);border:1px solid var(--border);color:var(--text);padding:10px 14px;border-radius:7px;font-family:inherit;font-size:13px}
.search-bar input:focus{outline:none;border-color:var(--accent)}
.search-bar button{background:var(--accent);color:white;border:none;padding:10px 18px;border-radius:7px;cursor:pointer;font-size:12px}
.results-list{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;margin-bottom:20px}
.result-item{padding:10px 14px;border-bottom:1px solid var(--border);cursor:pointer;display:flex;justify-content:space-between;align-items:center}
.result-item:last-child{border-bottom:none}
.result-item:hover{background:var(--surface2)}
.result-item .name{font-weight:600;font-size:12px}
.result-item .meta{color:var(--muted);font-size:11px}
.stock-panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px}
.stock-header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px}
.stock-header h2{font-size:18px;font-weight:700}
.stock-header .price{font-size:24px;font-weight:700;text-align:right}
.interval-btns{display:flex;gap:6px;margin-bottom:14px}
.interval-btn{background:var(--surface2);border:1px solid var(--border);color:var(--muted);padding:4px 12px;border-radius:5px;cursor:pointer;font-size:11px}
.interval-btn.active{background:var(--accent);color:white;border-color:var(--accent)}
#chart-container{height:300px;position:relative}
canvas{width:100%!important}
.quote-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-top:16px}
.quote-item .ql{color:var(--muted);font-size:10px;text-transform:uppercase;margin-bottom:3px}
.quote-item .qv{font-size:13px;font-weight:600}
.empty{color:var(--muted);text-align:center;padding:32px;font-size:12px}
.section-title{color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px;border-bottom:1px solid var(--border);padding-bottom:7px}
.refresh-btn{background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:5px 12px;border-radius:6px;cursor:pointer;font-size:11px}
.refresh-btn:hover{border-color:var(--accent);color:var(--accent)}
.pnl-summary{display:flex;gap:14px;margin-bottom:20px;flex-wrap:wrap}
.pnl-box{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:14px 18px;flex:1;min-width:140px}
.pnl-box .pl{color:var(--muted);font-size:10px;text-transform:uppercase;margin-bottom:4px}
.pnl-box .pv{font-size:16px;font-weight:700}

.research-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px;margin-top:20px}
.research-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:15px}
.r-field label{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;margin-bottom:6px}
.r-field textarea, .r-field input{width:100%;background:var(--bg);border:1px solid var(--border);color:var(--text);padding:10px;border-radius:6px;font-family:inherit;font-size:12px;resize:vertical}
.fundamentals-grid{display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:10px;margin-top:10px}
.f-item{background:var(--surface2);padding:10px;border-radius:6px;border:1px solid var(--border)}

.news-item{padding:8px 0;border-bottom:1px solid var(--surface2)}
.news-item:last-child{border-bottom:none}
.news-item label{font-size:10px;color:var(--muted);display:block;margin-bottom:2px}
.news-item a{color:var(--text);text-decoration:none;font-weight:600;font-size:11px}
.news-item a:hover{color:var(--accent2)}
.score-badge{display:inline-block;padding:3px 8px;border-radius:4px;font-size:10px;font-weight:600;margin-right:5px;background:var(--surface2);border:none} /* CORRECTED BORDER */
.score-pos{color:var(--green);border:1px solid var(--green)}
.score-neg{color:var(--red);border:1px solid var(--red)}
.score-neu{color:var(--yellow);border:1px solid var(--yellow)}

.research-table{width:100%;border-collapse:collapse;font-size:11px}
.research-table th{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.3px;padding:6px 8px;text-align:right;border-bottom:1px solid var(--border);white-space:nowrap}
.research-table th:first-child{text-align:left}
.research-table td{padding:6px 8px;text-align:right;border-bottom:1px solid var(--surface2);white-space:nowrap}
.research-table td:first-child{text-align:left;color:var(--text);font-weight:500}
.pros-item,.cons-item{padding:5px 0;font-size:12px;line-height:1.5;border-bottom:1px solid var(--surface2)}
.pros-item:last-child,.cons-item:last-child{border-bottom:none}
.pros-item::before{content:"+ ";color:var(--green);font-weight:700}
.cons-item::before{content:"! ";color:var(--red);font-weight:700}



/* Decision Tracking */
.decision-panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px;margin-top:15px}
.decision-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:15px}
.decision-actions{display:flex;gap:8px;margin-bottom:15px}
.decision-btn{padding:6px 14px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer;font-size:11px;font-weight:600}
.decision-btn:hover{border-color:var(--accent)}
.decision-btn.active-hold{background:#2a4a3a;border-color:var(--green);color:var(--green)}
.decision-btn.active-add{background:#2a3a5a;border-color:var(--accent2);color:var(--accent2)}
.decision-btn.active-trim{background:#4a3a2a;border-color:var(--yellow);color:var(--yellow)}
.decision-btn.active-exit{background:#4a2a2a;border-color:var(--red);color:var(--red)}
.decision-field{margin-bottom:12px}
.decision-field label{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;margin-bottom:5px;letter-spacing:.5px}
.decision-field textarea,.decision-field input{width:100%;background:var(--bg);border:1px solid var(--border);color:var(--text);padding:8px 10px;border-radius:6px;font-family:inherit;font-size:12px;resize:vertical}
.decision-field textarea{min-height:60px}
.decision-field textarea:focus,.decision-field input:focus{outline:none;border-color:var(--accent)}
.decision-save{background:var(--accent);color:white;border:none;padding:8px 16px;border-radius:6px;cursor:pointer;font-size:11px;font-weight:600;margin-top:5px}
.decision-save:hover{opacity:.9}
.decision-saved{color:var(--green);font-size:11px;margin-top:5px;display:none}

/* Long-term Outlook */
.outlook-panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px;margin-top:20px}
.outlook-verdict{text-align:center;padding:18px;margin-bottom:18px;border-radius:8px;border:2px solid var(--border)}
.outlook-verdict .verdict-label{font-size:10px;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:6px}
.outlook-verdict .verdict-text{font-size:22px;font-weight:800;letter-spacing:1px}
.outlook-verdict .verdict-score{font-size:11px;color:var(--muted);margin-top:4px}
.outlook-verdict .verdict-reason{font-size:12px;color:var(--text);margin-top:8px;line-height:1.5;max-width:600px;margin-left:auto;margin-right:auto}
.outlook-section{margin-bottom:18px}
.outlook-section h4{font-size:12px;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px;display:flex;align-items:center;gap:8px}
.outlook-section h4 .score-bar{height:4px;border-radius:2px;flex:1;max-width:80px;background:var(--surface2)}
.outlook-section h4 .score-fill{height:100%;border-radius:2px}
.outlook-point{font-size:12px;line-height:1.6;padding:4px 0;border-bottom:1px solid var(--surface2);display:flex;gap:8px}
.outlook-point:last-child{border-bottom:none}
.outlook-point .bullet{min-width:16px;text-align:center}
.outlook-point .bullet.good{color:var(--green)}
.outlook-point .bullet.bad{color:var(--red)}
.outlook-point .bullet.neutral{color:var(--yellow)}
.context-notes{margin-top:12px;padding:12px;background:var(--surface2);border-radius:8px;border-left:3px solid var(--yellow)}
.context-notes .note{font-size:11px;line-height:1.5;color:var(--text);padding:3px 0}

/* AI Research */
.sentiment-gauge{display:flex;align-items:center;gap:8px;margin:8px 0}
.sentiment-bar{flex:1;height:8px;border-radius:4px;background:var(--surface2);overflow:hidden}
.sentiment-fill{height:100%;border-radius:4px;transition:width .5s}
.ai-insight-card{padding:10px 14px;background:var(--surface2);border-radius:6px;margin-bottom:8px;font-size:12px;line-height:1.6;border-left:3px solid var(--accent)}
.ai-badge{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:4px;font-size:10px;font-weight:600}
.ai-badge.bullish{background:rgba(76,175,80,.15);color:var(--green)}
.ai-badge.bearish{background:rgba(224,92,92,.15);color:var(--red)}
.ai-badge.neutral{background:rgba(107,112,144,.15);color:var(--muted)}

</style>
</head>
<body>

<div id="setup-screen" style="display:none">
  <div style="padding:24px;max-width:480px;margin:60px auto">
    <div style="text-align:center;margin-bottom:28px">
      <div style="font-size:28px;margin-bottom:8px">📈</div>
      <h1 style="color:var(--accent);font-size:20px">Upstox Dashboard</h1>
      <p style="color:var(--muted);font-size:12px;margin-top:6px">Connect your Upstox account to view portfolio &amp; research stocks</p>
    </div>
    <div class="setup-box">
      <h2>Setup API Credentials</h2>
      <p>Create an app at <a href="https://account.upstox.com/developer/apps" target="_blank" style="color:var(--accent)">account.upstox.com/developer/apps</a> and paste your credentials below.<br/><br/>
      Set the redirect URL to: <code style="color:var(--yellow)">http://localhost:7655/callback</code></p>
      <div class="form-group">
        <label>API Key (Client ID)</label>
        <input type="text" id="input-client-id" placeholder="your_api_key"/>
      </div>
      <div class="form-group">
        <label>API Secret (Client Secret)</label>
        <input type="password" id="input-client-secret" placeholder="your_api_secret"/>
      </div>
      <button class="btn" onclick="saveAndLogin()">Save &amp; Login with Upstox →</button>
    </div>
  </div>
</div>

<div id="main-screen" style="display:none">
  <header>
    <div style="font-size:18px">📈</div>
    <h1>Upstox Dashboard</h1>
    <div class="user-badge">Logged in as <span id="hdr-user">—</span></div>
    <button class="logout-btn" onclick="logout()">Logout</button>
    <a href="http://localhost:7654" style="margin-left:8px;color:var(--muted);font-size:11px;text-decoration:none">← Hermes</a>
  </header>

  <nav>
    <div class="tab active" data-tab="portfolio" onclick="switchTab('portfolio', this)">Portfolio</div>
    <div class="tab" data-tab="positions" onclick="switchTab('positions', this)">Positions</div>
    <div class="tab" data-tab="research" onclick="switchTab('research', this)">Research</div>
    <div class="tab" data-tab="decisions" onclick="switchTab('decisions', this)">Decisions</div>
  </nav>

  <main>
    <!-- PORTFOLIO TAB -->
    <div class="page active" id="tab-portfolio">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <span class="section-title" style="border:none;margin:0">Holdings</span>
        <button class="refresh-btn" onclick="loadHoldings()">↻ Refresh</button>
      </div>
      <div class="pnl-summary" id="holdings-summary"></div>
      <div id="holdings-table"><div class="empty">Loading...</div></div>
    </div>

    <!-- POSITIONS TAB -->
    <div class="page" id="tab-positions">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <span class="section-title" style="border:none;margin:0">Today's Positions</span>
        <button class="refresh-btn" onclick="loadPositions()">↻ Refresh</button>
      </div>
      <div class="pnl-summary" id="positions-summary"></div>
      <div id="positions-table"><div class="empty">Loading...</div></div>
    </div>

    <!-- RESEARCH TAB -->
    <div class="page" id="tab-research">
      <div class="search-bar">
        <input type="text" id="search-input" placeholder="Search stocks... (e.g. RELIANCE, TCS, INFY)" onkeydown="if(event.key==='Enter')searchStock()"/>
        <button onclick="searchStock()">Search</button>
      </div>
      <div id="search-results"></div>
      <div id="stock-detail" style="display:none">
        <div class="stock-panel">
          <div class="stock-header">
            <div>
              <h2 id="sd-name">—</h2>
              <div style="color:var(--muted);font-size:11px;margin-top:3px" id="sd-exchange">—</div>
            </div>
            <div style="text-align:right">
              <div class="price" id="sd-price">—</div>
              <div id="sd-change" style="font-size:12px;margin-top:2px">—</div>
            </div>
          </div>
          <div class="interval-btns">
            <button class="interval-btn active" onclick="setInterval_('1month','day')">1M</button>
            <button class="interval-btn" onclick="setInterval_('3month','day')">3M</button>
            <button class="interval-btn" onclick="setInterval_('6month','day')">6M</button>
            <button class="interval-btn" onclick="setInterval_('1year','day')">1Y</button>
            <button class="interval-btn" onclick="setInterval_('3year','week')">3Y</button>
          </div>
          <div id="chart-container">
            <canvas id="price-chart"></canvas>
          </div>
          <div class="quote-grid" id="quote-details"></div>

          
          <div class="research-grid" style="grid-template-columns:1fr 1fr; margin-top:15px">
            <div class="research-card" style="margin-top:0">
              <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Automated Scorecard</h3>
              <div id="scorecard-panel" style="display:flex;flex-wrap:wrap;gap:10px">
                <div class="empty">Scores will appear here...</div>
              </div>
            </div>
            <div class="research-card" style="margin-top:0">
              <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Recent News Headlines</h3>
              <div id="news-panel" style="max-height:220px;overflow-y:auto">
                <div class="empty">Headlines loading...</div>
              </div>
            </div>
          </div>
<!-- Company Research (Auto) -->
          <div class="research-card">
            <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Company Research</h3>
            <div id="company-about" style="color:var(--muted);font-size:12px;line-height:1.6;margin-bottom:14px"></div>
            <div id="research-ratios" class="fundamentals-grid"></div>
          </div>

          <div class="research-grid" style="grid-template-columns:1fr 1fr; margin-top:15px">
            <div class="research-card" style="margin-top:0">
              <h3 style="font-size:14px;color:var(--green);margin-bottom:10px">Pros</h3>
              <div id="research-pros"></div>
            </div>
            <div class="research-card" style="margin-top:0">
              <h3 style="font-size:14px;color:var(--red);margin-bottom:10px">Cons / Red Flags</h3>
              <div id="research-cons"></div>
            </div>
          </div>

          <div class="research-card" style="margin-top:15px">
            <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Quarterly Results</h3>
            <div id="quarterly-table" style="overflow-x:auto"></div>
          </div>

          <div class="research-grid" style="grid-template-columns:1fr 1fr; margin-top:15px">
            <div class="research-card" style="margin-top:0">
              <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Shareholding Pattern</h3>
              <div id="shareholding-table" style="overflow-x:auto"></div>
            </div>
            <div class="research-card" style="margin-top:0">
              <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Growth Metrics</h3>
              <div id="growth-panel" class="fundamentals-grid"></div>
            </div>
          </div>

          <div class="research-card" style="margin-top:15px">
            <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Peer Comparison</h3>
            <div id="peers-table" style="overflow-x:auto"></div>
          </div>

          <!-- Long-Term Outlook -->
          <div class="outlook-panel">
            <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">Long-Term Portfolio Outlook</h3>
            <div id="outlook-content"><div class="empty">Select a stock to see expert analysis...</div></div>
          </div>


          <div class="research-card" style="margin-top:15px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
              <h3 style="font-size:14px;color:var(--accent2);margin-bottom:0">Fundamentals (Top Ratios)</h3>
            </div>
            <div id="fundamentals-panel" class="fundamentals-grid">
              <div class="empty">Click a stock to load data...</div>
            </div>
          </div>

          <!-- News & Sentiment Analysis -->
          <div class="research-card" style="margin-top:20px">
            <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">📰 News & Sentiment</h3>
            <div id="sentiment-loading"><div class="empty">Loading news & sentiment...</div></div>
            <div id="sentiment-content" style="display:none">
              <div id="sentiment-summary" style="padding:12px;background:var(--surface2);border-radius:8px;margin-bottom:15px;font-size:12px;line-height:1.6"></div>
              <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:15px">
                <div class="f-item" style="min-width:100px;text-align:center">
                  <div style="color:var(--muted);font-size:10px">Overall</div>
                  <div id="sentiment-overall" style="font-weight:700;font-size:16px">—</div>
                </div>
                <div class="f-item" style="min-width:80px;text-align:center">
                  <div style="color:var(--muted);font-size:10px">Score</div>
                  <div id="sentiment-score" style="font-weight:600;font-size:14px">—</div>
                </div>
                <div class="f-item" style="min-width:80px;text-align:center">
                  <div style="color:var(--green);font-size:10px">🟢 Bullish</div>
                  <div id="sentiment-bullish" style="font-weight:600;font-size:14px">0</div>
                </div>
                <div class="f-item" style="min-width:80px;text-align:center">
                  <div style="color:var(--red);font-size:10px">🔴 Bearish</div>
                  <div id="sentiment-bearish" style="font-weight:600;font-size:14px">0</div>
                </div>
                <div class="f-item" style="min-width:80px;text-align:center">
                  <div style="color:var(--muted);font-size:10px">⚪ Neutral</div>
                  <div id="sentiment-neutral" style="font-weight:600;font-size:14px">0</div>
                </div>
              </div>
              <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Latest Headlines</div>
              <div id="sentiment-news-list" style="max-height:400px;overflow-y:auto"></div>
            </div>
          </div>

<!-- AI Analysis (Claude Sonnet) -->
          <div class="research-card" style="margin-top:15px">
            <h3 style="font-size:14px;color:var(--accent2);margin-bottom:10px">🤖 AI Analysis (Claude Sonnet)</h3>
            <div id="ai-analysis-loading"><div class="empty">Running AI analysis... (10-30s)</div></div>
            <div id="ai-analysis-content" style="display:none">
              <div id="ai-verdict-box" style="padding:14px;background:var(--surface2);border-radius:8px;margin-bottom:15px">
                <div style="font-size:10px;text-transform:uppercase;color:var(--muted);margin-bottom:4px" id="ai-verdict-label">—</div>
                <div id="ai-thesis" style="font-size:12px;line-height:1.6">—</div>
              </div>
              <div id="ai-insights-section" style="display:none;margin-bottom:15px">
                <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Key Insights</div>
                <div id="ai-insights-list"></div>
              </div>
              <div id="ai-signals-risks" style="display:none">
                <div class="research-grid" style="grid-template-columns:1fr 1fr;gap:15px">
                  <div>
                    <div style="font-size:11px;color:var(--green);text-transform:uppercase;margin-bottom:8px;letter-spacing:.5px">Bullish Signals</div>
                    <div id="ai-signals-list"></div>
                  </div>
                  <div>
                    <div style="font-size:11px;color:var(--red);text-transform:uppercase;margin-bottom:8px;letter-spacing:.5px">Risk Factors</div>
                    <div id="ai-risks-list"></div>
                  </div>
                </div>
              </div>
              <div id="ai-catalysts-section" style="display:none;margin-top:15px">
                <div style="font-size:11px;color:var(--yellow);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">⚡ Catalysts</div>
                <div id="ai-catalysts-list"></div>
              </div>
              <div id="ai-source" style="margin-top:10px;font-size:9px;color:var(--muted)"></div>
            </div>
          </div>

<!-- Decision Tracking -->
          <div class="decision-panel">
            <div class="decision-header">
              <h3 style="font-size:14px;color:var(--accent2);margin:0">Investment Decision</h3>
              <span id="decision-updated" style="font-size:10px;color:var(--muted)"></span>
            </div>
            <div class="decision-actions">
              <button class="decision-btn" data-action="Hold" onclick="setDecisionAction('Hold')">Hold</button>
              <button class="decision-btn" data-action="Add" onclick="setDecisionAction('Add')">Add</button>
              <button class="decision-btn" data-action="Trim" onclick="setDecisionAction('Trim')">Trim</button>
              <button class="decision-btn" data-action="Exit" onclick="setDecisionAction('Exit')">Exit</button>
            </div>
            <div class="decision-field">
              <label>Investment Thesis</label>
              <textarea id="decision-thesis" placeholder="Why are you invested in this stock? What's your thesis?"></textarea>
            </div>
            <div class="decision-field">
              <label>Key Triggers (comma-separated)</label>
              <input type="text" id="decision-triggers" placeholder="e.g., Q3 results, new product launch, management change"/>
            </div>
            <div class="decision-field">
              <label>Notes</label>
              <textarea id="decision-notes" placeholder="Additional notes, observations, concerns..."></textarea>
            </div>
            <button class="decision-save" onclick="saveDecision()">Save Decision</button>
            <div id="decision-saved" class="decision-saved">Saved!</div>
          </div>

</div>
          </div>

        </div>
      </div>


    <!-- DECISIONS TAB -->
    <div class="page" id="tab-decisions">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <span class="section-title" style="border:none;margin:0">Investment Decisions</span>
        <button class="refresh-btn" onclick="loadDecisionsTab()">↻ Refresh</button>
      </div>
      <div id="decisions-list"><div class="empty">Loading decisions...</div></div>
    </div>    </div>
  </main>
</div>

<script>
// ── State ──────────────────────────────────────────────────────────────────
let currentInstrument = null;
let chartCtx = null;
let chartInstance = null;

async function saveAndLogin() {
  const cid = document.getElementById('input-client-id').value.trim();
  const cs = document.getElementById('input-client-secret').value.trim();
  if (!cid || !cs) { alert('Please enter both API key and secret'); return; }
  await fetch('/api/save-credentials', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({client_id: cid, client_secret: cs})
  });
  // Redirect to Upstox OAuth
  window.location.href = `https://api.upstox.com/v2/login/authorization/dialog?client_id=${cid}&redirect_uri=http://localhost:7655/callback&response_type=code`;
}

async function logout() {
  await fetch('/api/logout', {method:'POST'});
  location.reload();
}

// ── Tabs ───────────────────────────────────────────────────────────────────
function switchTab(name, el) {
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  if (el) { el.classList.add('active'); }
  else {
    document.querySelectorAll('.tab').forEach(t=>{ 
      if(t.getAttribute('data-tab') === name) t.classList.add('active'); 
    });
  }
  const page = document.getElementById('tab-'+name);
  if (page) { page.classList.add('active'); }
  else { console.error('Tab page not found: tab-'+name); }
}

// ── Holdings ───────────────────────────────────────────────────────────────
async function loadHoldings() {
  document.getElementById('holdings-table').innerHTML = '<div class="empty">Loading...</div>';
  try {
    const data = await fetch('/api/holdings').then(r => r.json());
    if (data.error) { document.getElementById('holdings-table').innerHTML = '<div class="empty">'+data.error+'</div>'; return; }
    if (!data.length) { document.getElementById('holdings-table').innerHTML = '<div class="empty">No holdings found</div>'; return; }
    let totalPnl = 0, totalInv = 0, totalCur = 0;
    data.forEach(h => {
      const inv = (h.average_price || 0) * (h.quantity || 0);
      const cur = (h.last_price || 0) * (h.quantity || 0);
      totalInv += inv; totalCur += cur; totalPnl += (cur - inv);
    });
    const pnlPct = totalInv > 0 ? ((totalPnl / totalInv) * 100).toFixed(2) : '0.00';
    document.getElementById('holdings-summary').innerHTML = `
      <div class="pnl-box"><div class="pl">Invested</div><div class="pv">&#8377;${fmtNum(totalInv)}</div></div>
      <div class="pnl-box"><div class="pl">Current Value</div><div class="pv">&#8377;${fmtNum(totalCur)}</div></div>
      <div class="pnl-box"><div class="pl">P&L</div><div class="pv ${totalPnl>=0?'pos':'neg'}">&#8377;${fmtNum(totalPnl)} (${pnlPct}%)</div></div>`;
    let html = '<table><thead><tr><th>Stock</th><th>Qty</th><th>Avg</th><th>LTP</th><th>Invested</th><th>Current</th><th>P&L</th><th>P&L %</th></tr></thead><tbody>';
    data.forEach(h => {
      const inv = (h.average_price||0) * (h.quantity||0);
      const cur = (h.last_price||0) * (h.quantity||0);
      const pnl = cur - inv;
      const pct = inv > 0 ? ((pnl/inv)*100).toFixed(2) : '0.00';
      html += `<tr>
        <td><span style="font-weight:600">${h.tradingsymbol}</span><br><span class="tag">${h.exchange}</span>
          <div style="margin-top:4px;display:flex;gap:4px">
            <button onclick="event.stopPropagation();selectStockFromHolding('${h.tradingsymbol}','${h.exchange}')" style="background:var(--accent);color:white;border:none;padding:2px 8px;border-radius:4px;cursor:pointer;font-size:9px;font-weight:600">📊 Research</button>
          </div>
        </td>
        <td>${h.quantity}</td><td>${fmtPrice(h.average_price)}</td><td>${fmtPrice(h.last_price)}</td>
        <td>${fmtPrice(inv)}</td><td>${fmtPrice(cur)}</td>
        <td class="${pnl>=0?'pos':'neg'}">${fmtPrice(pnl)}</td>
        <td class="${pnl>=0?'pos':'neg'}">${pct}%</td></tr>`;
    });
    html += '</tbody></table>';
    document.getElementById('holdings-table').innerHTML = html;
  } catch(e) { document.getElementById('holdings-table').innerHTML = '<div class="empty">Error loading holdings</div>'; }
}

async function loadPositions() {
  document.getElementById('positions-table').innerHTML = '<div class="empty">Loading...</div>';
  try {
    const data = await fetch('/api/positions').then(r => r.json());
    if (data.error) { document.getElementById('positions-table').innerHTML = '<div class="empty">'+data.error+'</div>'; return; }
    if (!data.length) { document.getElementById('positions-table').innerHTML = '<div class="empty">No positions today</div>'; return; }
    let totalPnl = 0;
    data.forEach(p => { totalPnl += (p.pnl || 0); });
    document.getElementById('positions-summary').innerHTML = `
      <div class="pnl-box"><div class="pl">Day P&L</div><div class="pv ${totalPnl>=0?'pos':'neg'}">&#8377;${fmtNum(totalPnl)}</div></div>`;
    let html = '<table><thead><tr><th>Stock</th><th>Qty</th><th>Avg</th><th>LTP</th><th>P&L</th><th>Product</th></tr></thead><tbody>';
    data.forEach(p => {
      html += `<tr>
        <td><span style="font-weight:600">${p.tradingsymbol}</span><br><span class="tag">${p.exchange}</span></td>
        <td>${p.quantity}</td><td>${fmtPrice(p.average_price)}</td><td>${fmtPrice(p.last_price)}</td>
        <td class="${(p.pnl||0)>=0?'pos':'neg'}">${fmtPrice(p.pnl||0)}</td>
        <td><span class="tag">${p.product||'—'}</span></td></tr>`;
    });
    html += '</tbody></table>';
    document.getElementById('positions-table').innerHTML = html;
  } catch(e) { document.getElementById('positions-table').innerHTML = '<div class="empty">Error loading positions</div>'; }
}

// ── Helpers ────────────────────────────────────────────────────────────────
function fmtNum(n) { return Number(n).toLocaleString('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2}); }
function fmtPrice(n) { if(n==null) return '—'; return '&#8377;'+Number(n).toLocaleString('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2}); }

// ── Research / Search ──────────────────────────────────────────────────────
async function searchStock() {
  const q = document.getElementById('search-input').value.trim();
  if (!q) return;
  document.getElementById('search-results').innerHTML = '<div class="empty">Searching...</div>';
  try {
    const results = await fetch('/api/search?q='+encodeURIComponent(q)).then(r=>r.json());
    if (results.error) { document.getElementById('search-results').innerHTML = '<div class="empty">'+results.error+'</div>'; return; }
    if (!results.length) { document.getElementById('search-results').innerHTML = '<div class="empty">No results found</div>'; return; }
    let html = '<div class="results-list">';
    results.forEach(r => {
      html += `<div class="result-item" onclick="selectStock('${r.instrument_key}','${r.name}','${r.exchange}','${r.trading_symbol}')">
        <div><div class="name">${r.name}</div><div class="meta">${r.tradingsymbol}</div></div>
        <div class="meta">${r.exchange}</div></div>`;
    });
    html += '</div>';
    document.getElementById('search-results').innerHTML = html;
  } catch(e) { document.getElementById('search-results').innerHTML = '<div class="empty">Search failed</div>'; }
}

async function selectStockFromHolding(symbol, exchange) {
  switchTabByName('research');
  document.getElementById('search-input').value = symbol;
  // Search and auto-select first result
  document.getElementById('search-results').innerHTML = '<div class="empty">Searching...</div>';
  try {
    const results = await fetch('/api/search?q='+encodeURIComponent(symbol)).then(r=>r.json());
    if (results.error || !results.length) { 
      document.getElementById('search-results').innerHTML = '<div class="empty">No results found</div>'; 
      return; 
    }
    // Auto-select first result
    const r = results[0];
    selectStock(r.instrument_key, r.name, r.exchange, r.trading_symbol);
  } catch(e) { 
    document.getElementById('search-results').innerHTML = '<div class="empty">Search failed</div>'; 
  }
}

function switchTabByName(name) {
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  // Match tab by data-tab attribute for reliability
  const tabId = 'tab-' + name;
  document.querySelectorAll('.tab').forEach(t=>{ 
    if(t.getAttribute('data-tab') === name) t.classList.add('active'); 
  });
  const page = document.getElementById(tabId);
  if (page) page.classList.add('active');
}

let selectedInstrument = null;
let selectedTradingSymbol = null;
async function selectStock(instrumentKey, name, exchange, tradingSymbol) {
  selectedInstrument = instrumentKey;
  selectedTradingSymbol = tradingSymbol || instrumentKey;
  document.getElementById('search-results').innerHTML = '';
  document.getElementById('stock-detail').style.display = 'block';
  document.getElementById('sd-name').textContent = name || instrumentKey;
  document.getElementById('sd-exchange').textContent = exchange || '';
  // Quote
  try {
    const q = await fetch('/api/quote?symbol='+encodeURIComponent(instrumentKey)).then(r=>r.json());
    const qd = q[instrumentKey] || {};
    document.getElementById('sd-price').textContent = qd.last_price ? fmtPrice(qd.last_price) : '—';
    const chg = qd.net_change || 0;
    const chgPct = qd.last_price && qd.close_price ? (((qd.last_price - qd.close_price)/qd.close_price)*100).toFixed(2) : '';
    document.getElementById('sd-change').innerHTML = `<span class="${chg>=0?'pos':'neg'}">${chg>=0?'+':''}${chg} (${chgPct}%)</span>`;
    document.getElementById('quote-details').innerHTML = [
      ['Open', fmtPrice(qd.ohlc?.open)], ['High', fmtPrice(qd.ohlc?.high)],
      ['Low', fmtPrice(qd.ohlc?.low)], ['Close', fmtPrice(qd.ohlc?.close)],
      ['Volume', qd.volume ? qd.volume.toLocaleString('en-IN') : '—'],
      ['52W High', fmtPrice(qd.ohlc?.high_52_week)], ['52W Low', fmtPrice(qd.ohlc?.low_52_week)]
    ].map(([l,v])=>`<div class="quote-item"><div class="ql">${l}</div><div class="qv">${v}</div></div>`).join('');
  } catch(e) {}
  loadChart('1month', 'day');
  loadScorecard(selectedTradingSymbol || instrumentKey);
  loadNews(selectedTradingSymbol || instrumentKey);
  loadFundamentals(selectedTradingSymbol || instrumentKey);
  loadCompanyResearch(selectedTradingSymbol || instrumentKey);
  loadOutlook(selectedTradingSymbol || instrumentKey);
  loadSentiment(selectedTradingSymbol || instrumentKey);
  loadAIAnalysis(selectedTradingSymbol || instrumentKey);
  loadDecision(instrumentKey);
}

async function loadChart(range, interval) {
  if (!selectedInstrument) return;
  const to = new Date().toISOString().slice(0,10);
  const d = new Date();
  if (range==='1month') d.setMonth(d.getMonth()-1);
  else if (range==='3month') d.setMonth(d.getMonth()-3);
  else if (range==='6month') d.setMonth(d.getMonth()-6);
  else if (range==='1year') d.setFullYear(d.getFullYear()-1);
  else if (range==='3year') d.setFullYear(d.getFullYear()-3);
  const from = d.toISOString().slice(0,10);
  try {
    const candles = await fetch(`/api/candles?key=${encodeURIComponent(selectedInstrument)}&interval=${interval}&from=${from}&to=${to}`).then(r=>r.json());
    if (candles.error) return;
    renderChart(candles);
  } catch(e) {}
}

function setInterval_(range, interval) {
  document.querySelectorAll('.interval-btn').forEach(b=>b.classList.remove('active'));
  event.target.classList.add('active');
  loadChart(range, interval);
}

function renderChart(candles) {
  const canvas = document.getElementById('price-chart');
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.parentElement.offsetWidth;
  canvas.height = 280;
  if (chartInstance) { chartInstance = null; }
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if (!candles || !candles.length) { ctx.fillStyle='#6b7090'; ctx.fillText('No chart data',10,140); return; }
  const prices = candles.map(c => c[4]); // close
  const vols = candles.map(c => c[5] || 0);
  const minP = Math.min(...prices), maxP = Math.max(...prices);
  const range = maxP - minP || 1;
  const w = canvas.width, h = canvas.height - 40;
  // Draw
  ctx.strokeStyle = '#7c6af7'; ctx.lineWidth = 1.5; ctx.beginPath();
  prices.forEach((p,i) => {
    const x = (i/(prices.length-1))*w;
    const y = h - ((p-minP)/range)*h;
    i===0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
  });
  ctx.stroke();
  // Volume bars
  const maxVol = Math.max(...vols) || 1;
  ctx.fillStyle = 'rgba(123,106,247,0.2)';
  vols.forEach((v,i) => {
    const x = (i/vols.length)*w;
    const bw = Math.max(w/vols.length - 1, 1);
    const bh = (v/maxVol)*35;
    ctx.fillRect(x, canvas.height - bh, bw, bh);
  });
  // Labels
  ctx.fillStyle='#6b7090'; ctx.font='10px monospace';
  ctx.fillText(fmtPrice(maxP), 5, 15);
  ctx.fillText(fmtPrice(minP), 5, h - 5);
  chartInstance = true;
}

async function loadScorecard(symbol) {
  try {
    const sc = await fetch('/api/scorecard/'+encodeURIComponent(symbol)).then(r=>r.json());
    if (sc.error) { document.getElementById('scorecard-panel').innerHTML = '<div class="empty">Unavailable</div>'; return; }
    let html = '';
    for (const [k,v] of Object.entries(sc)) {
      const cls = v.includes('Improving') || v.includes('High') || v.includes('Strong') ? 'score-pos' :
                  v.includes('Declining') || v.includes('Low') || v.includes('Weak') ? 'score-neg' : 'score-neu';
      html += `<span class="score-badge ${cls}">${k}: ${v}</span>`;
    }
    document.getElementById('scorecard-panel').innerHTML = html;
  } catch(e) { document.getElementById('scorecard-panel').innerHTML = '<div class="empty">Error</div>'; }
}

async function loadNews(symbol) {
  try {
    const items = await fetch('/api/news/'+encodeURIComponent(symbol)).then(r=>r.json());
    if (items.error || !items.length) { document.getElementById('news-panel').innerHTML = '<div class="empty">No news found</div>'; return; }
    document.getElementById('news-panel').innerHTML = items.map(n =>
      `<div class="news-item"><label>${n.date||''}</label><a href="${n.link}" target="_blank">${n.title}</a></div>`
    ).join('');
  } catch(e) { document.getElementById('news-panel').innerHTML = '<div class="empty">Error loading news</div>'; }
}

async function loadFundamentals(symbol) {
  try {
    const data = await fetch('/api/fundamentals/'+encodeURIComponent(symbol)).then(r=>r.json());
    if (data.error || !data.stats || !Object.keys(data.stats).length) {
      document.getElementById('fundamentals-panel').innerHTML = '<div class="empty">No fundamentals data</div>'; return;
    }
    document.getElementById('fundamentals-panel').innerHTML = Object.entries(data.stats).map(([k,v]) =>
      `<div class="f-item"><div style="color:var(--muted);font-size:10px">${k}</div><div style="font-weight:600;font-size:12px">${v}</div></div>`
    ).join('');
  } catch(e) { document.getElementById('fundamentals-panel').innerHTML = '<div class="empty">Error</div>'; }
}

async function loadCompanyResearch(symbol) {
  // Reset panels
  document.getElementById('company-about').textContent = 'Loading research...';
  document.getElementById('research-ratios').innerHTML = '';
  document.getElementById('research-pros').innerHTML = '';
  document.getElementById('research-cons').innerHTML = '';
  document.getElementById('quarterly-table').innerHTML = '<div class="empty">Loading...</div>';
  document.getElementById('shareholding-table').innerHTML = '<div class="empty">Loading...</div>';
  document.getElementById('peers-table').innerHTML = '<div class="empty">Loading...</div>';
  document.getElementById('growth-panel').innerHTML = '<div class="empty">Loading...</div>';
  try {
    const d = await fetch('/api/company-research/'+encodeURIComponent(symbol)).then(r=>r.json());
    if (d.error) { document.getElementById('company-about').textContent = 'Could not load research: '+d.error; return; }
    // About
    document.getElementById('company-about').innerHTML = `<strong>${d.company_name||symbol}</strong><br>${d.about||'No description available.'}`;
    // Ratios
    if (d.ratios && Object.keys(d.ratios).length) {
      document.getElementById('research-ratios').innerHTML = Object.entries(d.ratios).map(([k,v]) =>
        `<div class="f-item"><div style="color:var(--muted);font-size:10px">${k}</div><div style="font-weight:600;font-size:13px">${v}</div></div>`
      ).join('');
    }
    // Pros
    if (d.pros && d.pros.length) {
      document.getElementById('research-pros').innerHTML = d.pros.map(p=>`<div class="pros-item">${p}</div>`).join('');
    } else { document.getElementById('research-pros').innerHTML = '<div class="empty">No pros listed</div>'; }
    // Cons
    if (d.cons && d.cons.length) {
      document.getElementById('research-cons').innerHTML = d.cons.map(c=>`<div class="cons-item">${c}</div>`).join('');
    } else { document.getElementById('research-cons').innerHTML = '<div class="empty">No cons listed</div>'; }
    // Quarterly
    if (d.quarterly && d.quarterly.headers && d.quarterly.headers.length && d.quarterly.rows && d.quarterly.rows.length) {
      document.getElementById('quarterly-table').innerHTML = renderResearchTable(['Metric'].concat(d.quarterly.headers), d.quarterly.rows);
    } else { document.getElementById('quarterly-table').innerHTML = '<div class="empty">No quarterly data</div>'; }
    // Shareholding
    if (d.shareholding && d.shareholding.headers && d.shareholding.headers.length && d.shareholding.rows && d.shareholding.rows.length) {
      document.getElementById('shareholding-table').innerHTML = renderResearchTable(['Holder'].concat(d.shareholding.headers), d.shareholding.rows);
    } else { document.getElementById('shareholding-table').innerHTML = '<div class="empty">No shareholding data</div>'; }
    // Growth
    if (d.growth && Object.keys(d.growth).length) {
      let html = '';
      for (const [category, periods] of Object.entries(d.growth)) {
        html += `<div class="f-item" style="margin-bottom:8px"><div style="color:var(--accent);font-size:11px;font-weight:600;margin-bottom:4px">${category}</div>`;
        for (const [period, val] of Object.entries(periods)) {
          const cls = val === '-' ? '' : (parseInt(val) >= 0 ? 'color:var(--green)' : 'color:var(--red)');
          html += `<div style="display:flex;justify-content:space-between;font-size:11px;margin:2px 0"><span style="color:var(--muted)">${period}</span><span style="${cls};font-weight:600">${val}</span></div>`;
        }
        html += '</div>';
      }
      document.getElementById('growth-panel').innerHTML = html;
    } else { document.getElementById('growth-panel').innerHTML = '<div class="empty">No growth data</div>'; }
    // Peers
    if (d.peers && d.peers.length) {
      const peerHeaders = ['Company','CMP Rs.','P/E','Mar Cap Rs.Cr.','Div Yld %','NP Qtr Rs.Cr.','Qtr Profit Var %','Sales Qtr Rs.Cr.','Qtr Sales Var %'];
      document.getElementById('peers-table').innerHTML = renderResearchTable(peerHeaders, d.peers);
    } else { document.getElementById('peers-table').innerHTML = '<div class="empty">No peer data</div>'; }
  } catch(e) { document.getElementById('company-about').textContent = 'Error loading research.'; }
}

function renderResearchTable(headers, rows) {
  let html = '<table class="research-table"><thead><tr>';
  headers.forEach(h => { html += `<th>${h}</th>`; });
  html += '</tr></thead><tbody>';
  rows.forEach(row => {
    html += '<tr>';
    row.forEach((cell, i) => { html += `<td${i===0?' style="text-align:left"':''}>${cell}</td>`; });
    html += '</tr>';
  });
  html += '</tbody></table>';
  return html;
}


// ── Long-Term Outlook ──────────────────────────────────────────────────────
async function loadOutlook(symbol) {
  document.getElementById('outlook-content').innerHTML = '<div class="empty">Analyzing...</div>';
  try {
    const d = await fetch('/api/outlook/' + encodeURIComponent(symbol)).then(r => r.json());
    if (d.error) {
      document.getElementById('outlook-content').innerHTML = '<div class="empty">Analysis unavailable: ' + d.error + '</div>';
      return;
    }
    const a = d.analysis;
    if (!a) {
      document.getElementById('outlook-content').innerHTML = '<div class="empty">No analysis data</div>';
      return;
    }

    let html = '';

    // Verdict
    const v = a.verdict;
    const vColor = v.class === 'pos' ? 'var(--green)' : v.class === 'neg' ? 'var(--red)' : 'var(--yellow)';
    html += `<div class="outlook-verdict" style="border-color:${vColor}">
      <div class="verdict-label">Expert Verdict</div>
      <div class="verdict-text" style="color:${vColor}">${v.recommendation}</div>
      <div class="verdict-score">Composite Score: ${v.score}</div>
      <div class="verdict-reason">${v.reasoning}</div>
    </div>`;

    // Helper to render section
    function renderSection(title, data, icon) {
      if (!data || !data.points || !data.points.length) return '';
      const pct = data.max > 0 ? (data.score / data.max * 100) : 0;
      const barColor = pct >= 60 ? 'var(--green)' : pct >= 40 ? 'var(--yellow)' : 'var(--red)';
      let s = `<div class="outlook-section">
        <h4>${icon} ${title}
          <span class="score-bar"><span class="score-fill" style="width:${pct}%;background:${barColor}"></span></span>
          <span style="font-size:10px;color:var(--muted)">${data.score}/${data.max}</span>
        </h4>`;
      data.points.forEach(p => {
        const isGood = /excellent|strong|good|healthy|attractive|low debt|increasing|positive|decent|aligned/i.test(p);
        const isBad = /weak|low|high debt|declining|poor|compressing|expensive|pressure|risk|reducing/i.test(p);
        const bulletClass = isGood ? 'good' : isBad ? 'bad' : 'neutral';
        const bulletChar = isGood ? '+' : isBad ? '!' : '~';
        s += `<div class="outlook-point"><span class="bullet ${bulletClass}">${bulletChar}</span><span>${p}</span></div>`;
      });
      s += '</div>';
      return s;
    }

    html += renderSection('Business Quality', a.business_quality, '🏗️');
    html += renderSection('Growth Profile', a.growth_profile, '📈');
    html += renderSection('Valuation', a.valuation, '💰');
    html += renderSection('Risk Factors', a.risks, '⚠️');

    // Context notes
    if (v.context_notes && v.context_notes.length) {
      html += '<div class="context-notes"><div style="font-size:10px;text-transform:uppercase;color:var(--muted);margin-bottom:6px;letter-spacing:.5px">⚡ Key Watchpoints</div>';
      v.context_notes.forEach(n => {
        html += `<div class="note">• ${n}</div>`;
      });
      html += '</div>';
    }

    document.getElementById('outlook-content').innerHTML = html;
  } catch(e) {
    document.getElementById('outlook-content').innerHTML = '<div class="empty">Error loading analysis</div>';
  }
}

// ── News & Sentiment ──────────────────────────────────────────────────────
async function loadSentiment(symbol) {
  const loading = document.getElementById('sentiment-loading');
  const contentEl = document.getElementById('sentiment-content');
  if (!loading || !contentEl) return;
  
  loading.style.display = 'block';
  loading.innerHTML = '<div class="empty">Loading news & analyzing sentiment with Claude... (10-20s)</div>';
  contentEl.style.display = 'none';
  
  try {
    const d = await fetch('/api/sentiment/' + encodeURIComponent(symbol)).then(r => r.json());
    if (d.error) {
      loading.innerHTML = '<div class="empty">Error: ' + d.error + '</div>';
      return;
    }
    
    loading.style.display = 'none';
    contentEl.style.display = 'block';
    
    // Summary from Claude
    const summaryEl = document.getElementById('sentiment-summary');
    if (summaryEl) summaryEl.textContent = d.summary || 'No summary available.';
    
    // Sentiment dashboard
    const sent = d.sentiment || {};
    const oEl = document.getElementById('sentiment-overall');
    if (oEl) {
      oEl.textContent = sent.overall || 'N/A';
      oEl.style.color = sent.overall === 'Bullish' ? 'var(--green)' : sent.overall === 'Bearish' ? 'var(--red)' : 'var(--yellow)';
    }
    const scEl = document.getElementById('sentiment-score');
    if (scEl) scEl.textContent = sent.score || 0;
    const bEl = document.getElementById('sentiment-bullish');
    if (bEl) bEl.textContent = sent.bullish || 0;
    const beEl = document.getElementById('sentiment-bearish');
    if (beEl) beEl.textContent = sent.bearish || 0;
    const nEl = document.getElementById('sentiment-neutral');
    if (nEl) nEl.textContent = sent.neutral || 0;
    
    // News list
    const newsList = document.getElementById('sentiment-news-list');
    if (newsList && d.news && d.news.length) {
      newsList.innerHTML = d.news.map(n => {
        const s = n.sentiment || {};
        const sLabel = s.label || 'Neutral';
        const sIcon = sLabel === 'Bullish' ? '🟢' : sLabel === 'Bearish' ? '🔴' : '⚪';
        const sCls = sLabel === 'Bullish' ? 'score-pos' : sLabel === 'Bearish' ? 'score-neg' : 'score-neu';
        return `<div class="news-item" style="display:flex;gap:8px;align-items:flex-start">
          <span style="font-size:14px;min-width:20px">${sIcon}</span>
          <div style="flex:1">
            <div style="display:flex;gap:6px;align-items:center;margin-bottom:3px">
              <span class="score-badge ${sCls}" style="font-size:9px">${sLabel}</span>
              <span style="font-size:9px;color:var(--muted)">${n.source || ''}</span>
            </div>
            <a href="${n.link}" target="_blank">${n.title}</a>
            ${n.date ? '<div style="font-size:9px;color:var(--muted);margin-top:2px">'+n.date+'</div>' : ''}
          </div>
        </div>`;
      }).join('');
    } else {
      newsList.innerHTML = '<div class="empty">No news found</div>';
    }
    
  } catch(e) {
    loading.innerHTML = '<div class="empty">Error: ' + e.message + '</div>';
  }
}

// ── AI Analysis ───────────────────────────────────────────────────────────
async function loadAIAnalysis(symbol) {
  const loading = document.getElementById('ai-analysis-loading');
  const contentEl = document.getElementById('ai-analysis-content');
  if (!loading || !contentEl) return;
  
  loading.style.display = 'block';
  loading.innerHTML = '<div class="empty">Running AI analysis with Claude... (10-30s)</div>';
  contentEl.style.display = 'none';
  
  try {
    const d = await fetch('/api/ai-research/' + encodeURIComponent(symbol)).then(r => r.json());
    if (d.error) {
      loading.innerHTML = '<div class="empty">AI analysis unavailable: ' + d.error + '</div>';
      return;
    }
    
    loading.style.display = 'none';
    contentEl.style.display = 'block';
    
    const a = d.analysis || {};
    const t = a.thesis || {};
    
    // Verdict
    const vLabel = t.label || 'NEUTRAL';
    const vColor = t.class === 'pos' ? 'var(--green)' : t.class === 'neg' ? 'var(--red)' : 'var(--yellow)';
    const vl = document.getElementById('ai-verdict-label');
    if (vl) { vl.textContent = vLabel; vl.style.color = vColor; }
    const vb = document.getElementById('ai-verdict-box');
    if (vb) vb.style.borderLeft = '3px solid ' + vColor;
    const th = document.getElementById('ai-thesis');
    if (th) th.textContent = t.text || 'No thesis generated.';
    
    // Insights
    if (a.insights && a.insights.length) {
      const is = document.getElementById('ai-insights-section');
      if (is) is.style.display = 'block';
      const il = document.getElementById('ai-insights-list');
      if (il) il.innerHTML = a.insights.map(i => '<div style="padding:6px 0;border-bottom:1px solid var(--surface2);font-size:12px;line-height:1.5">' + i + '</div>').join('');
    }
    
    // Signals & Risks
    if ((a.signals && a.signals.length) || (a.risk_factors && a.risk_factors.length)) {
      const sr = document.getElementById('ai-signals-risks');
      if (sr) sr.style.display = 'block';
      const sl = document.getElementById('ai-signals-list');
      if (sl) sl.innerHTML = (a.signals || []).map(s => '<div class="pros-item">' + s + '</div>').join('') || '<div class="empty">No signals</div>';
      const rl = document.getElementById('ai-risks-list');
      if (rl) rl.innerHTML = (a.risk_factors || []).map(r => '<div class="cons-item">' + r + '</div>').join('') || '<div class="empty">No risks</div>';
    }
    
    // Catalysts
    if (a.catalysts && a.catalysts.length) {
      const cs = document.getElementById('ai-catalysts-section');
      if (cs) cs.style.display = 'block';
      const cl = document.getElementById('ai-catalysts-list');
      if (cl) cl.innerHTML = a.catalysts.map(c => '<div style="padding:5px 0;font-size:12px;border-bottom:1px solid var(--surface2)">⚡ ' + c + '</div>').join('');
    }
    
    // Source
    const src = document.getElementById('ai-source');
    if (src && a.source) src.textContent = 'Powered by ' + a.source;
    
  } catch(e) {
    loading.innerHTML = '<div class="empty">AI analysis failed: ' + e.message + '</div>';
  }
}

// ── Decision Tracking ──────────────────────────────────────────────────────
let currentDecision = {action: '', thesis: '', triggers: '', notes: ''};

function setDecisionAction(action) {
  document.querySelectorAll('.decision-btn').forEach(b => {
    b.classList.remove('active-hold', 'active-add', 'active-trim', 'active-exit');
  });
  event.target.classList.add('active-' + action.toLowerCase());
  currentDecision.action = action;
}

async function loadDecision(symbol) {
  try {
    const d = await fetch('/api/decision/' + encodeURIComponent(symbol)).then(r => r.json());
    if (d && d.action) {
      currentDecision = d;
      document.querySelectorAll('.decision-btn').forEach(b => {
        b.classList.remove('active-hold', 'active-add', 'active-trim', 'active-exit');
        if (b.dataset.action === d.action) {
          b.classList.add('active-' + d.action.toLowerCase());
        }
      });
      document.getElementById('decision-thesis').value = d.thesis || '';
      document.getElementById('decision-triggers').value = d.triggers || '';
      document.getElementById('decision-notes').value = d.notes || '';
      if (d.updated_at) {
        const dt = new Date(d.updated_at);
        document.getElementById('decision-updated').textContent = 'Updated: ' + dt.toLocaleDateString();
      }
    } else {
      resetDecisionForm();
    }
  } catch(e) {
    resetDecisionForm();
  }
}

function resetDecisionForm() {
  currentDecision = {action: '', thesis: '', triggers: '', notes: ''};
  document.querySelectorAll('.decision-btn').forEach(b => {
    b.classList.remove('active-hold', 'active-add', 'active-trim', 'active-exit');
  });
  document.getElementById('decision-thesis').value = '';
  document.getElementById('decision-triggers').value = '';
  document.getElementById('decision-notes').value = '';
  document.getElementById('decision-updated').textContent = '';
}

async function saveDecision() {
  if (!selectedInstrument) return;
  currentDecision.thesis = document.getElementById('decision-thesis').value;
  currentDecision.triggers = document.getElementById('decision-triggers').value;
  currentDecision.notes = document.getElementById('decision-notes').value;
  
  try {
    await fetch('/api/decision/' + encodeURIComponent(selectedInstrument), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(currentDecision)
    });
    document.getElementById('decision-saved').style.display = 'block';
    setTimeout(() => {
      document.getElementById('decision-saved').style.display = 'none';
    }, 2000);
    document.getElementById('decision-updated').textContent = 'Updated: ' + new Date().toLocaleDateString();
  } catch(e) {
    alert('Failed to save decision');
  }
}

// ── Decisions Overview ─────────────────────────────────────────────────────
async function loadDecisionsOverview() {
  try {
    const decisions = await fetch('/api/decisions').then(r => r.json());
    return decisions;
  } catch(e) {
    return {};
  }
}


// ── Decisions Tab ──────────────────────────────────────────────────────────
async function loadDecisionsTab() {
  document.getElementById('decisions-list').innerHTML = '<div class="empty">Loading...</div>';
  try {
    const decisions = await fetch('/api/decisions').then(r => r.json());
    if (!Object.keys(decisions).length) {
      document.getElementById('decisions-list').innerHTML = '<div class="empty">No decisions tracked yet. Research a stock and set a decision.</div>';
      return;
    }
    
    let html = '<table><thead><tr><th>Stock</th><th>Decision</th><th>Thesis</th><th>Triggers</th><th>Updated</th></tr></thead><tbody>';
    for (const [symbol, d] of Object.entries(decisions)) {
      const actionClass = d.action === 'Hold' ? 'score-pos' : 
                         d.action === 'Add' ? 'score-neu' :
                         d.action === 'Trim' ? 'score-neg' : 'score-neg';
      const updated = d.updated_at ? new Date(d.updated_at).toLocaleDateString() : '—';
      const thesis = d.thesis ? (d.thesis.length > 60 ? d.thesis.substring(0, 60) + '...' : d.thesis) : '—';
      const triggers = d.triggers ? (d.triggers.length > 40 ? d.triggers.substring(0, 40) + '...' : d.triggers) : '—';
      
      html += `<tr onclick="viewDecisionStock('${symbol}')" style="cursor:pointer">
        <td><span style="font-weight:600">${symbol}</span></td>
        <td><span class="score-badge ${actionClass}">${d.action || '—'}</span></td>
        <td style="font-size:11px;max-width:200px;overflow:hidden;text-overflow:ellipsis">${thesis}</td>
        <td style="font-size:11px;max-width:150px;overflow:hidden;text-overflow:ellipsis">${triggers}</td>
        <td style="font-size:11px;color:var(--muted)">${updated}</td></tr>`;
    }
    html += '</tbody></table>';
    document.getElementById('decisions-list').innerHTML = html;
  } catch(e) {
    document.getElementById('decisions-list').innerHTML = '<div class="empty">Error loading decisions</div>';
  }
}

function viewDecisionStock(symbol) {
  switchTabByName('research');
  document.getElementById('search-input').value = symbol;
  searchStock();
}

// Auto-load decisions tab when switching to it
const originalSwitchTab = switchTab;
switchTab = function(name, el) {
  originalSwitchTab(name, el);
  if (name === 'decisions') {
    loadDecisionsTab();
  }
};

// ── AI Research Tab ─────────────────────────────────────────────────────────
// ── Init ───────────────────────────────────────────────────────────────────
async function init() {
  const s = await fetch('/api/status').then(r=>r.json());
  if (!s.logged_in) {
    document.getElementById('setup-screen').style.display = 'block';
    if (s.client_id) {
      document.getElementById('input-client-id').value = s.client_id;
    }
  } else {
    document.getElementById('main-screen').style.display = 'block';
    document.getElementById('hdr-user').textContent = s.user_name || s.user_id || 'User';
    loadHoldings();
    loadPositions();
  }
}

// ── Start ──────────────────────────────────────────────────────────────────
init();
</script>
</body>
</html>"""

@app.route("/favicon.ico")
def favicon():
    return "", 204

@app.route("/")
def index():
    return render_template_string(HTML)

if __name__ == "__main__":
    print("Starting Upstox Dashboard on http://localhost:7655")
    app.run(host="0.0.0.0", port=7655, debug=False)

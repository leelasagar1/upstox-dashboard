"""Upstox API client — OAuth + Portfolio + Market Data."""

import os
import json
import requests
from pathlib import Path

CREDS_FILE = Path.home() / ".hermes" / "dashboard" / "upstox_creds.json"
API_BASE = "https://api.upstox.com/v2"
HEADERS_BASE = {"Accept": "application/json", "Api-Version": "2.0"}


# ── Credentials ────────────────────────────────────────────────────────────

def load_creds():
    if CREDS_FILE.exists():
        return json.loads(CREDS_FILE.read_text())
    return {}


def save_creds(data: dict):
    existing = load_creds()
    existing.update(data)
    CREDS_FILE.write_text(json.dumps(existing, indent=2))


def get_token():
    return load_creds().get("access_token")


def auth_headers():
    token = get_token()
    if not token:
        raise ValueError("Not authenticated. Please login first.")
    return {**HEADERS_BASE, "Authorization": f"Bearer {token}"}


# ── OAuth ───────────────────────────────────────────────────────────────────

def auth_url(client_id: str, redirect_uri: str) -> str:
    return (
        f"{API_BASE}/login/authorization/dialog"
        f"?client_id={client_id}&redirect_uri={redirect_uri}&response_type=code"
    )


def exchange_token(code: str, client_id: str, client_secret: str, redirect_uri: str) -> dict:
    resp = requests.post(
        f"{API_BASE}/login/authorization/token",
        data={
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    resp.raise_for_status()
    result = resp.json()
    # Save token + user info
    save_creds({
        "access_token": result.get("access_token"),
        "extended_token": result.get("extended_token"),
        "user_id": result.get("user_id"),
        "user_name": result.get("user_name"),
        "email": result.get("email"),
        "exchanges": result.get("exchanges", []),
    })
    return result


# ── Portfolio ───────────────────────────────────────────────────────────────

def get_positions() -> list:
    r = requests.get(f"{API_BASE}/portfolio/short-term-positions", headers=auth_headers())
    r.raise_for_status()
    data = r.json()
    return data.get("data", [])


def get_holdings() -> list:
    r = requests.get(f"{API_BASE}/portfolio/long-term-holdings", headers=auth_headers())
    r.raise_for_status()
    data = r.json()
    return data.get("data", [])


def get_funds() -> dict:
    r = requests.get(f"{API_BASE}/user/get-funds-and-margin", headers=auth_headers())
    r.raise_for_status()
    return r.json().get("data", {})


# ── Market Data ─────────────────────────────────────────────────────────────

def get_full_quote(symbols: list) -> dict:
    """symbols: list of instrument keys like 'NSE_EQ|INE669E01016'"""
    sym_str = ",".join(symbols)
    r = requests.get(
        f"{API_BASE}/market-quote/quotes",
        params={"symbol": sym_str},
        headers=auth_headers(),
    )
    r.raise_for_status()
    return r.json().get("data", {})


def get_ltp(symbols: list) -> dict:
    sym_str = ",".join(symbols)
    r = requests.get(
        f"{API_BASE}/market-quote/ltp",
        params={"symbol": sym_str},
        headers=auth_headers(),
    )
    r.raise_for_status()
    return r.json().get("data", {})


def get_historical_candles(instrument_key: str, interval: str, from_date: str, to_date: str) -> list:
    """interval: 1minute, 30minute, day, week, month"""
    url = f"{API_BASE}/historical-candle/{instrument_key}/{interval}/{to_date}/{from_date}"
    r = requests.get(url, headers=HEADERS_BASE)
    r.raise_for_status()
    return r.json().get("data", {}).get("candles", [])


def search_instruments(query: str, exchange: str = "NSE_EQ") -> list:
    """Search instruments by name/symbol."""
    r = requests.get(
        "https://api.upstox.com/v2/instruments/search",
        params={"query": query, "exchange": exchange},
        headers=auth_headers(),
    )
    if r.status_code == 404:
        return []
    r.raise_for_status()
    return r.json().get("data", [])

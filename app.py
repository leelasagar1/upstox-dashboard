#!/usr/bin/env python3
"""Hermes Dashboard — local web UI for sessions, costs, and token usage."""

import sqlite3
import json
import os
from datetime import datetime
from flask import Flask, jsonify, render_template_string

DB_PATH = os.path.expanduser("~/.hermes/state.db")

app = Flask(__name__)


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def fmt_ts(ts):
    if not ts:
        return ""
    try:
        return datetime.fromtimestamp(float(ts)).strftime("%Y-%m-%d %H:%M")
    except Exception:
        return str(ts)


HTML = """
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Hermes Dashboard</title>
  <style>
    :root {
      --bg: #0f1117;
      --surface: #1a1d27;
      --border: #2a2d3e;
      --accent: #7c6af7;
      --accent2: #4fc3f7;
      --green: #4caf87;
      --yellow: #f0c040;
      --red: #e05c5c;
      --text: #e2e4f0;
      --muted: #6b7090;
      --radius: 10px;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: var(--bg); color: var(--text); font-family: 'SF Mono', 'Fira Code', monospace; font-size: 13px; min-height: 100vh; }
    header { background: var(--surface); border-bottom: 1px solid var(--border); padding: 16px 28px; display: flex; align-items: center; gap: 12px; }
    header h1 { font-size: 18px; font-weight: 700; color: var(--accent); letter-spacing: 1px; }
    header span { color: var(--muted); font-size: 11px; }
    .pill { background: var(--accent); color: white; padding: 2px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; }
    main { padding: 24px 28px; max-width: 1400px; margin: 0 auto; }
    .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin-bottom: 28px; }
    .stat-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px 20px; }
    .stat-card .label { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px; }
    .stat-card .value { font-size: 22px; font-weight: 700; color: var(--accent2); }
    .stat-card .sub { color: var(--muted); font-size: 11px; margin-top: 4px; }
    section { margin-bottom: 32px; }
    section h2 { font-size: 14px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px; border-bottom: 1px solid var(--border); padding-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; }
    th { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--border); }
    td { padding: 10px 12px; border-bottom: 1px solid #1e2130; vertical-align: middle; }
    tr:hover td { background: #1e2234; }
    .model-tag { background: #23263a; color: var(--accent); border-radius: 5px; padding: 2px 8px; font-size: 11px; }
    .cost { color: var(--green); font-weight: 600; }
    .tokens { color: var(--accent2); }
    .title-cell { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ts { color: var(--muted); font-size: 11px; }
    .bar-wrap { background: #1e2130; border-radius: 4px; height: 6px; width: 100%; min-width: 80px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 4px; background: linear-gradient(90deg, var(--accent), var(--accent2)); }
    .chart-area { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 20px; }
    canvas { width: 100% !important; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
    @media (max-width: 900px) { .two-col { grid-template-columns: 1fr; } }
    .refresh-btn { margin-left: auto; background: var(--border); border: 1px solid var(--muted); color: var(--text); padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 12px; }
    .refresh-btn:hover { background: var(--accent); border-color: var(--accent); }
    .empty { color: var(--muted); text-align: center; padding: 24px; }
    .source-tag { font-size: 10px; color: var(--muted); border: 1px solid var(--border); border-radius: 4px; padding: 1px 6px; }
  </style>
</head>
<body>
<header>
  <h1>⚡ Hermes</h1>
  <span>Local Dashboard</span>
  <span class="pill">v1.0</span>
  <button class="refresh-btn" onclick="location.reload()">↻ Refresh</button>
</header>
<main id="app">
  <div class="empty">Loading...</div>
</main>

<script>
async function load() {
  const r = await fetch('/api/data');
  const d = await r.json();
  render(d);
}

function fmtNum(n) {
  if (n == null) return '—';
  if (n >= 1e6) return (n/1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n/1e3).toFixed(1) + 'K';
  return n.toString();
}

function fmtCost(c) {
  if (c == null || c === 0) return '$0.00';
  if (c < 0.01) return '$' + c.toFixed(5);
  return '$' + c.toFixed(4);
}

function render(d) {
  const stats = d.stats;
  const sessions = d.sessions;
  const byModel = d.by_model;
  const daily = d.daily;

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="label">Total Sessions</div>
        <div class="value">${stats.total_sessions}</div>
        <div class="sub">all time</div>
      </div>
      <div class="stat-card">
        <div class="label">Total Cost</div>
        <div class="value" style="color:var(--green)">${fmtCost(stats.total_cost)}</div>
        <div class="sub">estimated USD</div>
      </div>
      <div class="stat-card">
        <div class="label">Input Tokens</div>
        <div class="value">${fmtNum(stats.total_input)}</div>
        <div class="sub">all sessions</div>
      </div>
      <div class="stat-card">
        <div class="label">Output Tokens</div>
        <div class="value">${fmtNum(stats.total_output)}</div>
        <div class="sub">all sessions</div>
      </div>
      <div class="stat-card">
        <div class="label">Cache Read</div>
        <div class="value" style="color:var(--yellow)">${fmtNum(stats.total_cache_read)}</div>
        <div class="sub">tokens saved</div>
      </div>
      <div class="stat-card">
        <div class="label">Tool Calls</div>
        <div class="value">${fmtNum(stats.total_tool_calls)}</div>
        <div class="sub">all sessions</div>
      </div>
    </div>

    <div class="two-col">
      <section>
        <h2>Cost by Model</h2>
        <div class="chart-area">
          ${byModel.length === 0 ? '<div class="empty">No data</div>' : byModel.map(m => {
            const pct = stats.total_cost > 0 ? (m.cost / stats.total_cost * 100) : 0;
            return `
            <div style="margin-bottom:14px">
              <div style="display:flex;justify-content:space-between;margin-bottom:5px">
                <span class="model-tag">${m.model || 'unknown'}</span>
                <span class="cost">${fmtCost(m.cost)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <div class="bar-wrap" style="flex:1"><div class="bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
                <span style="color:var(--muted);font-size:11px;width:36px;text-align:right">${pct.toFixed(0)}%</span>
              </div>
              <div style="color:var(--muted);font-size:11px;margin-top:3px">${m.sessions} sessions · ${fmtNum(m.input_tokens)} in / ${fmtNum(m.output_tokens)} out</div>
            </div>`;
          }).join('')}
        </div>
      </section>

      <section>
        <h2>Daily Activity (last 7 days)</h2>
        <div class="chart-area">
          ${daily.length === 0 ? '<div class="empty">No data</div>' : (() => {
            const maxSessions = Math.max(...daily.map(d => d.sessions), 1);
            return daily.map(day => {
              const pct = (day.sessions / maxSessions * 100).toFixed(1);
              return `
              <div style="margin-bottom:10px">
                <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                  <span style="color:var(--muted);font-size:11px">${day.date}</span>
                  <span style="font-size:11px">${day.sessions} sessions · ${fmtCost(day.cost)}</span>
                </div>
                <div class="bar-wrap"><div class="bar-fill" style="width:${pct}%;background:linear-gradient(90deg,var(--green),var(--accent2))"></div></div>
              </div>`;
            }).join('');
          })()}
        </div>
      </section>
    </div>

    <section>
      <h2>Recent Sessions</h2>
      ${sessions.length === 0 ? '<div class="empty">No sessions found</div>' : `
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Title</th>
            <th>Model</th>
            <th>Source</th>
            <th>Msgs</th>
            <th>Tools</th>
            <th>Input</th>
            <th>Output</th>
            <th>Cache Read</th>
            <th>Cost</th>
          </tr>
        </thead>
        <tbody>
          ${sessions.map(s => `
          <tr>
            <td class="ts">${s.started_at}</td>
            <td class="title-cell" title="${s.title || ''}">${s.title || '<span style="color:var(--muted)">untitled</span>'}</td>
            <td><span class="model-tag">${(s.model || 'unknown').split('/').pop()}</span></td>
            <td><span class="source-tag">${s.source || '?'}</span></td>
            <td>${s.message_count || 0}</td>
            <td>${s.tool_call_count || 0}</td>
            <td class="tokens">${fmtNum(s.input_tokens)}</td>
            <td class="tokens">${fmtNum(s.output_tokens)}</td>
            <td style="color:var(--yellow)">${fmtNum(s.cache_read_tokens)}</td>
            <td class="cost">${fmtCost(s.estimated_cost_usd)}</td>
          </tr>`).join('')}
        </tbody>
      </table>`}
    </section>
  `;
}

load();
</script>
</body>
</html>
"""


@app.route("/")
def index():
    return render_template_string(HTML)


@app.route("/api/data")
def api_data():
    db = get_db()

    # Overall stats
    stats_row = db.execute("""
        SELECT
            COUNT(*) as total_sessions,
            COALESCE(SUM(estimated_cost_usd), 0) as total_cost,
            COALESCE(SUM(input_tokens), 0) as total_input,
            COALESCE(SUM(output_tokens), 0) as total_output,
            COALESCE(SUM(cache_read_tokens), 0) as total_cache_read,
            COALESCE(SUM(tool_call_count), 0) as total_tool_calls,
            COALESCE(SUM(message_count), 0) as total_messages
        FROM sessions
    """).fetchone()
    stats = dict(stats_row)

    # Recent sessions (last 50)
    sessions_rows = db.execute("""
        SELECT id, title, model, source, started_at, ended_at,
               message_count, tool_call_count,
               input_tokens, output_tokens, cache_read_tokens,
               estimated_cost_usd, actual_cost_usd, end_reason
        FROM sessions
        ORDER BY started_at DESC
        LIMIT 50
    """).fetchall()
    sessions = []
    for r in sessions_rows:
        row = dict(r)
        row["started_at"] = fmt_ts(row["started_at"])
        row["ended_at"] = fmt_ts(row["ended_at"])
        sessions.append(row)

    # By model
    model_rows = db.execute("""
        SELECT
            COALESCE(model, 'unknown') as model,
            COUNT(*) as sessions,
            COALESCE(SUM(estimated_cost_usd), 0) as cost,
            COALESCE(SUM(input_tokens), 0) as input_tokens,
            COALESCE(SUM(output_tokens), 0) as output_tokens
        FROM sessions
        GROUP BY model
        ORDER BY cost DESC
    """).fetchall()
    by_model = [dict(r) for r in model_rows]

    # Daily last 7 days
    daily_rows = db.execute("""
        SELECT
            date(started_at, 'unixepoch', 'localtime') as date,
            COUNT(*) as sessions,
            COALESCE(SUM(estimated_cost_usd), 0) as cost,
            COALESCE(SUM(input_tokens), 0) as input_tokens,
            COALESCE(SUM(output_tokens), 0) as output_tokens
        FROM sessions
        WHERE started_at >= strftime('%s', 'now', '-7 days')
        GROUP BY date
        ORDER BY date ASC
    """).fetchall()
    daily = [dict(r) for r in daily_rows]

    db.close()
    return jsonify(stats=stats, sessions=sessions, by_model=by_model, daily=daily)


if __name__ == "__main__":
    print("Hermes Dashboard running at http://localhost:7654")
    app.run(host="127.0.0.1", port=7654, debug=False)

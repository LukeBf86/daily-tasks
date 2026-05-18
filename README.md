# GitHub PR Review Agent

A Node.js multi-agent system that reviews open pull requests every morning and delivers a prioritized briefing to your Telegram or Slack before standup.

---

## How it works

```
08:00 Mon–Fri (cron)
      │
      ▼
┌─────────────┐     ┌──────────────┐     ┌──────────────────┐
│  Agent 1    │────▶│  Agent 2     │────▶│  Agent 3         │
│  Scout      │     │  Reviewer    │     │  Briefing        │
│             │     │              │     │                  │
│ GitHub API  │     │ Claude API   │     │ Telegram / Slack │
│ finds PRs   │     │ reviews code │     │ + Dashboard      │
└─────────────┘     └──────────────┘     └──────────────────┘
```

**Agent 1 — Scout** queries the GitHub Search API for all open, non-approved PRs in configured repos, created in the last two months.

**Agent 2 — Reviewer** downloads per-file patches for each PR and sends them to Claude (`claude-sonnet-4-6`). Returns a structured JSON review: verdict, summary, critical issues, suggestions, and per-file inline comments.

**Agent 3 — Briefing** sorts reviews by priority (critical first), then sends a notification and saves the run to disk.

---

## Requirements

- Node.js 18+
- A GitHub personal access token with `repo` and `read:org` scopes
- An Anthropic API key
- A Telegram bot token + chat ID **or** a Slack incoming webhook URL

---

## Setup

**1. Install dependencies**

```bash
npm install
```

**2. Create `.env`**

```env
# Required
GITHUB_TOKEN=ghp_...
GITHUB_USERNAME=your-github-username
GITHUB_REPOS=org/repo1,org/repo2
ANTHROPIC_API_KEY=sk-ant-...

# Notification — configure at least one
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHAT_ID=...
SLACK_WEBHOOK_URL=https://hooks.slack.com/...

# Optional
DASHBOARD_PORT=3000   # default: 3000
RUN_NOW=true          # run immediately instead of waiting for cron
```

`GITHUB_REPOS` is a comma-separated list of repositories to scan (e.g. `myorg/backend,myorg/frontend`).

If both Telegram and Slack are configured, Telegram takes priority.

**3. Run**

```bash
npm start
```

The agent schedules itself for **08:00 Monday–Friday**. Set `RUN_NOW=true` to trigger a run immediately on startup.

---

## Dashboard

A local web dashboard is available at `http://localhost:3000` (or the port set in `DASHBOARD_PORT`).

- **Home** — PR cards with verdict badge, summary, and critical issue callout. Filterable by run date.
- **PR detail** — sidebar file list + per-file inline comments panel.

Run data is persisted as JSON in `data/YYYY-MM-DD.json` and survives restarts.

---

## Notifications

**Telegram** sends a single summary message:

```
🔔 PR Review completata — 18 maggio

8 PR analizzate · 2 critiche · 5 approvate

👉 http://localhost:3000
```

**Slack** sends a rich Block Kit message with one block per PR, sorted by priority.

---

## Review output

Each PR is reviewed by Claude and produces:

```json
{
  "verdict": "REQUEST_CHANGES",
  "summary": "Auth flow is missing PKCE. Token refresh can cause a race condition.",
  "critical": ["Missing PKCE challenge in OAuth flow"],
  "suggestions": ["Consider debouncing the refresh call"],
  "files": [
    {
      "filename": "src/auth.js",
      "comments": [
        { "line": 42, "severity": "critical", "text": "No code_verifier here" }
      ]
    }
  ]
}
```

Possible verdicts: `APPROVE`, `REQUEST_CHANGES`, `COMMENT`.

---

## Configuration reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `GITHUB_TOKEN` | Yes | — | GitHub PAT with `repo` scope |
| `GITHUB_USERNAME` | Yes | — | Your GitHub username |
| `GITHUB_REPOS` | Yes | — | Comma-separated list of `org/repo` |
| `ANTHROPIC_API_KEY` | Yes | — | Anthropic API key |
| `TELEGRAM_BOT_TOKEN` | One of* | — | Telegram bot token |
| `TELEGRAM_CHAT_ID` | One of* | — | Telegram chat or user ID |
| `SLACK_WEBHOOK_URL` | One of* | — | Slack incoming webhook URL |
| `DASHBOARD_PORT` | No | `3000` | Port for the local dashboard |
| `RUN_NOW` | No | `false` | Run immediately on startup |

\* At least one notification channel must be configured.

---

## Development

**Run tests**

```bash
npm test          # single run
npm run test:watch  # watch mode
```

48 tests across Scout, Reviewer, Briefing, config, storage, and server.

**Project structure**

```
src/
  agents/
    scout.js      # GitHub search, finds open PRs
    reviewer.js   # Claude integration, per-file review
    briefing.js   # Aggregation, Slack/Telegram delivery
  views/
    dashboard.html
    pr-detail.html
  config.js       # Env var loading and validation
  index.js        # Cron scheduler and main run loop
  server.js       # Express dashboard app
  storage.js      # JSON persistence (data/)
tests/            # Vitest test suite
data/             # Run outputs (gitignored)
```

---

## Review cache

Reviewed PRs are cached in `data/review-cache.json`. The cache key is `prId:updatedAt` — if a PR hasn't changed since the last run, the stored review is reused and Claude is not called.

When a PR receives new commits or comments, GitHub updates its `updated_at` timestamp and the cache miss triggers a fresh review automatically.

Console output on a cache hit:
```
Cache hit for "feat: new payment flow" (unchanged since 2026-05-18T07:30:00Z)
```

To force a full re-review of all PRs, delete the cache file:
```bash
rm data/review-cache.json
```

---

## Cost estimate

| | |
|---|---|
| Cost per review | ~$0.01 (prompt caching enabled) |
| 10 PRs/day, all new | ~$0.10/day · ~$3/month |
| 10 PRs/day, mostly cached | ~$0.01–0.02/day |
| GitHub API | 5,000 req/hour authenticated — well within budget |

Two layers of caching are active:
- **Review cache** — skips Claude entirely for unchanged PRs across runs
- **Prompt caching** (`cache_control: ephemeral`) — reduces latency and cost when the same system prompt is reused within a session

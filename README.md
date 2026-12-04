# QORVEX AI

**BEYOND INTELLIGENCE — ONE AI. EVERY POSSIBILITY.**
Advanced agent system: **QORVEX OMNIA**.

QORVEX AI is a multilingual, multimodal-capable AI workspace built as a real, working platform — not a demo shell. It ships a Node/Express API, a React workspace UI, persistent storage, session security, a feature-status registry, and honest handling of every capability that needs an external provider.

## What works today (no credentials required)

| Area | Status |
| --- | --- |
| Accounts, sessions, RBAC, audit log | Working |
| Workspace: projects, tasks, notes, search | Working |
| Document intelligence: upload, extract, summarize, tabular profiling | Working (text formats) |
| Data analyst: CSV/TSV profiles, aggregates, filters, series | Working |
| Paper trading simulator, scenarios, education library | Working (manual pricing) |
| QORVEX OMNIA: goal planning, approval gates, execution, logs | Working (local tools) |
| Feature status dashboard, admin centre, usage/limits | Working |
| Conversation engine (QORVEX CORE) | Requires `LLM_API_KEY` |
| QORVEX SEARCH / Deep Search | Requires `SEARCH_API_KEY` |
| Live market data | Requires `MARKET_API_KEY` |
| Image/video/audio generation & understanding | Not implemented (reported as such) |
| Computer/mobile companions, OAuth integrations | Not implemented (reported as such) |

The platform **never fabricates** provider output. When a provider is not configured, endpoints return a `503` with `provider_not_configured` / `market_not_configured` and the UI shows exactly which environment variable is missing.

Full detail: [`docs/PROJECT_PLAN.md`](docs/PROJECT_PLAN.md) · [`docs/FEATURE_STATUS.md`](docs/FEATURE_STATUS.md) · [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`CHANGELOG.md`](CHANGELOG.md)

## Quick start

```bash
npm install
npm run build     # builds the React client into client/dist
npm start         # serves API + client on http://localhost:3000
```

Development with hot reload:

```bash
npm run dev          # API on :3000
npm run dev:client   # Vite dev server for the client
```

The first account that registers becomes the administrator (or set `ADMIN_EMAIL` to control this).

## Checks

```bash
npm test        # 22 API integration tests (auth, isolation, docs, finance, OMNIA, admin)
npm run typecheck
npm run build
```

## Configuration

All configuration is optional; missing values produce honest "not configured" states instead of fake data.
Copy [`.env.example`](.env.example) and fill in only what you need.

| Variable | Purpose |
| --- | --- |
| `PORT`, `HOST` | Listen address (default `0.0.0.0:3000`) |
| `SESSION_SECRET` | Cookie signing secret (auto-generated if absent — set it in production) |
| `DATA_DIR` | JSON store location (default `./data`) |
| `ADMIN_EMAIL` | Email that becomes administrator on registration |
| `LLM_API_KEY` (+ `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`) | Conversation engine (OpenAI-compatible or Anthropic) |
| `SEARCH_API_KEY` (+ `SEARCH_PROVIDER`) | QORVEX SEARCH (Tavily or Brave) |
| `MARKET_API_KEY` (+ `MARKET_PROVIDER`) | Live quotes (Finnhub or Alpha Vantage) |
| `MAX_UPLOAD_BYTES`, `COOKIE_SECURE`, `NODE_ENV` | Limits and cookie policy |

## Language

English is the default UI language; Arabic is fully supported with automatic right-to-left layout. Language and theme switch at runtime without a reload.

## Honest limitations

QORVEX AI does not execute arbitrary user code on the server, does not run native desktop/mobile companions, does not perform OAuth connections, and does not generate images, video or audio without a connected provider. See the feature dashboard for the exact status of every advertised capability.

# QORVEX AI — Project Assessment & Delivery Blueprint

## 1. Current project assessment

The repository was **empty** (a one-line README) at the start of this build. There was no
existing application, schema, dependency manifest or test suite to preserve, so the work
below is the initial implementation of the platform rather than a modification.

What exists now (verified by the automated checks described in `README.md`):

| Area | Reality |
| --- | --- |
| Runtime | One Node.js process (ESM, Node ≥ 20.19) serving a JSON API and the built SPA |
| Persistence | Durable atomic JSON snapshot in `DATA_DIR` (`server/store.js`) |
| Accounts | Email + password (scrypt), server-side sessions, roles, audit log |
| AI | Real OpenAI-compatible / Anthropic adapters; **explicit not-configured status** without a key |
| Research | Real Tavily/Brave search adapter; deterministic multi-query planner and extractive digest |
| Data | Real CSV/TSV parsing, statistics, correlations, grouping, filtering |
| Finance | Simulated portfolio engine with integer-cent accounting and sourced quotes |
| Frontend | React 19 + Vite SPA, EN/AR with RTL, dark/light themes, command bar |

Nothing in the platform fabricates model output, search results, prices or file content.
When a capability needs credentials it says so and names the variable to set.

## 2. Technical architecture

```
client/ (React 19 + Vite)
   └── fetch /api/* ──────────────┐
                                  ▼
server/app.js  ── security headers, origin guard, rate limits
   ├── routes/auth.js        accounts, sessions, recovery, export, deletion
   ├── routes/chat.js        conversations + model orchestration
   ├── routes/workspace.js   projects, tasks, notes, documents, private search
   ├── routes/research.js    quick + deep search, research history
   ├── routes/finance.js     paper trading, valuation, scenarios, lessons
   ├── routes/omnia.js       agent plans and step execution
   └── routes/system.js      capabilities, feature status, administration
         │
         ├── services/llm.js      provider adapters + prompt contract
         ├── services/search.js   search adapters + planner + digest
         ├── services/extract.js  local text extraction + summariser
         ├── services/analyst.js  statistics engine
         ├── services/finance.js  portfolio maths + optional quotes
         └── services/features.js feature-status registry (source of truth)
         │
         └── store.js (atomic JSON snapshot) ← docs/DATABASE.md for SQL schema
```

Design rules enforced in code:

1. **One source of truth for claims.** `services/features.js` maps every advertised
   capability to a status and, where relevant, to live capability detection.
2. **No simulated success.** Providers throw `PROVIDER_NOT_CONFIGURED` /
   `SearchNotConfiguredError`; routes translate that to HTTP 503 with the exact env var.
3. **Isolation first.** Every record carries `userId`; reads go through `owned()` or an
   explicit `userId` filter. There is no cross-user query path.
4. **No arbitrary code execution.** There is no shell, filesystem or eval endpoint.
5. **Money is integer cents.** All portfolio arithmetic avoids floating-point drift.

## 3. Database design

See `docs/DATABASE.md` for the full relational schema (17 collections, keys, indexes and
the Postgres migration path). The runtime store keeps the same document shape, so the
schema can be moved to SQL without changing the API.

## 4. Required external APIs (all optional)

| Capability | Provider | Variable |
| --- | --- | --- |
| Conversation, writing, analysis narration | OpenAI-compatible API **or** Anthropic | `LLM_API_KEY` |
| Live web research | Tavily **or** Brave Search | `SEARCH_API_KEY` |
| Market quotes | Finnhub **or** Alpha Vantage | `MARKET_API_KEY` |
| Password-reset email | SMTP relay | `SMTP_URL` (not implemented) |
| QORVEX CONNECT (Drive, Calendar, …) | Per-service OAuth apps | not implemented |
| Payments | Stripe-class provider | not implemented |

## 5. Required environment variables

Only two are needed for a correct, honest deployment:

- `SESSION_SECRET` — recommended in production (otherwise a random per-process secret is
  generated, which invalidates sessions on restart).
- `PORT` — provided by the platform.

Everything else is optional and gated: `LLM_API_KEY`, `LLM_PROVIDER`, `LLM_BASE_URL`,
`LLM_MODEL`, `LLM_MODELS`, `SEARCH_API_KEY`, `SEARCH_PROVIDER`, `MARKET_API_KEY`,
`MARKET_PROVIDER`, `ADMIN_EMAIL`, `ALLOW_REGISTRATION`, `DATA_DIR`, `MAX_UPLOAD_BYTES`.
See `docs/ENVIRONMENT.md`.

## 6. Development phases

| Phase | Scope | Status in this build |
| --- | --- | --- |
| 1 | Auth, workspace shell, conversation engine, history, uploads, settings, responsive UI | **Delivered** (chat needs `LLM_API_KEY`) |
| 2 | Search, deep search with citations, document analysis, vault, research history | **Delivered** (search needs `SEARCH_API_KEY`) |
| 3 | Creative studio, coding workspace, app/website builder | **Not built** — needs provider + isolated sandbox |
| 4 | OMNIA execution, approvals, integrations, desktop/mobile companions | **Partial**: deterministic planner + real internal tools |
| 5 | Business intelligence, finance education, market data, paper trading | **Finance core delivered**; business workspace pending |
| 6 | Multi-Mind, multi-agent, automation, marketplace, developer API | **Not built** |

## 7. Estimated implementation complexity

| Module | Effort | Notes |
| --- | --- | --- |
| Foundation (auth, store, security) | 1 | done |
| Conversation engine | 1 | done; provider-dependent quality |
| Research | 2 | provider cost per query; rate limiting required |
| Documents | 2 | binary formats need a converter service |
| Data analyst | 2 | done for delimited data |
| Paper trading | 2 | done; real data optional |
| App/website builder | 4 | requires isolated build sandbox + review gate |
| Multi-agent orchestration | 4 | needs job queue and cost controls |
| Native companions | 5 | outside a web deployment |

## 8. Security considerations

- scrypt password hashing with per-user salt; constant-time comparison.
- Sessions: 256-bit token, HMAC-SHA256 at rest, HttpOnly + SameSite=Lax + Secure in
  production, 14-day TTL, listable and revocable per device.
- Cross-origin state-changing requests rejected; CSP, nosniff, frame-deny, no-referrer
  leakage, restrictive Permissions-Policy.
- Fixed-window rate limits on registration, login and password recovery.
- Role separation (`user` / `admin`), audited administrative actions.
- Data export and full account deletion for the authenticated user.
- No secrets in client code; API keys stay server-side and are never returned by the API.
- Uploads are size-capped and read as text only; binary formats are refused rather than
  silently mis-parsed.
- Known gaps: no email verification, no MFA, no external WAF/metrics pipeline, and the
  JSON snapshot is single-process (see `docs/DATABASE.md` for the Postgres path).

## 9. Working implementation plan

1. ~~Foundation: config, store, security, auth, audit.~~ (done)
2. ~~Domain services: LLM, search, extraction, analyst, finance, feature registry.~~ (done)
3. ~~API routes for every delivered module.~~ (done)
4. ~~Client workspace with i18n/RTL, themes, command bar, module views.~~ (done)
5. Automated checks: `npm test` (backend integration + unit) and `npm run build`.
6. Deploy and verify registration → workspace → module use in a real browser.
7. Next: business workspace, automation engine, app builder with sandbox.

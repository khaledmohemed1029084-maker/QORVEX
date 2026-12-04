# QORVEX AI — Assessment, Architecture and Implementation Plan

This document answers the nine deliverables requested in the master specification (§40) for the code that actually exists in this repository.

---

## 1. Current project assessment

The repository started empty. It now contains a **working Phase 1 platform** plus substantial Phase 2/3/4/5 capability:

- **Backend** (`server/`): Express 5 API with a JSON store, cookie sessions, scrypt password hashing, role-based access control, audit logging, per-route rate limiting, security headers, upload validation and a feature-status registry that reports the truth about every capability.
- **Frontend** (`client/`): React 19 + Vite workspace with an application shell, 12 module views, English/Arabic i18n with RTL, light/dark themes with accent colours, a command palette, keyboard shortcuts and responsive layouts.
- **Tests** (`tests/`): 22 integration tests covering registration, login, session rules, cross-user data isolation, document extraction and profiling, paper trading (including refusal without a market provider), research provider honesty, OMNIA approval gates, admin authorisation, audit trail, security headers and data export.
- **Dependencies**: `express`, `react`, `react-dom` at runtime; Vite/TypeScript tooling for the build. No native modules, no database server required.

Verified in this environment: `npm test` → 22/22 passing; dependency scan → 0 known high/critical advisories across 117 packages.

## 2. Technical architecture

```
client/ (React 19 + Vite)                server/ (Node 20+, Express 5)
  src/App.jsx        shell, routing        index.js  → app.js (middleware, static, SPA)
  src/views/*.jsx    12 module views       routes/*.js  auth, chat, workspace, documents,
  src/i18n.js        EN/AR + RTL                       research, finance, omnia, system
  src/api.js         fetch wrapper         services/*  llm, search, extract, analyst,
  src/styles.css     design system                     finance, agent, features, capabilities
                                           lib/http.js, store.js, middleware/auth.js
```

Layers are deliberately separated: **transport** (routes) → **domain services** (pure-ish functions that are unit-testable) → **persistence** (`store.js`). Provider access is isolated in `services/llm.js`, `services/search.js` and `services/finance.js`, each of which reports `configured: false` with a reason and required env var names instead of inventing results.

The server serves the built client and the API on one port (`0.0.0.0:$PORT`), so a single container is enough.

## 3. Database design

Persistence is a JSON document store (`server/store.js`) with per-collection files under `DATA_DIR`. It exposes `insert`, `update`, `remove`, `find`, `where`, `all`, `stats` and enforces the collection allow-list in `store.js`. The schema is a set of collections with `userId` ownership:

| Collection | Key fields |
| --- | --- |
| `users` | `id, email, passwordHash, salt, role, locale, theme, accent, memoryEnabled, createdAt` |
| `sessions` | `id, userId, tokenHash, expiresAt, createdAt, ip, userAgent` |
| `conversations` / `messages` | `id, userId, title, model, provider` / `conversationId, role, content, citations, usage` |
| `projects`, `tasks`, `notes` | `id, userId, title/name, status, priority, projectId, dueAt` |
| `documents` | `id, userId, name, mime, sizeBytes, text, meta {extension, characters, words, lines, table {header, rows}}, digest {sentences, keywords}` |
| `researchRuns` | `id, userId, query, mode, status, report, sources[], provider` |
| `portfolios`, `positions`, `trades` | cash/valuation in cents, `priceSource`, `simulated: true` |
| `agentTasks` | `id, userId, goal, plan {steps[], requiresApproval}, status, approvals, log[]` |
| `auditLogs` | `id, userId, actorEmail, action, meta, ip, userAgent, createdAt` |
| `featureFlags`, `settings` | administrative controls |

Migration path: because the store is a thin interface, replacing it with PostgreSQL later means implementing the same method surface. Tables map 1:1 to the collections above, with `user_id` foreign keys and indexes on `(user_id, created_at)`.

## 4. Required external APIs

| Capability | Provider options | Status |
| --- | --- | --- |
| Conversation / reasoning | OpenAI-compatible (`LLM_API_KEY`), Anthropic | Integrated, unconfigured here |
| Web & deep research | Tavily (`TAVILY_API_KEY`) or Brave (`BRAVE_API_KEY`) | Integrated, unconfigured here |
| Market quotes | Finnhub or Alpha Vantage | Integrated, unconfigured here |
| Email delivery (password reset) | SMTP/API provider | Not integrated; reset requests are audited and reported as undelivered |
| OAuth apps (Drive, Calendar, Slack…) | Provider-specific OAuth | Not integrated |
| Image/video/audio generation | Provider-specific | Not integrated |

Every unconfigured capability returns an explicit error and appears as *Requires an external connection* in the dashboard.

## 5. Required environment variables

Names only — see `.env.example`. `PORT`, `HOST`, `DATA_DIR`, `SESSION_SECRET`, `ADMIN_EMAIL`, `LLM_API_KEY`, `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`, `SEARCH_API_KEY`, `SEARCH_PROVIDER`, `MARKET_API_KEY`, `MARKET_PROVIDER`, `MAX_UPLOAD_BYTES`, `COOKIE_SECURE`, `NODE_ENV`.

None are required to boot; each missing key only disables its own capability, visibly.

## 6. Development phases

1. **Core platform** — done: accounts, sessions, RBAC, shell UI, workspace, settings, i18n/themes, audit, admin.
2. **Research and knowledge** — done except the provider itself: research runs, source-cited reports, knowledge search; provider wiring is in place.
3. **Creative and development tools** — document/data analyst done; code-generation studio and app builder are not built (reported as such).
4. **QORVEX OMNIA** — done for local tools: planning, approval gates, execution log, cancellation; external integrations pending.
5. **Business and finance** — paper trading, scenarios, education and risk disclosure done; live data needs a provider.
6. **Ecosystem** — feature registry, admin centre, usage limits done; multi-model orchestration, plugin marketplace and developer API are future work.

## 7. Estimated implementation complexity

| Area | Complexity | Notes |
| --- | --- | --- |
| Auth, sessions, RBAC, audit | Medium | implemented, tested |
| Workspace + search | Medium | implemented, tested |
| Document extraction + analyst | Medium | implemented, tested |
| LLM orchestration | Medium | client implemented; needs credentials |
| Deep research | High | multi-step search, citation and conflict handling |
| App/website builder | Very high | sandboxed codegen + preview + deploy pipeline |
| Vision/video | Very high | provider + storage + frame pipeline |
| OMNIA companions | Very high | native apps, OS permissions, signing |
| Plugin marketplace | High | sandboxing, review workflow |

## 8. Security considerations

Implemented: scrypt password hashing with per-user salt; opaque session tokens stored hashed; `HttpOnly`/`SameSite` cookies with `Secure` in production; per-route rate limiting on auth and provider endpoints; strict security headers (CSP, frame-deny, no-sniff, referrer policy); ownership checks on every collection read (verified by cross-user isolation tests); admin-only routes with audit of denials; upload size and type validation; no secrets in client code (only public capability flags); data export and account deletion; audit log for sensitive actions.

Deliberately refused: executing arbitrary user code on the server, storing provider secrets in the browser, requesting brokerage credentials, and presenting simulated finance as real.

Remaining work before public launch: external penetration test, per-user encryption keys for document text, password-reset email delivery, CSRF tokens for state-changing forms if cross-site embedding is ever allowed, and a formal data-retention policy.

## 9. Working implementation plan (next increments)

1. Connect the conversation provider and add streaming responses + usage accounting.
2. Deep research pipeline: query decomposition → multi-source search → citation binding → report formats.
3. Coding workspace with isolated execution (container-per-run, no host access).
4. App/website builder producing inspectable, exportable project files.
5. Business intelligence module on top of the existing workspace collections.
6. OAuth integration centre with per-provider scopes, revocation and activity log.
7. Multi-model orchestration (MULTI-MIND) with explicit per-model attribution.

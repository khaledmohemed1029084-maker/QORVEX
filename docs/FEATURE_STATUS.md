# QORVEX AI — Feature Status Dashboard

Statuses follow the specification: **Working**, **Working with limitations**, **In development**, **Requires an external connection**, **Not supported**.
The same data is served live by `GET /api/system/status` and rendered in the **Feature status** view of the app.

| # | Capability | Status | Notes |
| --- | --- | --- | --- |
| 1 | Accounts, login, sessions, recovery request | Working | scrypt hashing, hashed session tokens, session list/revoke |
| 2 | Roles & administration | Working | first user or `ADMIN_EMAIL` is admin; denials audited |
| 3 | Audit log | Working | auth, account, admin and finance actions |
| 4 | Multilingual UI (EN/AR, RTL) | Working | runtime switching, no reload |
| 5 | Themes, accent colours, density | Working | light/dark + accents, persisted per user |
| 6 | QORVEX CORE conversation | Requires an external connection | set `LLM_API_KEY`; honest 503 otherwise |
| 7 | Conversation history | Working | per-user, deletable |
| 8 | QORVEX SEARCH (quick) | Requires an external connection | Tavily or Brave |
| 9 | Deep search with citations | In development | report structure + citation model exist; provider wiring pending |
| 10 | Document intelligence | Working with limitations | text formats only; PDF/DOCX rejected explicitly |
| 11 | Data analyst (CSV/TSV) | Working | profile, aggregate, filter, series |
| 12 | Workspace (projects, tasks, notes) | Working | ownership enforced |
| 13 | Private search over own data | Working | scoped to the requesting user |
| 14 | Knowledge vault | Working with limitations | saved research + documents; no embeddings yet |
| 15 | QORVEX OMNIA planning & execution | Working with limitations | local tools only; approval gates enforced |
| 16 | Paper trading simulator | Working | simulated only, manual pricing |
| 17 | Live market data | Requires an external connection | `MARKET_API_KEY` |
| 18 | Financial education library | Working | lessons, risk scenarios, disclaimers |
| 19 | Business intelligence | In development | workspace primitives in place |
| 20 | Image understanding / generation | Not supported | needs a multimodal/image provider |
| 21 | Video understanding / generation | Not supported | needs a video provider + processing pipeline |
| 22 | Speech / TTS | Not supported | needs a speech provider |
| 23 | App / website builder | In development | architecture designed; generator not implemented |
| 24 | Coding workspace with execution | Not supported | no sandbox execution on the app server |
| 25 | Automation studio | In development | OMNIA plan/approval engine is the foundation |
| 26 | OAuth integration centre | Not supported | no OAuth apps configured |
| 27 | Desktop / mobile companions | Not supported | native clients out of scope here |
| 28 | Plugin marketplace | In development | registry and permissions model drafted |
| 29 | Developer API & keys | In development | internal API only; public keys not issued |
| 30 | Subscriptions & usage limits | Working with limitations | plan limits enforced; no payment processor |

**Rule enforced throughout:** no feature claims completion it has not earned, and no provider output is ever simulated.

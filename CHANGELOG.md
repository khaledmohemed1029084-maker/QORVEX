# Changelog

All notable changes to QORVEX AI are recorded here.

## [0.1.0] — Phase 1 platform

### Added
- Express 5 API with JSON document store, cookie sessions, scrypt password hashing and hashed session tokens.
- Role-based access control, administrator centre (users, sessions, usage, audit trail, feature flags) and audited denials.
- Per-route rate limiting, security headers (CSP, frame-deny, no-sniff, referrer policy), upload size/type validation, data export and account deletion.
- React 19 + Vite workspace: application shell, command palette, keyboard shortcuts, responsive layout, 12 module views.
- English/Arabic internationalisation with automatic RTL, runtime language switching, light/dark themes and accent colours.
- QORVEX CORE conversation surface with provider abstraction and honest `provider_not_configured` responses.
- Workspace: projects, tasks with status/priority, notes and private cross-collection search.
- Document intelligence: text extraction for 30+ text formats, extractive summaries, keyword digests, tabular parsing; binary formats rejected with an explicit explanation.
- Data analyst: CSV/TSV profiling, aggregation, filtering and series endpoints.
- QORVEX SEARCH research runs with source-cited report scaffolding and provider status reporting.
- QORVEX OMNIA: goal planning, approval gates for data-changing steps, execution log, pause/cancel, per-user isolation.
- QORVEX FINANCE: paper-trading portfolios, simulated trades, valuation, scenario analysis, education library and risk disclosure; live quotes only when a market provider is configured.
- Feature-status registry (`GET /api/system/status`) and in-app dashboard that reports the real state of every capability.
- 22 integration tests covering auth, isolation, documents, finance, research honesty, OMNIA, admin security and export.

### Fixed
- Feature-status dashboard now renders human-readable status labels (Available, Limited, Requires external connection, In development, Not supported) in English and Arabic instead of raw API keys, in the stat cards, status filter and per-feature pills.
- Status counters read `summary.byStatus`, so the dashboard shows the real distribution (16 / 7 / 8 / 11 / 3) instead of zeros.
- Added the missing `features.all` copy so the status filter no longer displays a translation key.
- Dashboard capability summary uses the same translated labels rather than raw keys.

### Fixed during initial build
- Feature registry consumers read `features` from a wrapper object, causing a 500 on the status endpoint.
- Uploaded document metadata lost character/word/line counts because extraction returns them at the top level.
- Market-price trades returned a generic 400 instead of an honest `market_not_configured` 503.
- Audit writes used `auditLogs` while the admin views read `auditLog`, leaving the audit trail empty.
- Foreign `projectId` on task creation returned 400 instead of 404.

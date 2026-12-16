# MVP Roadmap and Delivery Gates

The roadmap is ordered by dependency, not by calendar estimate. Each phase should end with a runnable, testable increment.

## Phase 0 — Repository and product foundation

Deliverables:
- Monorepo and package boundaries.
- TypeScript strict mode, linting, formatting and CI.
- Vue app shell, router, Pinia, Tailwind and UI primitives.
- Design tokens, responsive layout and accessibility baseline.
- Electron main/preload/renderer bootstrap with secure defaults.
- ADRs and migration conventions.

Exit gate: Web and Electron launch; no financial features yet; CI builds both targets.

## Phase 1 — Domain and local persistence

Deliverables:
- Money/Currency value objects and exact arithmetic.
- Accounts, categories, transaction aggregate and budget domain types.
- Local repository contracts and unit-of-work boundary.
- Dexie schema/migrations.
- SQLite schema/migrations and IPC persistence adapter.
- Shared contract tests for both adapters.

Exit gate: both targets pass the same account/transaction persistence tests.

## Phase 2 — Financial workflows

Deliverables:
- Onboarding and local workspace.
- Account management and opening balances.
- Quick-add expense/income.
- Transfers and adjustments.
- Split transactions.
- Transaction list, filters, search and edit/correction flow.
- Balance calculation and financial invariant tests.

Exit gate: user can fully track local finances on both platforms with no cloud.

## Phase 3 — Budgets and dashboard

Deliverables:
- Monthly budgets and category allocations.
- Dashboard summaries.
- Cashflow and expense charts.
- Transaction drill-down from charts.
- Responsive mobile information hierarchy.

Exit gate: user can answer “where is my money?” and “how much remains?” locally.

## Phase 4 — Offline/PWA hardening

Deliverables:
- PWA manifest, service worker and app-shell caching.
- Storage persistence request and quota/error handling.
- Offline indicator and durable outbox.
- Retry/backoff and app-resume/network-restored sync triggers.
- Import/export and recovery documentation.

Exit gate: airplane-mode test passes; closing/reopening does not lose committed local operations.

## Phase 5 — Cloud identity and synchronization

Deliverables:
- Supabase Auth.
- PostgreSQL migrations and RLS.
- Atomic idempotent RPC for push batches.
- Cursor-based pull API.
- Workspace linking flow.
- Version conflict handling and sync diagnostics.
- Cross-device E2E tests.

Exit gate: same workspace converges between Web and Electron after offline edits and reconnects, without duplicates or silent loss.

## Phase 6 — Release readiness

Deliverables:
- Security review and RLS tests.
- Migration and backup/restore drills.
- macOS packaging/signing plan; notarization decision.
- PWA install/update checks across target browsers.
- Accessibility and responsive QA.
- Crash/error diagnostics that avoid financial payloads.
- User-facing limitations and data portability docs.

Exit gate: release candidate meets the acceptance checklist in `docs/quality/release-and-operations.md`.

## Delivery strategy

Prefer vertical slices over building all backend layers first. Example: implement “create expense” end-to-end locally in both adapters, then add budgets, then sync. Keep Web/Electron parity checks in CI.

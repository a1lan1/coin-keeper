# Implementation status — 0.2.0 preview

Last reviewed: 2026-11-27.

## Implemented in source

- Responsive Vue 3 + TypeScript application shell and Dashboard, Transactions, Accounts, Budgets, Analytics and Settings views.
- Shared domain package with integer minor-unit money values bounded to PostgreSQL signed `BIGINT`, account movements, category splits, transaction invariants and account balance calculations.
- Application use cases for transaction creation, account creation and monthly budget create/update.
- Web persistence using Dexie/IndexedDB and Electron persistence using SQLite in the main process.
- Local transaction/outbox atomicity for account, transaction and budget writes; backup restore queues the same supported aggregates.
- First-link account seeding acknowledges only outbox versions included in the initial account snapshot, preserving later concurrent edits.
- Outbox retry metadata, stable idempotency keys and capped exponential backoff.
- Optional Supabase email/password Auth, personal workspace linking, account/budget/transaction RPC pushes and cursor-based pull.
- Remote payload validation, conservative local-outbox conflict protection and serialized per-workspace cloud writes to preserve change-log cursor commit order. Pull cursor does not advance past a protected aggregate; the Settings panel provides an explicit whole-workspace cloud restore path after exporting a backup.
- Best-effort sync on startup, focus/visibility, online recovery, debounced local writes and manual Sync now.
- PWA manifest and app-shell/static asset caching; financial records remain in the local database.
- Versioned JSON backup validation/restore and CSV transaction export.
- Restricted Electron preload/IPC, sender validation, context isolation, sandboxing, disabled renderer Node integration, CSP and OS secure storage for Supabase auth session values. The Electron main process revalidates account, transaction, budget, backup and remote-change payloads before writing SQLite through a dependency-free validation module. Existing append-only transactions cannot be replaced by remote payloads; exact own-operation echoes are idempotent, and same-version account/budget updates must be structurally identical domain objects.
- Yarn 4.18.1 workspace configuration, scripts, lint/typecheck/test configuration and CI workflow source.
- A single canonical built-in category catalogue shared by Web and Electron.
- Product, UX, architecture, database, sync, security, contribution and manual QA documentation; ADR-007 records the cursor-ordering invariant.
- Public-repository maintenance templates and Dependabot configuration.

## Product boundary

- One local workspace per installation and one personal cloud workspace per Supabase user.
- First-time device linking restores a remote workspace only when the local workspace is default-only; otherwise it asks before replacing local data. No merge between independently created workspaces.
- Transactions are immutable in this preview. Editing/deletion/reversal is deferred until a proper correction/audit/sync workflow is designed.
- Built-in categories are seeded and read-only; custom category creation/editing and category sync are not in the current UI.
- Account and budget updates use optimistic version checks. Transactions are append-only. Restored backups create missing cloud aggregates at their preserved local version while still conflicting with existing aggregates.
- Currency support: EUR, USD, GBP, JPY, CHF, CAD, AUD. No FX rate history, converted cross-currency net position or cross-currency transfers. Credit-card/loan balances use negative signed values to represent liabilities.
- Budgets use workspace base currency, one monthly budget record per period.
- Sync failures are retained in the outbox. There is no record-level conflict-resolution UI; a protected conflict conservatively blocks cursor advancement beyond that change. The user can explicitly replace the entire local workspace with the cloud copy after exporting a backup.
- Realtime subscriptions, household sharing, recurring transactions, financial goals, CSV import, receipt attachments/OCR, bank connections, password reset UI and AI are not included.

## Verification performed in the generation environment

- `tsc --noEmit -p tsconfig.core.json` passed for domain, storage contracts and application packages after the final storage-contract update.
- The sync package passed an additional strict TypeScript check against a temporary local Supabase SDK type stub; this checks our discriminated-union and domain integration, not the real installed SDK types.
- Vitest suites cover money range boundaries, transaction invariants, account/budget optimistic versions, backup round-trips, Dexie outbox behavior and remote-sync payload/cursor validation; these suites still require the Yarn dependency install and have not been executed in this environment.
- `node --test tests/electron-validation.test.cjs` passed: 7 dependency-free IPC validation tests, including malformed dates, signed BIGINT limits, transfer balance, category split totals, archived/missing references and snapshot integrity.
- `node --check electron/main.cjs`, `electron/preload.cjs`, `electron/validation.cjs` and the desktop staging script passed at the final static checkpoint. Re-run after dependency installation and before release.
- SQLite schema DDL was executed in an in-memory SQLite database; expected tables and the monthly-budget uniqueness constraint were verified. This does not execute the PostgreSQL migrations.
- JSON manifests and desktop staging script were statically inspected. Dashboard/Accounts UI now use the `includeInNetWorth` flag consistently and display liability balances as amounts owed.
- Supabase SQL migrations were reviewed as source and static assertions checked workspace-scoped correction references, budget foreign keys/uniqueness, transfer invariants and the per-workspace change-log writer lock; they have **not** been applied to a live Supabase project or executed against PostgreSQL in this environment.

## Not verified here

The build environment does not have Yarn 4 installed and cannot reach the Yarn/npm package registry. The selected and pinned package-manager version is Yarn 4.18.1. No lockfile is fabricated. Therefore this delivery does not claim that the following have passed:

- `yarn install` and generation/commit of `yarn.lock`;
- full `vue-tsc`, ESLint, Prettier or Vitest runs against installed dependencies;
- Vite production/PWA build and browser install/offline behavior;
- Electron runtime launch, SQLite IPC integration, native module rebuild or macOS DMG packaging;
- live Supabase Auth, RLS, RPC and cross-device synchronization.

Before treating the app as a release candidate, generate and commit `yarn.lock`, run the automated quality commands, then complete `docs/quality/manual-qa.md` on both Web/PWA and macOS and against a disposable Supabase project.

## Data-safety note

This is preview software, not a certified banking/accounting product. Keep independent backups before importing/restoring data. Supabase Free does not guarantee uninterrupted service or automatic database backups. JSON backups are portable but are not encrypted by the app. Neither the preview SQLite database nor Web IndexedDB records has application-level encryption at rest; the Electron `safeStorage` integration protects only the Supabase auth session value.

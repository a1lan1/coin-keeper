# Changelog

Notable changes are documented here. This project has not yet made a stable release.

## Unreleased

### Changed
- Renamed the product, PWA/desktop metadata, window titles and brand assets to Coin Keeper.
- Added a custom coin/shield icon for the Web/PWA, favicon and macOS app, with migration of existing desktop databases.
- Hardened packaged Electron renderer trust checks so the local index file is accepted across resolved and symlinked paths.

### Compatibility
- New exports use `coin-keeper-backup`; legacy `personal-finance-backup` files remain importable.

## [0.2.0] - 2026-11-27

### Added
- Responsive Vue 3 finance workspace for Web/PWA and macOS Electron.
- Local accounts, income, expenses, transfers, split transactions, monthly budgets and basic analytics.
- Shared TypeScript domain/application packages with integer minor-unit money values and transaction invariants.
- IndexedDB/Dexie and SQLite persistence adapters with atomic outbox writes.
- Optional Supabase Auth and PostgreSQL sync path using idempotent RPC writes and cursor-based pulls.
- PWA manifest and app-shell/static asset caching.
- Versioned JSON backup/restore and CSV transaction export.
- Yarn 4 workspace configuration, quality scripts and project documentation.

### Security and integrity
- Restricted Electron preload/IPC surface, context isolation, sandbox and disabled renderer Node integration.
- Supabase RLS and server-side validation migrations.
- Guardrails against replacing local data during remote restore and against overwriting locally queued aggregates with remote changes.

### Known limitations
- Preview quality; full runtime, packaged Electron and live Supabase migration validation are still required.
- No transaction edit/delete/reversal UX, custom category sync, cross-currency transfers, household sharing or dedicated conflict resolution UI.

## 0.2.0 preview hardening — 2026-11-27

- Standardized the monorepo on Yarn 4.18.1 with the `node-modules` linker for Electron/native dependency compatibility.
- Enforced PostgreSQL signed `BIGINT` bounds at money parsing, transaction construction and backup import boundaries.
- Improved remote payload validation and documented optimistic-version semantics for restored backups.
- Added explicit net-position inclusion controls and liability balance guidance for credit-card/loan accounts.
- Expanded adapter, backup, conflict and manual QA documentation.
- Added explicit full-workspace cloud restore as a recovery path after version conflicts (with destructive confirmation).
- Tightened cloud payload parsing, cursor bounds, monthly budget conflict validation and server-side transfer leg ordering.
- Added PostgreSQL composite uniqueness required by budget-allocation foreign keys and expanded SQLite native-module unpacking for Electron packaging.
- Kept Web/PWA and macOS Electron in one public monorepo to share the domain and sync protocol.

- Added focused tests for remote sync payload parsing, PostgreSQL cursor limits and server-originated transaction invariants.
- Scoped correction references to the same workspace with a composite foreign key.
- Centralized built-in categories in one shared JSON catalogue consumed by the domain and Electron main process.
- Serialized per-workspace cloud write RPCs before change-log insertion to keep cursor order aligned with commit order.
- Added ADR-007, Dependabot configuration and a financial-data-focused pull request checklist.
- Hardened Electron IPC by validating imported workspaces, remote sync changes and metadata before SQLite writes.
- Extracted Electron main-process payload validation into a dependency-free module and added Node test-runner coverage for money bounds, account references, transfers, category splits, backup snapshots and date validation.
- Included the validation module in the isolated desktop staging package and CI syntax checks.
- Made remote transaction echoes idempotent while preventing same-ID cloud events from replacing immutable local transactions; equal-version account/budget payloads must be identical.
- Documented that local SQLite, IndexedDB and JSON backup data are not application-encrypted in this preview.

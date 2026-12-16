# Testing strategy

## Current automated suite

- Money parsing, formatting, currency exponent behavior, minor-unit arithmetic and signed PostgreSQL `BIGINT` boundaries.
- Transaction creation and invariants: expense/income signs, split totals, transfers and adjustments.
- Account balance calculation.
- Application use cases with a FinanceStorage test double.
- JSON backup round-trip, input validation, unsupported versions, size limits and financial invariant checks.
- Dexie adapter outbox atomicity metadata, optimistic version handling, backup restore create semantics and one-budget-per-month constraint (with `fake-indexeddb`).

## Adapter contract tests — required expansion

The same persistence contract suite should run against:
- Dexie/IndexedDB (fake-indexeddb in unit tests and a real-browser pass).
- Electron SQLite (temporary database in integration tests).

Verify atomicity: if aggregate or outbox insertion fails, neither is partially committed. Verify schema upgrades preserve pending outbox mutations.

## Cloud integration tests — release blockers

- RLS owner can access only their workspace.
- Non-member and anonymous clients cannot read/write another workspace.
- RPC functions validate account/category workspace ownership, currencies and aggregate invariants.
- Duplicate idempotency key returns the original result without duplicate ledger rows.
- Expected aggregate version mismatch is rejected.
- Whole-workspace cloud restore replaces local records only after explicit user confirmation.
- Transfer legs and split totals are applied atomically.
- Cursor does not advance past a failed local apply or protected aggregate conflict.

## Sync failure scenarios

- Offline create then reconnect.
- Server commits but response is lost; retry uses the same key.
- Multiple pull pages and app restart between pages.
- App closes during push and restarts.
- Auth expires while offline.
- Two devices update the same account/budget.
- Local database migration occurs with pending outbox rows.
- Malformed or future-version cloud payload is rejected without cursor advancement.

## E2E journeys

- Initialize local workspace and create the first expense.
- Create a split expense and verify category totals.
- Transfer between same-currency accounts and verify income/expense analytics are unchanged.
- Create a monthly budget and verify dashboard progress.
- Test mobile and desktop viewport sizes.
- Offline: create, close/reload, reopen, reconnect and sync.
- Link cloud and restore on a second clean device.
- Export JSON, restore it in a separate clean profile and verify record/balance parity.

## Quality gates

- TypeScript strict checks.
- ESLint and Prettier.
- Domain/application unit tests.
- Web production/PWA build.
- Electron launch and packaging smoke test on macOS.
- Supabase migration, RLS and RPC tests against a disposable project.
- Manual QA checklist in `docs/quality/manual-qa.md`.

Coverage is a diagnostic, not a substitute for invariant/failure-path testing. Financial arithmetic, account balance semantics, transfers, idempotency and RLS are release blockers.


## Sync boundary tests

`tests/sync.spec.ts` exercises the pure cloud-change parser and validator: PostgreSQL `BIGINT` string decoding, cursor range checks, aggregate type rejection, and transaction split invariants. These tests run with the normal Vitest suite. They do not replace integration tests against an isolated Supabase project.

## Electron IPC validation tests

`tests/electron-validation.test.cjs` uses Node's built-in `node:test` runner, so the main-process validation boundary can be exercised without launching Electron or loading native modules. It checks signed `BIGINT` bounds, account references, transaction leg/split invariants, archived categories/accounts, date validation and snapshot integrity. The root `yarn test` script runs these checks after Vitest.

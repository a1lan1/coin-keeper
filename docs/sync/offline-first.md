# Offline-first behavior

## Local database is the UI source

All primary screens read local storage. Dashboard, Accounts, Transactions, Budgets, Analytics and Settings do not require a cloud connection after a local workspace has been initialized.

## Atomic local write

For a new transaction, account or budget:

1. Application/domain code validates the input and constructs the aggregate.
2. The adapter opens one local database transaction.
3. The aggregate and its outbox mutation are written together.
4. The local transaction commits.
5. The store refreshes the UI from local storage.
6. A debounced local-write event requests cloud sync when a linked user is online.

If local persistence fails, the UI must not claim that the record was saved. No cloud acknowledgement is required to show a locally committed record.

## Web behavior

- Dexie stores the workspace, accounts, categories, transaction aggregates, budgets, outbox and sync metadata in IndexedDB.
- The service worker caches the app shell and static assets only. Private financial API responses are not placed in Cache Storage.
- The app requests persistent browser storage where supported, but browser data can still be cleared or evicted. Users should export regular JSON backups.
- Handle IndexedDB quota, disabled storage and browser eviction as recoverable conditions; never report success before IndexedDB commit.
- Background Sync is optional and feature-detected; correctness does not depend on it.

## Electron behavior

- SQLite is stored under the Electron application's user data directory.
- Electron main owns the SQLite connection, schema migrations and database writes.
- Renderer code uses a typed, narrow preload/IPC bridge.
- Foreign keys and WAL mode are enabled.
- Portable recovery currently uses the application's JSON backup/export flow. Do not copy an active SQLite database file as a backup while WAL is active.

## Sync triggers

Required in this preview:

- Explicit Sync now.
- After first sign-in/workspace link.
- Application startup for an already-linked user.
- App focus/visibility resume and browser `online` event.
- Debounced local write after saving an account, transaction or budget.

Platform background sync is an optimization, not a correctness dependency.

## User-facing states

- Local only — no cloud account/workspace linked.
- Offline — changes are saved on this device and will sync later.
- Syncing — a cloud sync is running.
- Synced — cloud acknowledged uploaded changes and cursor progress.
- Action required — authentication, persistent RPC or aggregate-version error.

Do not label a local record “saved to cloud” until the corresponding RPC has acknowledged it.

A restored backup queues account, transaction and budget aggregates as local intent. During first cloud linking, the account snapshot is seeded by `link_personal_workspace`; only account outbox versions included in that exact snapshot are acknowledged. Later account edits stay pending and are pushed with optimistic version checks.

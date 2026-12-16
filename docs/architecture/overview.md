# Architecture Overview

## High-level model

```mermaid
flowchart TB
  subgraph Clients
    WEB[Vue Web / PWA]
    DESKTOP[Electron + Vue Renderer]
  end
  subgraph SharedCore[Shared TypeScript Core]
    DOMAIN[Domain rules and money]
    APP[Application use cases]
    CONTRACTS[Repository and sync contracts]
  end
  subgraph Local[Local persistence]
    IDB[IndexedDB / Dexie]
    SQLITE[SQLite via Electron main process]
    OUTBOX[Transactional outbox]
  end
  subgraph Cloud[Supabase]
    AUTH[Supabase Auth]
    RPC[PostgreSQL RPC / sync API]
    PG[(PostgreSQL)]
    RLS[RLS policies]
  end
  WEB --> APP
  DESKTOP --> APP
  APP --> DOMAIN
  APP --> CONTRACTS
  CONTRACTS --> IDB
  CONTRACTS --> SQLITE
  IDB --> OUTBOX
  SQLITE --> OUTBOX
  OUTBOX --> RPC
  AUTH --> RPC
  RPC --> PG
  PG --> RLS
```

## Architectural layers

### Presentation
Vue pages, components, composables and Pinia view state. Presentation never performs financial calculations that affect persisted values and never queries Supabase directly.

### Application
Use cases such as CreateExpense, CreateTransfer, CorrectTransaction, CreateBudget and SyncWorkspace. Use cases coordinate repositories and unit-of-work boundaries.

### Domain
Money, currency, transaction rules, account balance semantics, category allocation validation, budget calculations and domain events. No Vue, Electron, Dexie, SQLite or Supabase imports.

### Persistence adapters
- Web adapter: Dexie/IndexedDB.
- Desktop adapter: SQLite accessed through Electron main process; renderer invokes narrow typed IPC methods.
- Cloud adapter: authenticated Supabase RPC and cursor endpoints.

### Synchronization
Outbox/inbox processing, idempotency, cursor tracking, retry and conflict resolution. Sync is an application service, not a Vue component concern.

## Write flow

1. Validate input in shared domain/application code.
2. Open local unit of work.
3. Persist transaction aggregate, account legs, splits and outbox event atomically.
4. Commit local transaction.
5. Update UI from local state.
6. Trigger sync opportunistically.

The app must not show a transaction as saved before the local commit succeeds. It must not wait for cloud confirmation to show a locally committed transaction.

## Cloud write flow

Push batches through a PostgreSQL function (RPC). The function validates the authenticated workspace membership, idempotency key, expected aggregate version and transaction invariants, then applies all records and appends change-log entries within one database transaction. Every change-log writer locks the workspace row before appending, so cursor allocation follows commit order for that workspace.

Do not expose a service-role key to Web or Electron clients. Do not rely on client-only validation or direct multi-table writes.

## Dependency rules

- `domain` imports only language/runtime primitives and shared types.
- `application` imports `domain` and repository interfaces.
- adapters implement interfaces and may import their DB/SDK.
- UI imports application-facing composables/services, not database SDKs.
- sync imports application contracts and adapters, not Vue components.

## Resilience

Cloud unavailable: continue local use and queue operations.  
Local persistence error/quota exceeded: do not claim success; surface actionable error and offer export/storage recovery.  
Sync partial failure: server batch is atomic; client retains unacknowledged outbox entries.  
Schema mismatch: stop sync safely and request app update/migration rather than discarding records.

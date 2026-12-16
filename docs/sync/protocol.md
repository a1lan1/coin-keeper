# Sync protocol

## Scope

The preview syncs one personal workspace per Supabase user. Supported synchronized aggregates are `account`, `transaction` and `budget`. Categories are seeded as the same stable built-in catalogue and are currently read-only in the UI. Custom category CRUD and household workspaces are not part of this version.

## Identifiers and versions

- Workspace, account, transaction, budget and leg IDs are UUIDs generated locally.
- Each installation has a client UUID stored in local metadata.
- Accounts and budgets carry monotonically increasing aggregate versions. Transactions are immutable and are created at version 1.
- Every outbox mutation receives an idempotency UUID once. The same key is reused on every retry.
- The server returns a monotonically increasing cursor from `workspace_change_log`; clients store it as a decimal string to avoid JavaScript number precision loss. Every cloud write RPC locks its workspace row before appending a change-log event. This serializes cursor allocation/commit order per workspace, preventing a client from advancing beyond an uncommitted lower cursor and missing it later.

## Local outbox

`OutboxMutation` records the aggregate type/ID, workspace ID, client ID, operation, idempotency key, payload version, expected aggregate version, payload, creation timestamp, retry count, next retry time and last error.

A client adapter must commit an aggregate and its outbox mutation in one local transaction. Local UI reads the local database and never waits for cloud acknowledgement.

`expectedVersion` is the version that was actually persisted immediately before a normal update (`null` for a new aggregate). A validated backup restore is a new cloud intent: restored account, transaction and budget aggregates are queued with `expectedVersion = null`, even when the backup carries a historical aggregate version greater than one. The server may create a missing budget at that restored version; an existing aggregate still produces a version conflict rather than being overwritten. Initial-link account seeding acknowledges only account versions covered by the exact seeded snapshot. If the user imports a backup while an unlinked device already has an existing cloud workspace, this MVP does not merge or push that backup into the existing workspace: the UI asks before replacing local data with the cloud copy. The imported backup remains available locally if the user declines; export it separately before choosing any destructive restore.

## Initial linking

1. User explicitly signs in or creates a Supabase account.
2. Client calls `list_my_workspaces`.
3. If no remote workspace exists, client calls `link_personal_workspace` with its local workspace, current account snapshot and built-in categories.
4. After the RPC succeeds, the local adapter removes only account outbox versions at or below the exact versions included in that initial snapshot. Edits made while the RPC is in flight remain queued. This prevents already-seeded account version 1 from being uploaded again as a conflicting insert.
5. If one remote workspace exists and the local installation is empty/default-only, the remote snapshot is restored automatically.
6. If one remote workspace exists and local data/outbox is present, UI asks for explicit confirmation before replacing local data. Export a backup first.
7. A missing local cloud-link marker with an existing cloud workspace is treated as ambiguous, even if workspace IDs match. The UI requires explicit confirmation before replacing local data; this avoids silently merging a restored backup or an interrupted link. More than one remote workspace is rejected with a clear error.

## Push

The sync service processes eligible outbox items in creation order, one aggregate at a time:

- `create_transaction_atomic(workspace, idempotency_key, payload)` creates the transaction, legs and category splits in one PostgreSQL transaction.
- `upsert_account_atomic(workspace, idempotency_key, expected_version, payload)` inserts or version-checks an account update.
- `upsert_budget_atomic(workspace, idempotency_key, expected_version, payload)` inserts or version-checks a monthly budget.

A mutation is removed from the local outbox only after the RPC returns success. On failure it is retained with capped exponential backoff and an error summary. Network retries reuse the original idempotency key. Mutations are ordered by creation time, with aggregate version and stable ID as deterministic tie-breakers, so rapid account/budget edits are not reordered when timestamps match.

## Pull

`pull_workspace_changes(workspace, after_cursor, limit)` returns changes ordered by server cursor. The client:

1. Parses and validates each remote record, including aggregate ID/version and financial invariants.
2. Protects aggregates that still have unacknowledged local outbox work.
3. Applies safe changes in one local transaction.
4. Persists the cursor only after local application succeeds.

If a page contains a change for an aggregate with queued local work, the client stops before that record and does not advance beyond it. This conservative policy prevents silently skipping a conflict. It can temporarily block later changes in the same workspace until the local mutation is successfully retried or otherwise resolved. A dedicated conflict-resolution screen is future work.

## Retry and conflict behavior

- Retryable failures stay in the outbox and use exponential backoff, capped at one hour.
- Authentication expiry pauses cloud work; offline local use remains available.
- A server version mismatch is not overwritten with Last Write Wins. The local payload remains recoverable and the sync panel reports a failed upload.
- Do not silently drop, regenerate or reorder failed mutations.

## Triggers

- Explicit Sync now.
- First sign-in/workspace link.
- Application startup for an already-linked user.
- App focus/visibility resume and browser `online` event.
- Debounced local write after saving an account, transaction or budget.

Background Sync API is optional and not required for correctness.

## Security

All exposed finance tables use RLS. Client writes are restricted to reviewed RPC functions. RPCs validate membership, idempotency, version, currency, account/category ownership and aggregate semantics. The service-role key is never shipped to either client.

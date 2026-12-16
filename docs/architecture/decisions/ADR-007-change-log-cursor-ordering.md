# ADR-007: Serialize workspace change-log writers

- **Status:** Accepted
- **Date:** 2026-11-27

## Context

The sync protocol uses a PostgreSQL identity cursor in `workspace_change_log`. A sequence value is allocated before the transaction commits. With concurrent writers, transaction A can allocate cursor 100, transaction B can allocate 101 and commit first, and a client can observe 101 before A's row becomes visible. If the client advances its cursor to 101, A's later commit at 100 can be missed permanently.

## Decision

Every RPC that appends a finance aggregate change acquires `SELECT ... FOR UPDATE` on its workspace row before writing the aggregate and before the change-log cursor is allocated. This serializes mutations within one workspace and aligns cursor allocation order with commit order. The account, transaction and budget write RPCs use the same lock order.

## Consequences

- A single personal workspace processes cloud writes serially. This is an acceptable trade-off for a personal finance app and keeps the cursor protocol simple.
- Different workspaces remain independent.
- A slow write transaction temporarily blocks other writes for that workspace. Keep RPC work bounded and avoid network calls inside database functions.
- Any future RPC that appends to `workspace_change_log` must acquire the same workspace-row lock before inserting its event.
- The client still applies changes and advances its cursor only after local persistence succeeds.

## Alternatives considered

- **Assume identity order equals commit order:** rejected; PostgreSQL sequences are not transactional and do not provide commit ordering.
- **Use timestamps as cursors:** rejected; timestamps can collide and transaction start/statement times do not guarantee commit order.
- **Introduce a more complex logical replication/CDC pipeline:** deferred; unnecessary for a personal finance MVP.

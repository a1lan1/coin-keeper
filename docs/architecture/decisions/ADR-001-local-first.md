# ADR-001: Local-first application architecture

- **Status:** Accepted
- **Decision:** Local persistence is the immediate source for UI reads and writes; cloud is an asynchronous synchronization target.

## Context
The app must remain useful offline and support Web/PWA and macOS. A cloud-first design would make basic tracking unavailable during outages and introduce latency into every write.

## Consequences
- Every platform needs a durable local database.
- Local write and outbox enqueue must be atomic.
- Sync becomes a first-class subsystem with migrations and conflict handling.
- Cloud downtime does not block local workflows.
- Browser storage eviction and backup UX must be handled explicitly.

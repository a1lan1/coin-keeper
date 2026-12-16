# ADR-006: Foreground sync is required; background sync is opportunistic

- **Status:** Accepted
- **Decision:** Must sync on app start, foreground/resume, successful authentication and network restoration. Background Sync may be used where supported but cannot be a correctness dependency.

## Context
Browser support and execution lifecycle for background sync vary. A PWA cannot promise a durable background worker on every platform.

## Consequences
- UI presents pending changes clearly.
- Sync worker is restartable and idempotent.
- App does not promise immediate cloud sync after it is closed.

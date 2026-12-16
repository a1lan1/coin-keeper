# ADR-003: Dexie/IndexedDB for Web and SQLite for Electron

- **Status:** Accepted
- **Decision:** Web/PWA uses IndexedDB through Dexie; Electron uses SQLite accessed through the main process.

## Context
Browser and native desktop storage have different lifecycle, quota, API and backup characteristics. One engine is not required to share a domain model.

## Consequences
- Shared persistence contracts and adapter conformance tests are mandatory.
- Dexie schema versions and SQLite migrations must evolve compatibly.
- Electron renderer must not receive database handles or unrestricted SQL access.
- Data export format is independent of either DB engine.

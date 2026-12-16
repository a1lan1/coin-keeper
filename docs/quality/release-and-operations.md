# Release and Operations

## Environments

- Local: Supabase CLI/local stack or isolated dev project; seeded test data only.
- Preview: separate Supabase project where feasible; no real user data.
- Production: separate project and secrets; migrations reviewed before deploy.

## Supabase Free limitations

As of the specification date, Free includes a 500 MB database, 1 GB storage, 50,000 MAU and 5 GB cached + 5 GB uncached egress. Low-activity projects can be paused after a week; automatic database backups are not included. Verify current quotas before launch because vendor plans can change.

Consequences:
- Free tier is acceptable for development and controlled testing.
- Do not promise always-on sync to users on a Free project.
- Keep local-first operation and export/restore usable independently.
- Schedule manual logical exports using Supabase CLI and keep an off-site copy where possible.
- Before real users rely on cloud sync as their only recovery mechanism, either adopt a plan with backups/availability or operate a separately tested backup process and communicate its limits.

## Migrations

- Commit SQL migrations.
- Use local reset/seed and test migrations in CI.
- Never edit a migration that has already been applied to a shared environment; add a new migration.
- Test with realistic existing records and pending outbox data.
- Schema changes to sync payloads must be versioned and backwards-compatible during rollout.

## Observability

Record sync counts, latency, error classes, app version and correlation IDs. Do not log financial values, transaction descriptions or full payloads. Provide a user-accessible diagnostic export with explicit redaction.

## Web release

- HTTPS required for service worker and secure storage APIs.
- Test installability, offline shell, update prompt and storage quota behavior.
- Avoid caching private API payloads in the service worker cache.

## macOS release

- Package for target architectures selected by the project.
- Code signing/notarization requirements must be decided before public distribution.
- Verify SQLite migrations and backup/restore against packaged application.
- Test auto-update separately from database migrations.

## Release checklist

- All P0 acceptance tests pass.
- RLS and IPC security tests pass.
- No service-role key or DB password in client artifacts.
- Export/restore drill succeeds.
- Offline transaction survives restart and later sync.
- Duplicate replay test succeeds.
- Transfer and adjustment invariants pass.
- Current Free-tier limitations are documented.
- Privacy/data deletion behavior is documented.

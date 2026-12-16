## Summary

Describe the behavior and motivation for this change.

## Verification

- [ ] `yarn format:check`
- [ ] `yarn lint`
- [ ] `yarn typecheck:core`
- [ ] `yarn typecheck`
- [ ] `yarn test`
- [ ] `yarn build`
- [ ] Web/PWA behavior checked when relevant
- [ ] Electron behavior checked on macOS when relevant
- [ ] Supabase migrations/RLS/RPC checked on a disposable project when relevant

## Financial data safety

- [ ] Financial invariants and failure cases are tested
- [ ] Local aggregate and outbox remain atomic
- [ ] No destructive restore/merge happens without explicit user consent
- [ ] No secrets, real financial data or personal backups are committed

## Documentation

- [ ] README/docs/changelog updated
- [ ] ADR added or updated if an architectural decision changed

# Technical References

References checked for this planning baseline on 2026-11-27. Vendor documentation and pricing can change; re-check before deployment.

## Supabase

- Pricing and quotas: https://supabase.com/pricing
- Free project pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- Free project pausing FAQ: https://supabase.com/kb/faqs/platform/free-project-pausing
- Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Database functions / RPC: https://supabase.com/docs/guides/database/functions
- Database backups: https://supabase.com/docs/guides/platform/backups
- Production checklist: https://supabase.com/docs/guides/deployment/going-into-prod

## Electron

- Security checklist: https://www.electronjs.org/docs/latest/tutorial/security
- Context isolation: https://www.electronjs.org/docs/latest/tutorial/context-isolation

## PWA and browser storage

- Vite PWA docs: https://vite-pwa-org.netlify.app/
- MDN Background Synchronization API (limited availability): https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API
- MDN Storage quotas and eviction: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria

## Design implementation notes

- Package-manager baseline: Yarn `4.18.1` with Corepack and the `node-modules` linker.
- Application dependencies are declared in the root/workspace `package.json` files. A generated `yarn.lock` is intentionally not included until a network-enabled `yarn install` can resolve and verify the full graph; commit the generated lockfile before enabling CI or publishing a reproducible release.
- Re-check package releases and vendor documentation before deployment; this reference document is an implementation baseline, not a substitute for dependency lockfile verification.

# Manual QA checklist

Use synthetic test data only. Test both a fresh install and an upgrade from the previous local DB schema when relevant.

## Web / PWA

- [ ] Fresh browser profile creates one local workspace, one default account and built-in categories.
- [ ] Dashboard, Accounts, Transactions, Budgets, Analytics and Settings load without cloud configuration.
- [ ] Create an expense; account balance decreases by the exact minor-unit amount.
- [ ] Create an income; account balance increases by the exact amount.
- [ ] Create a split expense; split amounts must sum exactly to the transaction total.
- [ ] Create a transfer; source decreases, destination increases, and income/expense analytics do not change.
- [ ] Cross-currency transfer is rejected.
- [ ] Monthly budget validates positive amounts and expense-only categories.
- [ ] Search and filters return expected transactions.
- [ ] JSON export/import preserves BigInt amounts and all local entities.
- [ ] Invalid, oversized, malformed and unsupported-version backup files are rejected without changing existing data.
- [ ] CSV export opens in spreadsheet software; cells beginning with formula prefixes are neutralized.
- [ ] Install PWA over HTTPS, close it, reopen offline and confirm app shell and data are available.
- [ ] Browser tab, PWA install prompt and installed app show the Coin Keeper name and icon.
- [ ] Create a transaction offline, reload the app and confirm it persists.
- [ ] Browser storage eviction/quota failure is handled without a false success message; user can restore from export.
- [ ] Verify layouts and touch targets at narrow mobile, tablet and desktop breakpoints.

## Electron / macOS

- [ ] `yarn desktop:dev` opens a window and SQLite initializes under the application support directory.
- [ ] Create account, expense, income, split transaction, transfer and budget.
- [ ] Restart the application and verify records and balances persist.
- [ ] Confirm renderer cannot access Node APIs, raw filesystem, arbitrary SQL or arbitrary IPC channels.
- [ ] Confirm untrusted navigation and non-HTTPS external windows are denied.
- [ ] Confirm Supabase auth session is stored via OS secure storage; signing out does not delete local finance data.
- [ ] Verify SQLite foreign keys and WAL behavior.
- [ ] Build Intel x64 DMG/ZIP on a compatible Mac; test installation and launch.
- [ ] Packaged app initializes local data without the trusted-renderer IPC error.
- [ ] Finder, Dock and About show the Coin Keeper name and the custom coin/shield icon.
- [ ] An existing Personal Finance database is migrated to Coin Keeper on first launch.
- [ ] Before distributing, sign and notarize with the intended Apple Developer account.

## Cloud sync (disposable Supabase project)

- [ ] Apply all migrations 001–003 on an empty project.
- [ ] Sign-up with confirmation enabled and disabled; verify expected UI messages.
- [ ] Sign-in, sign-out and app restart preserve expected session behavior.
- [ ] First device links one workspace; retry does not duplicate records.
- [ ] Second default-only device restores the cloud workspace.
- [ ] A device with local transactions asks before replacement; cancel leaves it untouched.
- [ ] Confirmed restore replaces local data and resets local cursor to the returned remote cursor.
- [ ] Offline transaction creates one outbox record; returning online pushes it once.
- [ ] Simulate a lost acknowledgement and retry; stable idempotency prevents duplicates.
- [ ] Simulate account/budget version mismatch; local record remains in outbox and is not overwritten by pull.
- [ ] Verify cursor does not advance past a protected conflict.
- [ ] Confirm a non-member cannot read another workspace or invoke its write RPCs.
- [ ] Confirm anon role cannot read/write finance tables.

## Release gate

A release candidate is not ready until automated checks, Web/PWA manual QA, Electron manual QA and a full cloud sync pass have been completed. Keep a test report and migration version with each release.

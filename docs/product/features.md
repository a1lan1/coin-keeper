# Feature Prioritization

## P0 — MVP launch blockers

- Local workspace and optional cloud account.
- Responsive shell and mobile navigation.
- Accounts, categories and opening balances.
- Expense, income, transfer and adjustment transactions.
- Split categories.
- Fast-add transaction flow and keyboard-friendly desktop entry.
- Transaction history, search and filters.
- Monthly category budgets.
- Dashboard and basic analytics.
- IndexedDB/Dexie Web persistence and SQLite Electron persistence.
- Transactional outbox and retryable sync.
- Supabase Auth, PostgreSQL, RLS and atomic sync RPC.
- Offline status, sync status and conflict review.
- JSON backup/restore and CSV transaction export.
- Unit, integration and E2E tests for financial invariants.

## P1 — post-MVP improvements

- Recurring rules with reminders and manual confirmation.
- Budget rollover and flexible envelopes.
- Financial goals and savings targets.
- CSV import with mapping, preview and duplicate review.
- Receipt attachments and secure object storage.
- More powerful merchant and tag analytics.
- Custom dashboard widgets.
- Optional biometric/OS-level app unlock where platform APIs permit.
- More complete currency-rate provider integration.

## P2 — longer-term possibilities

- Receipt OCR and assisted categorization.
- Bank statement parsing and Open Banking integrations where legally and technically available.
- AI summaries and spending insights (informational, not financial advice).
- Shared household budgets and multiple members.
- Investment/debt modules and richer net-worth reporting.

## MVP exclusions and rationale

- **Bank connections:** external-provider approvals, credentials, cost and legal obligations are disproportionate to MVP.
- **AI:** not required for accurate manual tracking and adds privacy/cost complexity.
- **Shared workspaces:** complicate ownership, access control, conflict handling and deletion.
- **Auto-posting recurring items:** can create false expenses; first release should use reminders/confirmation if recurring rules are later added.
- **Cross-currency transfers:** require explicit FX clearing, fees, realized gain/loss and rounding policy; defer until the single-currency ledger is proven.

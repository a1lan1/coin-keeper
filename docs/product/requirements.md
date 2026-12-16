# Product Requirements

## Personas and jobs-to-be-done

**Daily tracker:** wants to capture purchases quickly and know how much remains in each budget.  
**Planner:** wants to allocate monthly limits, compare actual spending and prepare for upcoming recurring bills.  
**Multi-device user:** wants Mac and browser data to converge without requiring a constant connection.  
**Privacy-conscious user:** wants local-only use, clear cloud opt-in, export and deletion controls.

## Primary user journeys

1. Start locally → create workspace → add account → add categories → record income/expenses.
2. Review dashboard → inspect budget → filter transactions → edit metadata or correct a financial transaction.
3. Create transfer → choose source and destination accounts → confirm amount → both balances update atomically.
4. Go offline → record multiple operations → close/reopen app → reconnect → sync without duplicates.
5. Sign in → review what will be uploaded → link workspace → synchronize with a second device.
6. Export workspace → receive versioned archive → import into a fresh installation.

## Functional requirements

### Workspace and onboarding
- Local workspace can be created without authentication.
- Workspace has a base currency, locale, timezone and preferred first day of week.
- Sign-in is required only to enable cloud synchronization.
- Linking an existing local workspace to a cloud identity requires explicit confirmation and a pre-sync backup/export checkpoint.
- MVP supports one personal workspace per local profile; schema should not block future multiple workspaces.

### Accounts
- Create, edit, archive and reorder accounts.
- Account fields: name, type, native currency, icon, color, opening balance, opening date, archived flag, include-in-net-worth flag.
- Initial account types: cash, bank, savings, credit card, loan/other liability.
- Balances are derived from opening balance plus posted account movements; cached totals are disposable projections.
- Archived accounts remain in history and cannot receive new transactions by default.

### Transactions
- Types: expense, income, transfer, adjustment.
- Expense/income require one account movement and one or more category allocations.
- Transfer requires source and destination account movements; same-currency transfer amounts must match exactly.
- Adjustment changes one account balance and requires a reason.
- Transaction fields: UUID, type, status, occurred-at timestamp/date, amount, currency, description, merchant, notes, tags, account movements, category splits, created/updated metadata, version.
- Split allocations must sum exactly to the transaction amount in its transaction currency.
- Default save is immediate locally. Network availability is not required.
- Duplicate, search, filter, sort and edit metadata are supported.
- A posted financial amount/account/currency correction is recorded as reversal plus replacement, not destructive mutation.
- Pending unsynced records may be removed locally by cancelling their queued mutation; synchronized posted records are corrected through reversal.

### Categories
- Built-in starter categories for common income and expense types.
- User can create, rename, color, icon, nest, archive and reorder categories.
- Category types distinguish expense and income.
- Categories are analytical dimensions, not balance-bearing accounts.

### Budgets
- Monthly plan in workspace base currency.
- One allocation per category per period; optional unallocated remainder shown separately.
- Actual spend derives from expense splits; transfers are excluded.
- Remaining amount and progress are calculated from budget allocation minus actual spend.
- Over-budget state is informative and non-blocking.
- MVP does not implement carryover/rollover. Data model leaves room for period-specific allocations.

### Dashboard
- Total balances grouped by currency if conversion rates are unavailable.
- Net worth shown only when supported account valuations and conversion snapshots are available.
- Current-period income, expenses and net cash flow.
- Available budget and category progress.
- Recent transactions and upcoming planned payments placeholder (recurring rules are post-MVP).
- Widgets can be rearranged/hidden after MVP; MVP uses a curated fixed layout.

### Analytics
- Income vs expenses over time.
- Expenses by category.
- Account balances and changes.
- Month-over-month comparison.
- Merchant analysis after merchant data exists.
- Every chart supports a time range and a drill-down to underlying transactions.
- Transfers excluded from income/expense analytics.

### Search and history
- Search by description/merchant/notes where indexed locally.
- Filters: date range, account, category, type, amount range, tag and sync status.
- Date-grouped transaction list with pagination/virtualization where required.

### Offline and sync
- All normal reads and financial writes use local persistence.
- Local data mutation and outbox event commit in one local DB transaction.
- Sync retries safely and uses idempotency keys.
- Cloud push uses authenticated RPC/database functions with server-side validation.
- Pull uses a stable server cursor and paginated change feed.
- Conflicts are detected using aggregate versions.
- App exposes clear offline/sync state and a manual retry action.

### Import/export and recovery
- Full versioned JSON export/import is required for MVP.
- CSV export for transactions is required for MVP.
- CSV import is post-MVP because mapping, duplicates and error review need their own UX.
- Desktop local backup/restore is required before public desktop distribution.
- Web asks for persistent storage where available and clearly explains that browser data can still be removed by the user or browser policy.

### Settings
- Appearance: light/dark/system.
- Base currency, locale, date format and week start.
- Manage accounts and categories.
- Sync status, last successful sync, pending count and retry.
- Export, import, clear local workspace and delete cloud account/data.

## Non-functional requirements

- Financial arithmetic uses exact integer minor units or exact decimal/rational conversion; never binary floating point for amounts.
- All IDs are stable UUIDs generated client-side.
- Local writes should complete without waiting for network.
- Account transfer and transaction aggregate writes are atomic locally and remotely.
- Cloud table access is protected by RLS; no service-role secret in client bundles.
- Electron renderer has no direct Node.js access and uses a narrow validated preload bridge.
- Data export is documented and tested.
- Migrations are forward-only, versioned and tested against populated databases.
- App remains usable if cloud is unavailable for days or weeks.
- UI conforms to accessible keyboard, focus, contrast and touch-target practices.

## Explicit out-of-scope requirements

Bank APIs/Open Banking, payment initiation, OCR, AI categorization/advice, investment performance/tax lots, collaborative household workspaces, automatic recurring transaction posting, automatic FX feeds, and real-time shared editing.

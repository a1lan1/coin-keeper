# Domain Model

## Core aggregates

### Workspace
Personal financial space with `id`, `name`, `baseCurrency`, `locale`, creation timestamp and schema version. Local-only workspaces have no cloud link metadata until linked.

### Account
Represents a user-visible cash, bank, savings or liability account. Stores native currency, kind, opening balance/date, icon/color, archive state and whether it contributes to net worth.

### Transaction aggregate
Contains one transaction header plus its account movements and category splits. It is the atomic unit of local persistence, cloud sync and versioning.

### Budget period
A month-specific plan and category allocations in workspace base currency. Actual spending is derived from same-currency expense splits; currencies are not converted in this preview.

## Transaction semantics

| Type | Account movements | Category splits | Reports |
|---|---|---|---|
| Expense | One negative movement on chosen account | One or more positive allocations totaling absolute amount | Expense |
| Income | One positive movement on chosen account | One or more income allocations totaling amount | Income |
| Transfer | Two movements: source negative, destination positive; equal absolute value for same currency | None | Excluded from income/expense |
| Adjustment | One signed movement with reason | None | Separate adjustment reporting |

`amountMinor` on the transaction header is a non-negative magnitude. Sign is carried by account movements. This avoids ambiguous negative transaction input while preserving signed balance deltas.

## Account balance convention

Stored `accountMovement.amountMinor` is the change in the account's contribution to the user's net worth:
- Asset account: money coming in is positive; money going out is negative.
- Liability account: an increase in debt is negative; repayment/reduction of debt is positive.

Example: a credit-card purchase of 30 EUR creates a -30 movement on the liability account; paying 100 EUR from bank to card creates -100 on bank and +100 on the credit-card liability. UI displays liability owed as an absolute amount while calculations retain the signed convention.

## Money

Use integer minor units (`bigint` in TypeScript domain code and `BIGINT` in PostgreSQL). Electron SQLite stores the same exact values as decimal `TEXT`, because the adapter serializes BigInt explicitly. Transport as decimal strings because JSON does not serialize JavaScript BigInt natively. Never use JS floating-point arithmetic for stored money.

A currency definition includes ISO code and exponent (e.g. EUR=2, JPY=0). Formatting is locale-aware and separate from arithmetic.

## Multi-currency policy

- Every account has a native currency.
- Expense/income transaction currency must match the selected account's currency in MVP.
- Same-currency transfers only in MVP.
- Workspace has a base currency for monthly budgets.
- Analytics and account balances remain grouped by native currency; the app never silently sums unlike currencies.
- No FX conversion snapshot or converted net-worth total exists in this preview.
- Automatic FX feeds and cross-currency transfers are deferred.

## Posted record correction

Once a transaction is synchronized/posted, changing amount, currency or affected account must preserve history. Implement correction as an atomic reversal transaction plus replacement transaction, linked to the original. Description, note, merchant and tag edits can be ordinary versioned metadata updates and should still be audited where practical.

## Invariants

1. Transaction ID is globally unique UUID.
2. Transaction aggregate is stored atomically with legs, splits and outbox event.
3. Expense split sum equals transaction amount exactly.
4. Income and expense split sums equal the transaction amount exactly; every split references a category of the matching kind.
5. Same-currency transfer has exactly two movements of equal magnitude and opposite sign, on distinct accounts.
6. Account movement currency equals account native currency.
7. Posted transactions cannot be silently hard-deleted.
8. Budget actuals exclude transfers and adjustments.
9. Every synced mutation has idempotency identity and expected aggregate version.

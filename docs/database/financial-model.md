# Financial Model and Invariants

## Exact amount representation

- Domain: `Money { minor: bigint; currency: CurrencyCode }`.
- Persistence: signed `BIGINT` for movements; non-negative `BIGINT` for transaction magnitude and splits.
- JSON/API: integer minor units encoded as decimal strings.
- UI: decimal display string only; never use formatted strings as input to calculations.
- Currency exponent comes from a controlled ISO currency metadata table/package.

## Balance calculation

`accountBalance = openingBalance + sum(posted account movements)`.

Opening balance is the initial baseline. If it is later found to be wrong, create an adjustment rather than rewriting the opening figure silently.

For liability accounts, the stored sign is net-worth contribution: more debt is more negative. UI can display the positive amount owed.

## Expense example

A 75 EUR purchase from the bank account:
- transaction amount = 7500
- transaction leg: bank account = -7500
- splits: groceries = 4000, household = 1500, home = 2000
- split total must equal 7500

## Same-currency transfer example

Move 100 EUR from Bank to Cash:
- source leg = -10000
- destination leg = +10000
- both accounts use EUR
- net effect across both accounts = 0
- no category split

## Income example

Salary 2000 EUR into Bank:
- leg = +200000
- income category split(s) sum to 200000

## FX policy

Base-currency amounts are snapshots, not recomputed silently using today's rate. The snapshot records the effective rate, date, source (manual/provider) and rounded base amount. Rounding method is defined centrally and covered by tests. If the required FX snapshot is missing, aggregate views show separate currency subtotals.

Cross-currency transfers, spread, fees and realized FX gain/loss are deferred. They need a dedicated design before implementation.

## Corrections

A correction is a new transaction aggregate linked to the prior record. Reversal movements exactly negate original account movements; replacement creates corrected movements and splits. The correction sequence is committed atomically. Reports may hide the original+reversal pair by default while retaining audit drill-down.

## Required invariant tests

- Expense split sum equals amount.
- Income split sum equals amount when categorized.
- Transfer has exactly two legs, distinct accounts, same currency, equal/opposite amounts.
- Account currency matches movement currency.
- Reversal is exact negation of the reversed posted transaction.
- Balance = opening + movements.
- Transfers excluded from income/expense totals.
- No binary floating-point operations in Money arithmetic.

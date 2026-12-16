# ADR-005: Coin Keeper cashflow ledger, not full double-entry bookkeeping

- **Status:** Accepted
- **Decision:** Store transaction aggregates with signed account movements and separate category splits. Do not model each expense category as a balance-bearing ledger account.

## Context
The product is a personal finance tracker. It needs correct account balances, transfers and category budgets without exposing or implementing full bookkeeping concepts.

## Consequences
- Transfers have two equal/opposite movements.
- Category allocations sum to transaction magnitude but do not affect account balances.
- Income/expense reports derive from transaction type and splits.
- This model is not a general ledger and should not be marketed as accounting software.

# ADR-004: Exact money representation

- **Status:** Accepted
- **Decision:** Store money as integer minor units; use `bigint` in domain logic and decimal strings at JSON boundaries.

## Context
Binary floating point cannot precisely represent many decimal fractions, creating unacceptable rounding ambiguity for money.

## Consequences
- Currency exponent is part of currency metadata.
- Formatting is separated from arithmetic.
- Rounding policy for exchange rates is explicit and tested.
- Never parse localized display strings directly into persisted money.

# ADR-002: Supabase PostgreSQL as cloud backend

- **Status:** Accepted for MVP, subject to free-tier operational caveat
- **Decision:** Use Supabase Auth + PostgreSQL + RLS + PostgreSQL RPC functions. Do not use Firestore as a second financial database.

## Context
Financial data has relationships, integrity constraints, reporting queries and multi-row atomic operations. PostgreSQL fits these needs more naturally than a document database.

## Consequences
- Single cloud identity provider and authorization model.
- RLS is mandatory on all exposed workspace tables.
- Multi-table mutations are implemented as atomic database functions.
- Supabase Free may pause low-activity projects and lacks automatic backups; local-first use and export/restore mitigate but do not eliminate cloud availability risk.
- Reassess plan before asking real users to rely on cloud sync as their only recovery path.

# Coin Keeper — Product & Technical Specification v1

**Status:** Planning baseline approved for MVP implementation  
**Specification date:** 2026-11-27  
**Product name:** Coin Keeper  
**Targets:** Responsive Web, installable PWA, macOS desktop via Electron

This repository document set defines the product scope, UX, financial domain, data model, local-first architecture, synchronization, security, testing and implementation roadmap for the first usable release.

## Product in one sentence

A privacy-conscious, offline-first finance manager that lets an individual record and understand their money locally, then securely synchronize their financial workspace across Web and macOS when cloud connectivity is available.

## Non-negotiable principles

1. **Local-first:** user actions are committed locally before any network request.
2. **Cloud is synchronization, not a runtime dependency:** the app remains useful when Supabase is unavailable or paused.
3. **Financial correctness:** money is represented exactly; account movements are atomic; transfers never appear as income or expenses.
4. **Portable data:** full export and restore are first-class capabilities.
5. **Shared domain, separate persistence adapters:** Web uses IndexedDB; Electron uses SQLite; both share financial rules and use cases.
6. **Security by default:** RLS on every exposed user-data table; no service-role key in clients; hardened Electron renderer.
7. **Focused MVP:** manual finance tracking before bank integrations, AI or household collaboration.

## Architecture summary

- **Web:** Vue 3 + TypeScript + Vite + Tailwind CSS + shadcn-vue/Reka UI + Dexie/IndexedDB + PWA.
- **Desktop:** Electron + shared Vue renderer + SQLite persistence through the main process and narrow IPC API.
- **Shared packages:** domain model, use cases, validation, money arithmetic, budget calculations, sync contracts and UI primitives.
- **Cloud:** Supabase Auth + PostgreSQL + RLS + PostgreSQL RPC functions for atomic sync batches and financial mutations.
- **Sync:** transactional local outbox, idempotent push, cursor-based pull, optimistic concurrency and explicit conflict resolution for financial changes.

## Important architecture clarifications

- The product uses a **personal-finance cashflow ledger**, not a full general-ledger accounting system. Account movements and category allocations are separate concepts.
- An expense has one or more category splits and one account movement. A transfer has two account movements and no expense/income category.
- Posted financial changes should be corrected through reversal/replacement records, preserving auditability. Non-financial metadata can be edited with version checks.
- Multi-currency accounts are supported in the initial model. Cross-currency transfers and automatic FX sourcing are deferred. Base-currency reporting requires a stored conversion snapshot; if no rate exists, the app must not fabricate a combined total.
- PWA background sync is opportunistic only. Reliable sync triggers are app startup, foreground/resume and network restoration.
- Supabase Free is suitable for development and controlled MVP testing, not a guaranteed always-on production service: projects with low activity can be paused and Free lacks automatic database backups.

## Document map

| Area | Documents |
|---|---|
| Product | `docs/product/vision.md`, `requirements.md`, `features.md`, `roadmap.md` |
| UX | `docs/ux/navigation.md`, `screens.md`, `user-flows.md`, `design-system.md` |
| Architecture | `docs/architecture/overview.md`, `domain-model.md`, `monorepo.md`, `decisions/` |
| Database | `docs/database/schema.md`, `er-diagram.md`, `financial-model.md` |
| Sync | `docs/sync/offline-first.md`, `protocol.md`, `conflict-resolution.md` |
| Security | `docs/security/security-model.md` |
| Quality | `docs/quality/testing.md`, `release-and-operations.md` |
| Sources | `docs/references.md` |

## What is deliberately not in v1

Bank/Open Banking connections, OCR, AI financial advice, investments/portfolio accounting, shared household workspaces, multi-user roles, automatic foreign-exchange rate feeds, recurring transaction auto-posting and advanced envelope/rollover budgeting.

## Build gate

Coding can begin when the team accepts this specification, creates the monorepo skeleton, and validates the two persistence adapters with the same core acceptance tests. Any material deviation should be recorded as an ADR rather than silently changing the design.

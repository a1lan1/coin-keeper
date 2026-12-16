# Contributing

Thanks for helping improve Coin Keeper. This repository handles sensitive financial records, so correctness and data safety take priority over short-term convenience.

## Development environment

- Node.js `>=22.12.0 <27` (Node 22 LTS is recommended).
- Yarn `4.18.1`, managed with Corepack.
- Git.
- macOS 13+ for local Electron validation and Intel x64 packaging.

Use Yarn only. Do not mix npm, pnpm or another lockfile into this repository.

```bash
corepack enable
corepack prepare yarn@4.18.1 --activate
yarn install
```

After the first successful install, commit `yarn.lock`. All later installs and CI runs use `yarn install --immutable`.

## Architecture rules

1. **Domain first.** Financial rules belong in `packages/domain`. Keep this package framework-independent and side-effect-free.
2. **Use cases orchestrate.** `packages/application` contains application workflows. It may depend on domain types and storage ports, never on Vue, Electron, Dexie or Supabase implementations.
3. **Ports before adapters.** Interfaces live in `packages/storage-contracts`. Dexie, Electron SQLite and Supabase implement or consume those contracts at the edge.
4. **Views are presentation.** Vue components must not issue raw SQL or perform multi-step financial mutations themselves. Use Pinia actions/use cases.
5. **Exact money.** Store money as `bigint` minor units and enforce the signed PostgreSQL `BIGINT` range at input/import boundaries. Never perform financial arithmetic with floating-point `number` values. Parse user input from strings.
6. **Ledger integrity.** A transfer is one aggregate with two equal-and-opposite account legs. Category splits are positive analytical allocations and do not represent account balances.
7. **Local atomicity.** The financial aggregate and its outbox mutation must be committed in one local database transaction.
8. **Idempotent sync.** Generate an idempotency key once and retain it across retries. Do not generate a new key for an ordinary retry.
9. **Server validation.** Cloud writes go through constrained PostgreSQL RPC functions. Never grant the client direct mutation access to finance tables as a shortcut.
10. **No secrets.** Never commit `.env.local`, database passwords, service-role keys, tokens, user databases or real financial backups.

## Code quality

- Follow SOLID where it clarifies boundaries; do not introduce abstractions without a real second implementation or clear contract.
- Keep functions small and explicit. Prefer composition over inheritance.
- Avoid duplicated financial rules: put invariants in domain functions and enforce critical constraints again at the database boundary.
- Prefer discriminated unions and narrow types over `any` or unchecked casts.
- Catch errors at user/system boundaries; do not silently swallow persistence or financial validation failures.
- Use descriptive names and document non-obvious invariants.
- Add/update tests whenever financial behavior or sync semantics change.

## Before opening a pull request

Run:

```bash
yarn format
yarn lint
yarn typecheck:core
yarn typecheck
yarn test
yarn build
```

Also run `yarn format:check` after formatting. On macOS, validate `yarn desktop:dev` when touching Electron, storage or IPC code. Apply Supabase migrations to a disposable development project and test RLS/RPC behavior when changing SQL.

## Pull request checklist

- [ ] Scope and behavior are described.
- [ ] Financial invariants and failure paths are covered by tests.
- [ ] Local aggregate + outbox remain atomic.
- [ ] No cloud secret or personal financial data is introduced.
- [ ] Web/PWA and Electron impact is considered.
- [ ] Documentation, README, migration notes and changelog are updated.
- [ ] New dependencies are justified and pinned through `yarn.lock`.

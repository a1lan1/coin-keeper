# Coin Keeper

**Offline-first finance manager for Web, PWA and macOS.**

Coin Keeper is a local-first application for tracking accounts, income, expenses, transfers and monthly budgets. The Web/PWA and Electron clients share one TypeScript domain and application core. Local data remains available without an account or internet connection; Supabase is an optional cloud layer for authenticated multi-device synchronization.

> **Project status:** preview / active development (`0.2.0`). The local-first application foundation and Supabase sync path are implemented, but this repository has not yet been installed and production-built end-to-end in the authoring environment. Review [Implementation status](docs/IMPLEMENTATION-STATUS.md) before relying on it for important financial records. Always keep independent backups. The preview does not encrypt IndexedDB/SQLite financial data or JSON exports at the application layer; rely on OS account protection and device encryption, and do not store exports in shared locations.

## Product principles

- **Local-first:** the UI reads and writes local storage. Network availability is never required for routine use.
- **Financial integrity:** use integer minor units (`bigint` in TypeScript, `bigint` in PostgreSQL, decimal text in SQLite), explicit transaction legs and category splits.
- **Offline sync:** each local write and its outbox mutation are committed together; cloud writes are idempotent and server-validated.
- **Privacy by default:** local-only use needs no account. Cloud synchronization is opt-in. No financial analytics/telemetry is included.
- **Portable data:** full JSON backup/restore and CSV transaction export.
- **Shared core:** Web and Electron use the same domain rules and application use cases, with separate storage adapters.

## Features in this preview

### Finance

- Dashboard with balance, monthly income/expenses, recent activity and budget overview.
- Multiple accounts and account currencies: cash, bank, savings, credit card, loan and other.
- Income, expense and same-currency account transfers.
- Split transactions across categories.
- Built-in expense/income category catalogue (seeded and read-only in this preview).
- Monthly category budgets in the workspace base currency.
- Transaction history with search and filtering.
- Cash-flow and category analytics.
- Account archive/restore and include/exclude from net position (history is retained).

### Offline and data portability

- Web: IndexedDB through Dexie.
- macOS: SQLite through `better-sqlite3`, accessed only in Electron main via a restricted preload/IPC bridge.
- Persistent browser storage is requested where supported; browser eviction remains possible and must not be treated as impossible.
- PWA app shell and static assets are cached. Personal financial records are **not** cached in the Service Worker's Cache Storage; they live in IndexedDB.
- Versioned JSON backup/restore and CSV transaction export.
- Restore validates the input, replaces the local workspace and deliberately unlinks the previous cloud workspace to avoid accidentally overwriting it.

### Optional cloud sync

- Supabase Auth email/password sign-up and sign-in.
- Supabase PostgreSQL with RLS; client mutations go through constrained RPC functions.
- Outbox push with stable idempotency keys and optimistic aggregate versions; first-link account seed versions are acknowledged without duplicate inserts.
- Cursor-based pull and local application of remote changes.
- Automatic best-effort sync on launch, focus/visibility, network recovery and debounced local writes, plus manual Sync now.
- Explicit full-workspace cloud restore with a destructive confirmation for recovering a device after a sync conflict.
- Electron Supabase session is stored via Electron `safeStorage`; Web uses Supabase's browser storage implementation.
- Cloud setup is optional. Apply all three SQL migrations in lexical order. See [Supabase setup and operational notes](docs/sync/supabase-setup.md). Do not use a Supabase `service_role` key in any client.

**Current cloud-sync boundary:** one personal workspace per Supabase user. If a cloud workspace exists and the local workspace contains data, the first link requires an explicit confirmation to replace the current device workspace with the cloud copy. Sync version conflicts preserve the local outbox and stop the pull cursor before the conflicting aggregate; the user can export a backup and explicitly restore the entire cloud copy to resolve the device state. This is a whole-workspace choice, not a record-level merge. The app does not merge two independently created workspaces. Realtime subscriptions, household sharing, multi-workspace switching and record-level conflict resolution are not included.

## Technology

| Area | Technology |
|---|---|
| UI | Vue 3, TypeScript, Tailwind CSS, Reka UI primitives, Lucide |
| Build | Vite |
| State / routing | Pinia, Vue Router |
| PWA | `vite-plugin-pwa` / Workbox |
| Web database | IndexedDB + Dexie |
| Desktop | Electron, SQLite, `better-sqlite3` |
| Cloud | Supabase Auth + PostgreSQL + RLS + RPC |
| Validation / domain | Shared TypeScript domain and application use cases |
| Tests | Vitest (domain, use cases, IndexedDB adapter and sync boundary) + Node test runner (Electron IPC validation) |
| Quality | ESLint flat config, TypeScript strict mode, Prettier |
| Package manager | **Yarn 4.18.1** via Corepack |

## Repository layout

This project intentionally uses **one public monorepo**. Web and desktop are two delivery targets of the same product and share domain rules, application use cases, contracts, and sync protocol. Splitting them now would add release and dependency coordination without providing a meaningful benefit.

```text
.
├── src/                         # Vue application (Web/PWA renderer)
│   ├── components/
│   ├── layouts/
│   ├── lib/                      # composition of storage and sync adapters
│   ├── router/
│   ├── stores/
│   └── views/
├── electron/                     # Electron main, preload, renderer trust and payload validation
├── assets/                       # brand icon source, macOS .iconset and generated .icns
├── public/                       # favicon and PWA icons
├── packages/
│   ├── domain/                   # pure finance model, money, invariants and shared default-categories.json
│   ├── application/              # framework-independent use cases
│   ├── storage-contracts/        # persistence and IPC ports
│   ├── storage-web/              # Dexie / IndexedDB adapter
│   └── sync/                     # Supabase Auth and sync application service
├── supabase/migrations/          # ordered PostgreSQL schema and RPC migrations
├── tests/                        # Vitest suites + dependency-free Electron IPC validation tests
├── docs/                         # product, UX, architecture, sync, security and quality
├── scripts/                      # desktop packaging helpers
└── .github/workflows/             # CI
```

Keep this as one repository while the clients share a core and release cadence. Consider splitting only if a package becomes independently versioned/consumed or client releases acquire genuinely separate ownership.

## Requirements

- Node.js `>=22.12.0 <27` (Node 22 LTS is recommended).
- Corepack (included with supported Node distributions).
- Yarn **4.18.1** (declared in `package.json`).
- macOS 13+ for building/running the current Electron target; the packaged desktop target is Intel x64. Web development also works on Windows and Linux.

## Setup

```bash
corepack enable
corepack prepare yarn@4.18.1 --activate
yarn --version
yarn install
```

The source bundle does not contain a generated `yarn.lock`, because the package registry was not reachable in the build environment. Run `yarn install` once (this resolves the workspace packages, including `fake-indexeddb` for IndexedDB adapter tests), inspect and commit the generated `yarn.lock`, then use `yarn install --immutable` for reproducible installs and CI. The `yarn test` command runs the Vitest suites and then Node’s built-in test runner for the Electron main-process validation module.

## Run Web / PWA

```bash
yarn dev
```

Open the Vite URL (normally `http://localhost:5173`). Check a production bundle with:

```bash
yarn build
yarn preview
```

A production PWA must be served over HTTPS (localhost is allowed during development). Installability and offline behavior should be checked in the target browsers; Background Sync is not universally supported, so the app also syncs on startup, focus/visibility and `online` events.

## Run Electron on macOS

```bash
yarn desktop:dev
```

The command rebuilds `better-sqlite3` against the installed Electron ABI before starting Vite and Electron. Native Node modules must be rebuilt for Electron; they cannot be assumed ABI-compatible with system Node.js.

Create an unsigned Intel x64 macOS DMG and ZIP:

```bash
yarn desktop:build
```

The packaging script stages an isolated Electron application, installs its runtime dependencies separately and applies `assets/coin-keeper.icns` as the macOS app icon. Distribution to other users requires Apple Developer signing and notarization; signing credentials are intentionally not included.

### Downloadable builds (GitHub Actions)

This repository includes `.github/workflows/release.yml` for public downloadable artifacts:

- `workflow_dispatch` (manual run) uploads artifacts to the workflow run.
- pushing a tag like `v0.2.1` also runs the workflow and uploads artifacts.

Current artifacts: web `dist` ZIP and an **unsigned** macOS Intel x64 ZIP. The macOS build is unsigned (no Apple Developer certificate/notarization), so macOS Gatekeeper may require manual approval before first launch.

Existing desktop data written by the previous Personal Finance build is copied into the new `coin-keeper.sqlite` store on first launch. Backups in the legacy `personal-finance-backup` format can still be restored; new exports use `coin-keeper-backup`.

## Supabase cloud setup

Cloud sync is optional; the application runs locally without Supabase credentials.

1. Create a Supabase project.
2. In the Supabase SQL Editor, execute migrations in lexical order:
   - `supabase/migrations/202611270001_initial_schema.sql`
   - `supabase/migrations/202611270002_offline_sync_api.sql`
   - `supabase/migrations/202611270003_currency_and_account_integrity.sql`
3. In Authentication settings, enable Email/Password and configure the local/deployed redirect URLs that you intend to use.
4. Copy `.env.example` to `.env.local` and set:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   ```

5. Restart the Vite process. Open Settings → Cloud sync, create an account or sign in, and select Sync now.
6. Repeat sign-in on another device. If it has an independent local workspace, the app asks before replacing it with the existing cloud workspace. Export a backup first when in doubt.

Only the project URL and publishable/anon key belong in `.env.local`. Never use the database password or `service_role` secret in frontend environment variables. Review the RLS policies and RPC migration before adding real financial data.

Supabase's free tier may pause inactive projects and does not provide automatic database backups. Cloud sync availability is therefore not guaranteed to be continuous. The local app, JSON backup and CSV export are independent of cloud availability. See [Supabase setup and operational notes](docs/sync/supabase-setup.md).

## Quality commands

```bash
yarn lint
yarn typecheck:core
yarn typecheck
yarn test
yarn test:coverage
yarn format:check
yarn check
```

`yarn check` runs linting, the core TypeScript check, full app typecheck, tests (including Electron IPC renderer trust) and production Web build. Run `yarn format` once to normalize the source, then `yarn format:check` before committing. Electron runtime packaging must additionally be verified on a Mac, including the packaged Intel x64 build.

## Financial model and important limitations

- Account balance = opening balance + posted account legs.
- Expense = one negative account leg + positive category splits whose total equals the transaction amount.
- Income = one positive account leg + positive income splits whose total equals the transaction amount.
- Transfer = two equal and opposite movements in the same currency and no category splits. It is not income or expense.
- Categories are analytical dimensions; they do not hold cash balances.
- Stored monetary amounts are integer minor units and fit PostgreSQL `BIGINT`. No floating-point arithmetic is used for financial calculations.
- Assets normally have positive balances. Credit-card and loan liabilities use negative signed balances; repayments are transfers that move the liability balance back toward zero. The Accounts view presents these as amounts owed.
- Dashboard net position includes only active accounts marked `includeInNetWorth`, calculated separately per currency. Monthly budgets use the workspace base currency. Foreign-currency balances are not converted, so the app does not claim to show a single cross-currency net worth.
- Cross-currency transfers, FX rate history, transaction corrections/reversals, recurring rules, transaction editing/deletion, CSV import, receipt attachments/OCR, bank connections, shared household workspaces and AI are future scope.

## Privacy and security

- No bank connection, payment initiation or financial analytics telemetry.
- Supabase RLS enabled on exposed tables; cloud mutation endpoints validate ownership and financial invariants.
- Renderer does not receive arbitrary SQL, filesystem or shell capabilities. Electron main revalidates incoming financial and import payloads instead of trusting renderer-side validation.
- Electron uses context isolation, sandboxing, disabled Node integration, a restrictive Content Security Policy and sender-checked IPC.
- Electron auth session values are encrypted via `safeStorage` when OS secure storage is available.
- A local backup should be stored in a location protected by the user's OS account and backup policy. JSON backups are portable, not encrypted by this app.

See [Security model](docs/security/security-model.md), [Sync protocol](docs/sync/protocol.md) and [Implementation status](docs/IMPLEMENTATION-STATUS.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the architecture/ADR docs before changing financial behavior or persistence. Financial rules belong in `packages/domain`; orchestration belongs in `packages/application`; adapters implement `storage-contracts`; views should remain presentation-focused.

## License

No license has been selected yet. Before publishing this repository as open source, choose and add an explicit license. Until then, public visibility does not grant permission to reuse or redistribute the code.

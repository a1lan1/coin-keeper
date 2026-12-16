# Monorepo structure

## Decision

Use one Yarn 4 workspace monorepo for Web/PWA and Electron. They share domain, application, storage contracts and sync behavior. Separate repositories would currently duplicate setup and force cross-repo version coordination without a clear benefit.

## Workspaces

The root package is the Vue/Vite Web application and hosts the Electron main/preload source. Independently reusable application boundaries live in `packages/*`:

- `@coin-keeper/domain`: pure models, money arithmetic, constructors, calculations and invariants.
- `@coin-keeper/application`: framework-independent use cases.
- `@coin-keeper/storage-contracts`: ports shared by all persistence adapters and the Electron IPC bridge.
- `@coin-keeper/storage-web`: Dexie / IndexedDB implementation.
- `@coin-keeper/sync`: Supabase Auth integration and outbox/inbox synchronization.

Electron is deliberately not a renderer-side database package. The main process owns SQLite; renderer calls narrow methods through `contextBridge` and IPC.

## Dependency direction

```text
Vue views / Pinia store
        ↓
Application use cases
        ↓
Domain + storage contracts
        ↑
Dexie adapter / Electron SQLite adapter / Supabase sync adapter
```

The domain package must not import Vue, Pinia, Electron, Dexie, Supabase or charting packages. Application use cases may depend on domain and persistence interfaces only. Adapters may depend on implementation libraries. Presentation must not issue raw SQL or direct multi-table cloud writes.

## Yarn configuration

- Package manager: `yarn@4.18.1` through Corepack.
- Workspaces are declared in the root `package.json`.
- `.yarnrc.yml` selects `nodeLinker: node-modules` for compatibility with Electron, native Node modules and electron-builder tooling.
- Do not commit `node_modules`, build outputs, local environment files or user databases.
- Commit `yarn.lock` after the first install; use `yarn install --immutable` afterward.

## When to split repositories

Do not split Web and Electron now. Reconsider only if one package needs independent versioning/release, an external consumer, different maintainers or substantially different security/release controls. A split should not duplicate the domain model.

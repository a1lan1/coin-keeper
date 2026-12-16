# Supabase setup and operations

Cloud sync is optional. The application must remain usable with no Supabase project configured.

## 1. Create a project

Create a Supabase project and keep its database password private. The application only needs the project URL and publishable/anon key; it must never receive the service-role key or database password.

## 2. Apply migrations in order

Use the Supabase SQL Editor or the Supabase CLI against a disposable development project. Apply these files in lexical order, exactly once:

1. `supabase/migrations/202611270001_initial_schema.sql`
2. `supabase/migrations/202611270002_offline_sync_api.sql`
3. `supabase/migrations/202611270003_currency_and_account_integrity.sql`

The migrations establish the workspace/account/category/transaction/budget schema, RLS, idempotency storage, sync change log and constrained RPC functions. Transaction, account and budget write RPCs lock the workspace row before appending a change-log event; this keeps the per-workspace cursor ordered by commit and prevents a concurrent transaction from becoming visible behind an already-advanced cursor. Do not manually edit production tables to work around an RPC error. Fix the migration or domain logic instead.

The SQL has not been applied to a live Supabase instance as part of this source-generation task. Test the complete migration chain on a fresh disposable project before using real data.

## 3. Configure Auth

In Supabase Authentication settings:

- Enable Email provider.
- Decide whether email confirmation is required.
- Set the site URL and allowed redirect URLs for localhost and the deployed app.
- Review password policy and email delivery/rate limits.

The current UI supports email/password registration, sign-in and sign-out. Password reset and OAuth providers are not included yet.

## 4. Configure the app

Copy `.env.example` to `.env.local` and set:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

Restart Vite after changing environment variables. `.env.local` is ignored by Git. Never set `SUPABASE_SERVICE_ROLE_KEY` or `DATABASE_URL` in a `VITE_` variable.

## 5. Verify the first device

1. Start the app and add a test account.
2. Create an expense with one or more category splits.
3. Create a transfer between two same-currency accounts.
4. Open Settings → Cloud sync and create/sign in to a test user.
5. Select Sync now and confirm the reported upload count.
6. Inspect the corresponding rows in Supabase using the SQL Editor. Do not edit rows directly.

## 6. Verify a second device

1. Start a clean browser profile or separate app installation.
2. Sign in with the same test user.
3. The app should restore the existing cloud workspace if the local workspace is still default-only.
4. Create an expense on the second device, sync, then return to the first device and trigger Sync now or foreground the app.
5. Confirm the new transaction appears once and balances remain consistent.

If the second device already contains local transactions, budgets, non-default accounts or queued changes, the app asks before replacing its local workspace. Export a JSON backup before confirming.

## 7. Operational notes

- Supabase Free projects may pause after inactivity and the free tier does not include managed automatic database backups. Cloud sync is not an always-on availability guarantee.
- Keep regular JSON exports outside the app/device. Desktop SQLite data is stored locally, but the JSON export is the portable backup format.
- Re-test RLS and RPC functions after every migration change.
- Create separate development and production Supabase projects. Never test destructive restore behavior on the only copy of real data.
- Check current Supabase plan limits and terms before publishing or increasing usage; provider limits can change.

## Current limitations

One personal workspace per user. No merge between independent workspaces, household members, realtime subscriptions, custom category sync or password reset UI. A server version conflict retains local outbox data and conservatively stops pulling past the conflicting cursor. Recovery is an explicit whole-workspace cloud restore after exporting a backup; there is no record-level merge/resolution UI.

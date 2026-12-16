# Security and Privacy Model

## Data classification

Financial transactions, balances, categories, merchants and notes are sensitive personal data. Avoid sending financial payloads to analytics/telemetry tools. Logs contain IDs/correlation IDs and error codes, not amounts, descriptions or account names unless explicitly redacted and consented.

## Authentication

- Supabase Auth is used only for cloud sync identity.
- Local-only use is allowed without account creation.
- Store sessions using supported secure SDK/platform mechanisms; do not invent custom token storage.
- Logout/unlink behavior must clearly distinguish signing out from deleting local data.

## Authorization

- Enable RLS on every exposed user/workspace table.
- Policies scope all reads and writes to authenticated workspace ownership/membership.
- Verify workspace ownership again inside security-sensitive RPC functions.
- Revoke unnecessary grants and restrict internal sync tables/functions.
- Test anon, authenticated owner, authenticated non-owner and service contexts.

## Secrets

- Supabase publishable/anon key may be in client configuration only with strict RLS and limited grants.
- Service-role key and database credentials must never be in Web/Electron renderer bundles or source control.
- CI secrets are environment-scoped and least-privilege.

## Electron

- `nodeIntegration: false` in renderer.
- `contextIsolation: true`.
- `sandbox: true` where compatible.
- Strict Content Security Policy.
- Preload exposes named, narrow methods using `contextBridge`.
- Validate IPC sender and every payload.
- No raw SQL IPC, arbitrary filesystem access or arbitrary shell access.
- Restrict navigation and new-window creation; external links use an allowlist/validated URL policy.
- Keep Electron current and review security advisories.

## Local data protection

- macOS DB and backups live under the app's user data directory with OS file permissions. The preview SQLite database is **not encrypted at rest**; do not describe it as such.
- Web IndexedDB data is also not application-level encrypted in this preview and may be cleared by the browser or device profile lifecycle.
- JSON exports are not encrypted; store them only in a location protected by the user's OS account and backup policy.
- Consider SQLCipher as a separately evaluated enhancement; validate native module compatibility, license and key lifecycle before adopting.
- Use OS keychain for secrets, not a plaintext config file.
- Web requests persistent storage where available but cannot guarantee protection from browser clearing, device compromise or user profile deletion.
- Do not claim end-to-end encryption unless the entire cloud data path is encrypted in a way that prevents server-side plaintext access.

## Data lifecycle

- Export before destructive restore/clear actions.
- Cloud account deletion must remove workspace data according to documented policy.
- Provide local data deletion separately from cloud deletion.
- Backup retention and deletion behavior must be explicit.
- Attachments (later) use private buckets and signed access, never public URLs by default.

## Threats to test

Cross-workspace ID substitution, IDOR, weak RLS, duplicate mutation replay, compromised renderer, malicious IPC payload, token leakage, local DB corruption, backup leakage, CSV/JSON import injection and accidental telemetry capture.

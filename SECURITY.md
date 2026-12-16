# Security Policy

Coin Keeper stores sensitive personal financial information. Please do not report security vulnerabilities in public issues or include real financial records in bug reports.

## Reporting a vulnerability

Use GitHub's **Report a vulnerability** / private vulnerability reporting feature for this repository when it is enabled. If private reporting is not enabled yet, contact the repository maintainers privately through GitHub before disclosing details publicly. Do not publish an exploit or proof-of-concept that exposes user data before a fix is available.

Include the affected version/commit, environment, impact, and a minimal reproduction that contains synthetic data only.

## Security expectations

- Never put a Supabase `service_role` key, database password or private signing credential in client code or repository files.
- Keep RLS enabled on all exposed user/workspace tables.
- Cloud mutations must validate workspace membership, aggregate versions, currency, account/category references and financial invariants on the server.
- Electron must keep context isolation, sandboxing, disabled renderer Node integration, restrictive CSP and sender-validated narrow IPC.
- Do not log access tokens, transaction descriptions, account names, amounts or backup contents.
- Treat imported JSON, CSV and cloud payloads as untrusted input.
- Keep dependencies updated and review security advisories before releases.

## Data warning

This project is preview software, not a certified banking or accounting product. Do not use it as the sole record of business accounts, tax obligations or regulated financial operations. Keep independent backups.

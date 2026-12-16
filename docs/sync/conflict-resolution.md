# Conflict resolution policy

## Current preview behavior

The preview does not attempt field-level merge or Last Write Wins for financial aggregates.

- New transaction aggregates are immutable after creation.
- Account and budget updates carry an expected server version.
- A version mismatch is retained in the local outbox with its error and retry state.
- A remote update for an aggregate with unacknowledged local outbox work is not applied over that local aggregate.
- The pull cursor stops before the first protected conflicting aggregate. This is intentionally conservative: it avoids silently skipping the remote change, but can temporarily block later workspace changes from being pulled.
- The Sync panel reports failed uploads and advises the user to export a backup.

## Why not Last Write Wins?

A conflict involving account currency/opening balance, a budget allocation or a financial transaction can change calculated balances and reports. Wall-clock timestamps are not a safe authority for financial truth and device clocks can differ.

## Future resolution workflow

Before adding transaction editing/deletion or multi-user editing, implement a dedicated conflict record and resolution UI:

1. Preserve local and remote versions with original IDs/versions.
2. Show which fields differ and why server version validation failed.
3. Allow the user to keep server, re-apply local changes against the latest version, or export both versions.
4. Re-applying a change must generate a new expected version and a new idempotency key because it is a new intent, not a retry.
5. Advance the cursor only after the conflict is resolved or explicitly accepted.

Never discard a failed mutation automatically and never silently replace a user's local financial record.

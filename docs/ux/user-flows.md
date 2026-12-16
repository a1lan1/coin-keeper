# Key User Flows

## A. First local use

1. Open app.
2. Choose “Start locally”.
3. Set base currency and locale (defaults may be suggested by platform, always editable).
4. Create first account and opening balance, or use an empty account.
5. Accept suggested categories or customize later.
6. Land on Overview with a clear Add transaction action.

No network or account registration is required.

## B. Quick expense

1. Tap/click Add.
2. Expense is selected by default.
3. Enter amount.
4. Select account and category (last-used values may be preselected and visible).
5. Save.
6. Local account balance, budget progress and activity list update immediately.
7. Sync state is shown separately.

## C. Split expense

1. Start expense and enter total.
2. Choose “Split”.
3. Add category lines.
4. Remaining amount updates as lines are added.
5. Save is disabled until allocations sum exactly to total.

## D. Transfer

1. Select Transfer.
2. Choose source and destination accounts.
3. Choose amount and date.
4. Verify source and destination impact.
5. Save atomically.

MVP requires same currency on both sides. Cross-currency transfer is explicitly unavailable rather than approximated.

## E. Offline then sync

1. Device goes offline.
2. User records operations normally.
3. Each local write and outbox event commits in one local transaction.
4. User closes/reopens app; data remains.
5. Device reconnects or app returns to foreground.
6. Sync pushes pending mutations idempotently and pulls server changes.
7. Conflict, if any, is clearly surfaced; no silent overwrite of financial changes.

## F. Link a local workspace to cloud

1. User chooses “Enable sync”.
2. Sign in/create Supabase Auth account.
3. Explain that workspace data will be uploaded to the cloud.
4. Create local export/checkpoint.
5. Create or join the user's personal cloud workspace.
6. Upload local records as an initial idempotent batch.
7. Confirm counts and successful sync.

If upload fails, local data remains unchanged and link state remains retryable.

## G. Export and restore

1. User selects Export full backup.
2. App creates a versioned JSON archive, including schema version and export timestamp.
3. User chooses destination/download.
4. Import validates archive before mutating local data.
5. User previews workspace name, record counts and currency settings.
6. Restore runs in a transaction or staged import; failure leaves the existing workspace untouched.

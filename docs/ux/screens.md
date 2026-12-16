# Screen Specification

## 1. Overview / Dashboard

Purpose: provide a five-second understanding of current finances.

Order:
1. Period selector and sync/offline indicator.
2. Total account balance; if multiple currencies cannot be responsibly converted, show grouped subtotals instead of a misleading grand total.
3. Income, expenses and net cashflow for selected period.
4. Available budget and progress.
5. Category budget cards/list.
6. Recent transactions.
7. Compact spending trend.

Desktop: two-column grid with financial summary and analytics/widgets. Mobile: vertically stacked cards, most important numbers first, no dense wide charts.

## 2. Transactions

- Date-grouped feed.
- Search by description and merchant.
- Filter drawer/sheet: period, account, category, type, amount and sync state.
- Each row shows amount, category/icon, account or merchant, date and clear sign/type.
- Transfers have a distinct visual marker and never look like expenses.
- Swipe actions on touch are optional conveniences; visible menu actions remain available.
- Bulk operations are deferred unless they materially improve MVP use.

## 3. Quick Add

Default fields: type, amount, category, account, date. Description is optional and can be entered inline. Save is a single clear action.

Rules:
- Remember last-used account and recent categories per workspace, without silently changing the operation type.
- Show a numeric keypad on mobile where appropriate.
- Keep draft state when the sheet is dismissed accidentally.
- Split/category details are behind “Split transaction”.
- Validation explains exactly what is missing.
- Saving commits locally and closes the form immediately; sync continues independently.

## 4. Transaction detail

Shows amount, type, date, account movement, category split, merchant, notes, tags, creation/update metadata and sync state. Financial edits to a posted record create a correction/reversal workflow and preserve history.

## 5. Accounts

Account cards show name, native currency balance, account kind and archived state. Account detail shows balance trend, opening balance and account-filtered transactions. Liabilities are visually distinguished and shown as amount owed, while the stored sign convention is consistent with net-worth contribution.

## 6. Budgets

- Period selector.
- Total allocated, spent and remaining.
- Category rows/cards with progress and neutral warning states.
- Drill-down to category transactions.
- Unallocated amount shown separately.
- MVP supports monthly limits; no rollover until a later phase.

## 7. Analytics

- Income vs expenses by period.
- Expense composition by category.
- Monthly trend and previous-period comparison.
- Charts must have equivalent accessible summaries and drill-down links.
- Transfers and adjustments are excluded from ordinary income/expense charts unless a specific report opts into them.

## 8. Settings

- General: locale, timezone, base currency, first day of week.
- Appearance: light/dark/system.
- Accounts and categories management.
- Sync: connected account, last sync, pending operations, errors, retry and unlink.
- Data: JSON export/import, CSV export, local clear, cloud account deletion.
- Security: app lock options where supported; session controls.

## Responsive breakpoints

Use content-driven breakpoints rather than pixel-perfect desktop shrinkage. Target narrow mobile (~320–430 CSS px), tablet and desktop. At narrow widths:
- no horizontal page scrolling;
- transaction list is card/row hybrid, not a squeezed table;
- filters open as a full-width sheet;
- forms use full-width controls;
- sticky primary action respects safe-area insets;
- touch targets should generally be at least 44 CSS px.

## Accessibility

Semantic headings, labels, keyboard reachability, visible focus, contrast, reduced-motion support, screen-reader descriptions for charts and explicit text for sync status.

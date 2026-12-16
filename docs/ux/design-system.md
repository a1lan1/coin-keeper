# Design System Direction

## Visual direction

A calm, modern financial interface: strong typographic hierarchy, restrained color, generous spacing, readable numeric values and useful density on desktop. Avoid copying CoinKeeper's exact visual identity; borrow the idea of colorful category containers while keeping an original visual language.

## Foundations

- Tailwind CSS tokens for color, spacing, radius, typography and elevation.
- shadcn-vue components as composable starting points; Reka UI primitives for accessible behavior where needed.
- Lucide icons, with category icons stored as stable icon identifiers rather than arbitrary component code.
- ECharts for charts; chart palette maps to semantic tokens.
- Light, dark and system themes.

## Semantic colors

- Positive/income: success semantic, not necessarily green-only.
- Expense: neutral foreground; do not color every expense red.
- Warning: amber semantic with text/icon.
- Error/conflict: destructive semantic with explicit wording.
- Category colors: user-customizable and decorative only; text remains accessible.

## Components required

AppShell, Sidebar, MobileBottomNav, PageHeader, MoneyAmount, AccountCard, CategoryBadge, BudgetProgress, TransactionRow, TransactionForm, AmountInput, CurrencySelect, DatePicker, FilterSheet, EmptyState, OfflineIndicator, SyncStatus, ConflictDialog, ConfirmDialog, Toast, Skeleton, ChartCard.

## Interaction rules

- Avoid modal-on-modal flows.
- Use bottom sheets on mobile for account/category selection.
- Use dialogs for irreversible operations and conflict decisions.
- Preserve drafts after accidental dismissal.
- Optimistic updates are allowed only after local persistence succeeds.
- Charts never become the only way to access underlying values.

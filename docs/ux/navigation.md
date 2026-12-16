# Navigation and Information Architecture

## Primary navigation

### Desktop
Persistent left sidebar:
1. Overview
2. Transactions
3. Accounts
4. Budgets
5. Analytics

Secondary navigation at bottom:
- Settings
- Help/About
- Sync status

A visible “Add transaction” primary action is available from the sidebar/header and by keyboard shortcut.

### Mobile
Bottom navigation with five destinations:
1. Home
2. Budgets
3. Add (prominent center action)
4. Activity
5. Accounts

Analytics is reachable from Home or a compact “More” entry within the relevant view; do not overload the bottom bar. Settings is reachable from the profile/avatar area.

## Route map

- `/` — Overview
- `/transactions` — Activity list
- `/transactions/new` — Quick add
- `/transactions/:id` — Transaction detail/edit
- `/accounts` — Account list
- `/accounts/:id` — Account detail and activity
- `/budgets` — Current budget period
- `/budgets/:period` — Period detail
- `/analytics` — Analytics overview
- `/settings` — Settings hub
- `/settings/accounts`, `/settings/categories`, `/settings/sync`, `/settings/data`, `/settings/appearance`

Routes may use nested layouts, but domain operations must remain outside page components.

## Global interaction patterns

- Add action is always discoverable.
- Desktop supports keyboard navigation and shortcuts; shortcuts are shown in menus.
- Mobile uses bottom sheets for selection, not tiny popovers.
- Search and filters persist during navigation within Transactions.
- Empty states explain the next useful action and never imply that the user has done something wrong.
- Loading, offline, pending, synced, conflict and error states have text labels or accessible descriptions; color alone is insufficient.

# Logical ER Diagram

```mermaid
erDiagram
  AUTH_USERS ||--o{ WORKSPACES : owns
  WORKSPACES ||--o{ ACCOUNTS : contains
  WORKSPACES ||--o{ CATEGORIES : defines
  WORKSPACES ||--o{ TRANSACTIONS : records
  WORKSPACES ||--o{ BUDGET_PERIODS : plans
  WORKSPACES ||--o{ MERCHANTS : tracks
  WORKSPACES ||--o{ TAGS : defines
  TRANSACTIONS ||--|{ TRANSACTION_LEGS : moves
  TRANSACTIONS ||--o{ TRANSACTION_SPLITS : allocates
  ACCOUNTS ||--o{ TRANSACTION_LEGS : affected_by
  CATEGORIES ||--o{ TRANSACTION_SPLITS : classifies
  CATEGORIES ||--o{ CATEGORIES : parent_of
  BUDGET_PERIODS ||--o{ BUDGET_ALLOCATIONS : contains
  CATEGORIES ||--o{ BUDGET_ALLOCATIONS : budgeted_as
  TRANSACTIONS }o--o| MERCHANTS : at
  TRANSACTIONS ||--o{ TRANSACTION_TAGS : tagged
  TAGS ||--o{ TRANSACTION_TAGS : used_by
  WORKSPACES ||--o{ WORKSPACE_CHANGES : emits
  WORKSPACES ||--o{ SYNC_MUTATIONS : deduplicates
```

The diagram is logical. Physical migration schema may add composite foreign keys, indexes, enum/check constraints and helper tables.

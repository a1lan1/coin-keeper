export type CurrencyCode = 'EUR' | 'USD' | 'GBP' | 'JPY' | 'CHF' | 'CAD' | 'AUD'
export type AccountType = 'cash' | 'bank' | 'savings' | 'credit-card' | 'loan' | 'other'
export type TransactionType = 'expense' | 'income' | 'transfer' | 'adjustment'
export type CategoryKind = 'expense' | 'income'

export interface Money {
  minor: bigint
  currency: CurrencyCode
}

export interface Workspace {
  id: string
  name: string
  baseCurrency: CurrencyCode
  locale: string
  createdAt: string
  schemaVersion: number
}

export interface Account {
  id: string
  name: string
  type: AccountType
  currency: CurrencyCode
  openingBalanceMinor: bigint
  openingDate: string
  icon: string
  color: string
  isArchived: boolean
  includeInNetWorth: boolean
  version: number
  createdAt: string
  updatedAt: string
}

export interface Category {
  id: string
  name: string
  kind: CategoryKind
  icon: string
  color: string
  parentId: string | null
  isArchived: boolean
  sortOrder: number
}

export interface AccountLeg {
  id: string
  accountId: string
  amountMinor: bigint
  currency: CurrencyCode
}

export interface CategorySplit {
  id: string
  categoryId: string
  amountMinor: bigint
}

export interface TransactionAggregate {
  id: string
  type: TransactionType
  amountMinor: bigint
  currency: CurrencyCode
  occurredAt: string
  description: string
  merchant: string | null
  notes: string | null
  legs: AccountLeg[]
  splits: CategorySplit[]
  createdAt: string
  updatedAt: string
  version: number
  correctionOf: string | null
  status: 'posted'
}

export interface BudgetAllocation {
  categoryId: string
  amountMinor: bigint
}

export interface Budget {
  id: string
  month: string
  currency: CurrencyCode
  allocations: BudgetAllocation[]
  version: number
  createdAt: string
  updatedAt: string
}

export type AggregateType = 'account' | 'transaction' | 'budget'
export interface OutboxMutation {
  id: string
  workspaceId: string
  clientId: string
  aggregateType: AggregateType
  aggregateId: string
  operation: 'upsert' | 'reverse' | 'archive'
  idempotencyKey: string
  payloadVersion: number
  expectedVersion: number | null
  payload: unknown
  createdAt: string
  attemptCount: number
  nextAttemptAt: string | null
  status: 'pending' | 'failed'
  lastError?: string | null
}

export interface FinanceSnapshot {
  workspace: Workspace
  accounts: Account[]
  categories: Category[]
  transactions: TransactionAggregate[]
  budgets: Budget[]
  pendingSyncCount: number
}

export interface CreateTransactionInput {
  type: TransactionType
  amountMinor: bigint
  currency: CurrencyCode
  occurredAt: string
  description?: string
  merchant?: string
  notes?: string
  accountId?: string
  destinationAccountId?: string
  splits?: Array<{ categoryId: string; amountMinor: bigint }>
  reason?: string
}


export interface SyncMetadata {
  cloudWorkspaceId: string | null
  cloudUserId: string | null
  cursor: string
}

export type RemoteChange =
  | { cursor: string; aggregateType: 'account'; aggregateId: string; aggregateVersion: number; payload: Account }
  | { cursor: string; aggregateType: 'transaction'; aggregateId: string; aggregateVersion: number; payload: TransactionAggregate }
  | { cursor: string; aggregateType: 'budget'; aggregateId: string; aggregateVersion: number; payload: Budget }

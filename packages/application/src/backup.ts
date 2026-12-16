import {
  assertMinorUnitRange,
  assertTransactionInvariants,
  CURRENCY_EXPONENT,
  type Account,
  type Category,
  type FinanceSnapshot,
  type TransactionAggregate,
  type Workspace,
} from '@coin-keeper/domain'

const MAX_BACKUP_SIZE = 25 * 1024 * 1024
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ACCOUNT_TYPES = ['cash', 'bank', 'savings', 'credit-card', 'loan', 'other'] as const
const TRANSACTION_TYPES = ['expense', 'income', 'transfer', 'adjustment'] as const
const BACKUP_FORMAT = 'coin-keeper-backup'
const LEGACY_BACKUP_FORMAT = 'personal-finance-backup'

interface BackupEnvelope {
  format: typeof BACKUP_FORMAT | typeof LEGACY_BACKUP_FORMAT
  version: 1
  exportedAt: string
  data: {
    workspace: Workspace
    accounts: Account[]
    categories: Category[]
    transactions: TransactionAggregate[]
    budgets: FinanceSnapshot['budgets']
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value)
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value))
}

function parseMinor(value: unknown, field: string): bigint {
  if (typeof value !== 'string' && !(typeof value === 'number' && Number.isSafeInteger(value))) {
    throw new Error(`Invalid ${field} in backup.`)
  }
  const serialized = String(value)
  if (!/^-?\d+$/.test(serialized)) throw new Error(`Invalid ${field} in backup.`)
  const parsed = BigInt(serialized)
  try {
    assertMinorUnitRange(parsed, field)
  } catch {
    throw new Error(`${field} exceeds the supported storage range.`)
  }
  return parsed
}

function validateWorkspace(value: unknown): Workspace {
  if (!isRecord(value)
    || !isUuid(value.id)
    || typeof value.name !== 'string'
    || !value.name.trim()
    || value.name.length > 80
    || typeof value.baseCurrency !== 'string'
    || !Object.hasOwn(CURRENCY_EXPONENT, value.baseCurrency)
    || typeof value.locale !== 'string'
    || !value.locale.trim()
    || value.locale.length > 40
    || !isIsoDate(value.createdAt)
    || !Number.isSafeInteger(value.schemaVersion)
    || Number(value.schemaVersion) < 1) {
    throw new Error('The backup workspace is missing required fields or uses unsupported settings.')
  }
  return value as unknown as Workspace
}

function validateAccounts(raw: unknown[]): Account[] {
  if (raw.length < 1 || raw.length > 1000) throw new Error('A backup must contain between 1 and 1,000 accounts.')
  const accounts = raw.map((entry) => {
    if (!isRecord(entry)
      || !isUuid(entry.id)
      || typeof entry.name !== 'string'
      || !entry.name.trim()
      || entry.name.length > 80
      || typeof entry.currency !== 'string'
      || !Object.hasOwn(CURRENCY_EXPONENT, entry.currency)
      || typeof entry.type !== 'string'
      || !ACCOUNT_TYPES.includes(entry.type as typeof ACCOUNT_TYPES[number])
      || !isIsoDate(entry.openingDate)
      || typeof entry.icon !== 'string'
      || !entry.icon.trim()
      || entry.icon.length > 50
      || typeof entry.color !== 'string'
      || !/^#[0-9a-f]{6}$/i.test(entry.color)
      || typeof entry.isArchived !== 'boolean'
      || typeof entry.includeInNetWorth !== 'boolean'
      || !Number.isSafeInteger(entry.version ?? 1)
      || Number(entry.version ?? 1) < 1
      || !isIsoDate(entry.createdAt)
      || !isIsoDate(entry.updatedAt)) {
      throw new Error('Invalid account in backup.')
    }
    return {
      ...entry,
      version: Number(entry.version ?? 1),
      openingBalanceMinor: parseMinor(entry.openingBalanceMinor, 'account balance'),
    } as unknown as Account
  })
  if (new Set(accounts.map((item) => item.id)).size !== accounts.length) {
    throw new Error('Duplicate account IDs in backup.')
  }
  return accounts
}

function validateCategories(raw: unknown[]): Category[] {
  if (raw.length < 1 || raw.length > 1000) throw new Error('The backup contains an invalid number of categories.')
  const categories = raw.map((entry) => {
    if (!isRecord(entry)
      || !isUuid(entry.id)
      || typeof entry.name !== 'string'
      || !entry.name.trim()
      || entry.name.length > 60
      || typeof entry.kind !== 'string'
      || !['expense', 'income'].includes(entry.kind)
      || typeof entry.icon !== 'string'
      || !entry.icon.trim()
      || entry.icon.length > 50
      || typeof entry.color !== 'string'
      || !/^#[0-9a-f]{6}$/i.test(entry.color)
      || !(entry.parentId === null || isUuid(entry.parentId))
      || typeof entry.isArchived !== 'boolean'
      || !Number.isSafeInteger(entry.sortOrder)) {
      throw new Error('Invalid category in backup.')
    }
    return entry as unknown as Category
  })
  if (new Set(categories.map((item) => item.id)).size !== categories.length) {
    throw new Error('Duplicate category IDs in backup.')
  }
  const ids = new Set(categories.map((item) => item.id))
  for (const category of categories) {
    if (category.parentId && (!ids.has(category.parentId) || category.parentId === category.id)) {
      throw new Error('A category references an invalid parent.')
    }
  }
  return categories
}

function validateTransactions(raw: unknown[], accounts: Account[], categories: Category[]): TransactionAggregate[] {
  if (raw.length > 100_000) throw new Error('The backup contains too many transactions.')
  const transactions = raw.map((entry) => {
    if (!isRecord(entry)
      || !isUuid(entry.id)
      || typeof entry.type !== 'string'
      || !TRANSACTION_TYPES.includes(entry.type as typeof TRANSACTION_TYPES[number])
      || typeof entry.currency !== 'string'
      || !Object.hasOwn(CURRENCY_EXPONENT, entry.currency)
      || !isIsoDate(entry.occurredAt)
      || typeof entry.description !== 'string'
      || typeof entry.merchant !== 'string' && entry.merchant !== null
      || typeof entry.notes !== 'string' && entry.notes !== null
      || !isArray(entry.legs)
      || !isArray(entry.splits)
      || !isIsoDate(entry.createdAt)
      || !isIsoDate(entry.updatedAt)
      || !Number.isSafeInteger(entry.version)
      || Number(entry.version) < 1
      || !(entry.correctionOf === null || isUuid(entry.correctionOf))
      || entry.status !== 'posted') {
      throw new Error('Invalid transaction in backup.')
    }
    const legs = entry.legs.map((leg) => {
      if (!isRecord(leg)
        || !isUuid(leg.id)
        || !isUuid(leg.accountId)
        || typeof leg.currency !== 'string'
        || !Object.hasOwn(CURRENCY_EXPONENT, leg.currency)) {
        throw new Error('Invalid account movement in backup.')
      }
      return { ...leg, amountMinor: parseMinor(leg.amountMinor, 'account movement') }
    })
    const splits = entry.splits.map((split) => {
      if (!isRecord(split) || !isUuid(split.id) || !isUuid(split.categoryId)) {
        throw new Error('Invalid transaction category split in backup.')
      }
      return { ...split, amountMinor: parseMinor(split.amountMinor, 'category split') }
    })
    const transaction = {
      ...entry,
      amountMinor: parseMinor(entry.amountMinor, 'transaction amount'),
      legs,
      splits,
    } as unknown as TransactionAggregate
    assertTransactionInvariants(transaction, accounts, categories)
    return transaction
  })
  if (new Set(transactions.map((item) => item.id)).size !== transactions.length) {
    throw new Error('Duplicate transaction IDs in backup.')
  }
  return transactions
}

function validateBudgets(raw: unknown[], workspace: Workspace, categories: Category[]): FinanceSnapshot['budgets'] {
  if (raw.length > 10_000) throw new Error('The backup contains too many budgets.')
  const budgets = raw.map((entry) => {
    if (!isRecord(entry)
      || !isUuid(entry.id)
      || typeof entry.month !== 'string'
      || !/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month)
      || entry.currency !== workspace.baseCurrency
      || !isArray(entry.allocations)
      || !Number.isSafeInteger(entry.version)
      || Number(entry.version) < 1
      || !isIsoDate(entry.createdAt)
      || !isIsoDate(entry.updatedAt)) {
      throw new Error('Invalid budget in backup.')
    }
    const allocations = entry.allocations.map((allocation) => {
      if (!isRecord(allocation) || !isUuid(allocation.categoryId)) {
        throw new Error('Invalid budget allocation in backup.')
      }
      const category = categories.find((item) => item.id === allocation.categoryId)
      const amountMinor = parseMinor(allocation.amountMinor, 'budget allocation')
      if (!category || category.kind !== 'expense' || amountMinor <= 0n) {
        throw new Error('Budget allocations must reference positive amounts in expense categories.')
      }
      return { categoryId: allocation.categoryId, amountMinor }
    })
    if (!allocations.length || new Set(allocations.map((item) => item.categoryId)).size !== allocations.length) {
      throw new Error('A budget must contain unique category allocations.')
    }
    return { ...entry, allocations } as unknown as FinanceSnapshot['budgets'][number]
  })
  if (new Set(budgets.map((item) => item.id)).size !== budgets.length
    || new Set(budgets.map((item) => item.month)).size !== budgets.length) {
    throw new Error('Duplicate budget IDs or monthly periods in backup.')
  }
  return budgets
}

export function exportFinanceBackup(snapshot: FinanceSnapshot): string {
  const envelope: BackupEnvelope = {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      workspace: snapshot.workspace,
      accounts: snapshot.accounts,
      categories: snapshot.categories,
      transactions: snapshot.transactions,
      budgets: snapshot.budgets,
    },
  }
  return JSON.stringify(envelope, (_key, value) => typeof value === 'bigint' ? value.toString() : value, 2)
}

export function parseFinanceBackup(text: string): FinanceSnapshot {
  if (text.length > MAX_BACKUP_SIZE) throw new Error('Backup file is too large (maximum 25 MB).')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Backup file is not valid JSON.')
  }
  if (!isRecord(parsed)
    || (parsed.format !== BACKUP_FORMAT && parsed.format !== LEGACY_BACKUP_FORMAT)
    || parsed.version !== 1
    || !isRecord(parsed.data)) {
    throw new Error('This file is not a supported Coin Keeper backup.')
  }

  const data = parsed.data
  if (!isArray(data.accounts) || !isArray(data.categories) || !isArray(data.transactions) || !isArray(data.budgets)) {
    throw new Error('The backup file is incomplete.')
  }

  const workspace = validateWorkspace(data.workspace)
  const accounts = validateAccounts(data.accounts)
  const categories = validateCategories(data.categories)
  const transactions = validateTransactions(data.transactions, accounts, categories)
  const budgets = validateBudgets(data.budgets, workspace, categories)

  return { workspace, accounts, categories, transactions, budgets, pendingSyncCount: 0 }
}

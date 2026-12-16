import {
  assertTransactionInvariants,
  createTransaction,
  CURRENCY_EXPONENT,
  parseAmount,
  parseSignedAmount,
  type Account,
  type AccountType,
  type Budget,
  type CreateTransactionInput,
  type CurrencyCode,
  type TransactionAggregate
} from '@coin-keeper/domain'
import type { FinanceStorage } from '@coin-keeper/storage-contracts'

const uuid = () => globalThis.crypto.randomUUID()
const now = () => new Date().toISOString()

export class CreateTransactionUseCase {
  constructor(private readonly storage: FinanceStorage) {}

  async execute(input: CreateTransactionInput): Promise<TransactionAggregate> {
    const snapshot = await this.storage.exportSnapshot()
    const transaction = createTransaction(input, snapshot)
    assertTransactionInvariants(transaction, snapshot.accounts, snapshot.categories)
    // Each adapter commits the aggregate and its outbox mutation atomically.
    await this.storage.saveTransaction(transaction)
    return transaction
  }
}

export interface CreateAccountInput {
  name: string
  type: AccountType
  currency: CurrencyCode
  openingBalance: string
  color: string
}

export class CreateAccountUseCase {
  constructor(private readonly storage: FinanceStorage) {}

  async execute(input: CreateAccountInput): Promise<Account> {
    const name = input.name.trim()
    if (!name) throw new Error('Give this account a name.')
    if (name.length > 80) throw new Error('Account names can contain up to 80 characters.')
    if (!/^#[0-9a-f]{6}$/i.test(input.color)) throw new Error('Choose a valid account colour.')
    if (!['cash', 'bank', 'savings', 'credit-card', 'loan', 'other'].includes(input.type)) throw new Error('Choose a valid account type.')
    const openingBalanceMinor = input.openingBalance.trim() ? parseSignedAmount(input.openingBalance, input.currency) : 0n
    const timestamp = now()
    const account: Account = {
      id: uuid(), name, type: input.type, currency: input.currency,
      openingBalanceMinor, openingDate: timestamp.slice(0, 10),
      icon: input.type === 'cash' ? 'wallet' : input.type === 'credit-card' ? 'credit-card' : 'landmark',
      color: input.color, isArchived: false, includeInNetWorth: true,
      version: 1, createdAt: timestamp, updatedAt: timestamp
    }

    // Prevent unsupported currency codes from entering the local model.
    if (!Object.hasOwn(CURRENCY_EXPONENT, input.currency)) throw new Error('Choose a supported account currency.')
    await this.storage.saveAccount(account)
    return account
  }
}

export type UpdateAccountInput = Pick<
  Account,
  'id' | 'name' | 'icon' | 'color' | 'isArchived' | 'includeInNetWorth'
>

/** Updates only presentation and lifecycle fields; ledger-defining fields remain immutable. */
export class UpdateAccountUseCase {
  constructor(private readonly storage: FinanceStorage) {}

  async execute(input: UpdateAccountInput): Promise<Account> {
    const snapshot = await this.storage.exportSnapshot()
    const existing = snapshot.accounts.find((account) => account.id === input.id)
    if (!existing) throw new Error('The account no longer exists.')

    const name = input.name.trim()
    if (!name || name.length > 80) throw new Error('Account names must contain between 1 and 80 characters.')
    if (!input.icon.trim() || input.icon.length > 50) throw new Error('Choose a valid account icon.')
    if (!/^#[0-9a-f]{6}$/i.test(input.color)) throw new Error('Choose a valid account colour.')
    if (typeof input.isArchived !== 'boolean' || typeof input.includeInNetWorth !== 'boolean') {
      throw new Error('Invalid account settings.')
    }

    const updated: Account = {
      ...existing,
      name,
      icon: input.icon,
      color: input.color,
      isArchived: input.isArchived,
      includeInNetWorth: input.includeInNetWorth,
      version: existing.version + 1,
      updatedAt: now(),
    }

    await this.storage.saveAccount(updated)
    return updated
  }
}

export interface SaveBudgetInput {
  month: string
  allocations: Array<{ categoryId: string; amount: string }>
}

export class SaveBudgetUseCase {
  constructor(private readonly storage: FinanceStorage) {}

  async execute(input: SaveBudgetInput): Promise<Budget> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) throw new Error('Choose a valid budget month.')
    const snapshot = await this.storage.exportSnapshot()
    const normalized = input.allocations.filter((item) => item.amount.trim())
    if (!normalized.length) throw new Error('Add at least one category budget.')
    const seen = new Set<string>()
    const allocations = normalized.map((item) => {
      if (seen.has(item.categoryId)) throw new Error('A category can only appear once in a budget.')
      seen.add(item.categoryId)
      const category = snapshot.categories.find((entry) => entry.id === item.categoryId && entry.kind === 'expense' && !entry.isArchived)
      if (!category) throw new Error('Choose a valid expense category for each budget allocation.')
      return { categoryId: item.categoryId, amountMinor: parseAmount(item.amount, snapshot.workspace.baseCurrency) }
    })

    const existing = snapshot.budgets.find((budget) => budget.month === input.month)
    const timestamp = now()
    const budget: Budget = {
      id: existing?.id ?? uuid(), month: input.month, currency: snapshot.workspace.baseCurrency,
      allocations, version: (existing?.version ?? 0) + 1,
      createdAt: existing?.createdAt ?? timestamp, updatedAt: timestamp
    }
    await this.storage.saveBudget(budget)
    return budget
  }
}


export * from './backup'

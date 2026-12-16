import type { Account, AccountLeg, Category, CreateTransactionInput, FinanceSnapshot, TransactionAggregate } from './types'
import { assertMinorUnitRange, CURRENCY_EXPONENT, assertSameCurrency } from './money'

const uuid = (): string => {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure UUID generation is unavailable in this environment.')
  return globalThis.crypto.randomUUID()
}
const now = () => new Date().toISOString()

export function createTransaction(input: CreateTransactionInput, snapshot: FinanceSnapshot): TransactionAggregate {
  if (typeof input.amountMinor !== 'bigint' || input.amountMinor <= 0n) throw new Error('Amount must be greater than zero.')
  assertMinorUnitRange(input.amountMinor, 'Transaction amount')
  if (!Object.hasOwn(CURRENCY_EXPONENT, input.currency)) throw new Error('Unsupported transaction currency.')
  if (!Number.isFinite(Date.parse(input.occurredAt))) throw new Error('Choose a valid transaction date.')
  const timestamp = now()
  const legs: AccountLeg[] = []
  const splits = (input.splits ?? []).filter((split) => split.amountMinor > 0n).map((split) => {
    assertMinorUnitRange(split.amountMinor, 'Category split amount')
    return { id: uuid(), categoryId: split.categoryId, amountMinor: split.amountMinor }
  })
  const findAccount = (id?: string): Account => {
    const account = snapshot.accounts.find((item) => item.id === id && !item.isArchived)
    if (!account) throw new Error('Choose an active account.')
    assertSameCurrency(account.currency, input.currency)
    return account
  }
  if (input.type === 'expense' || input.type === 'income') {
    const account = findAccount(input.accountId)
    legs.push({ id: uuid(), accountId: account.id, amountMinor: input.type === 'expense' ? -input.amountMinor : input.amountMinor, currency: input.currency })
    if (!splits.length) throw new Error('Choose a category for this transaction.')
    const splitTotal = splits.reduce((sum, split) => sum + split.amountMinor, 0n)
    if (splitTotal !== input.amountMinor) throw new Error('Category split amounts must add up to the transaction total.')
    const kind = input.type === 'expense' ? 'expense' : 'income'
    for (const split of splits) {
      const category = snapshot.categories.find((item) => item.id === split.categoryId && item.kind === kind && !item.isArchived)
      if (!category) throw new Error(`Choose a valid ${kind} category.`)
    }
  } else if (input.type === 'transfer') {
    const from = findAccount(input.accountId)
    const to = findAccount(input.destinationAccountId)
    if (from.id === to.id) throw new Error('Choose two different accounts for a transfer.')
    legs.push(
      { id: uuid(), accountId: from.id, amountMinor: -input.amountMinor, currency: input.currency },
      { id: uuid(), accountId: to.id, amountMinor: input.amountMinor, currency: input.currency }
    )
    splits.length = 0
  } else if (input.type === 'adjustment') {
    const account = findAccount(input.accountId)
    if (!input.reason?.trim()) throw new Error('An adjustment requires a reason.')
    legs.push({ id: uuid(), accountId: account.id, amountMinor: input.amountMinor, currency: input.currency })
    splits.length = 0
  } else {
    throw new Error('Unsupported transaction type.')
  }
  return {
    id: uuid(), type: input.type, amountMinor: input.amountMinor, currency: input.currency,
    occurredAt: input.occurredAt, description: input.description?.trim() || (input.type === 'expense' ? 'Expense' : input.type === 'income' ? 'Income' : input.type === 'transfer' ? 'Transfer' : 'Adjustment'),
    merchant: input.merchant?.trim() || null, notes: input.notes?.trim() || (input.type === 'adjustment' ? input.reason?.trim() ?? null : null),
    legs, splits, createdAt: timestamp, updatedAt: timestamp, version: 1, correctionOf: null, status: 'posted'
  }
}

export function calculateAccountBalance(account: Account, transactions: TransactionAggregate[]): bigint {
  return transactions.reduce((balance, transaction) => {
    const change = transaction.legs.filter((leg) => leg.accountId === account.id).reduce((sum, leg) => sum + leg.amountMinor, 0n)
    return balance + change
  }, account.openingBalanceMinor)
}

export function sumByCurrency(values: Array<{ currency: string; minor: bigint }>): Map<string, bigint> {
  const result = new Map<string, bigint>()
  for (const value of values) result.set(value.currency, (result.get(value.currency) ?? 0n) + value.minor)
  return result
}

export function monthKey(date: string | Date = new Date()): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function transactionMonthTotal(transactions: TransactionAggregate[], month: string, type: 'expense' | 'income', currency: string): bigint {
  return transactions.filter((item) => item.type === type && item.currency === currency && item.occurredAt.slice(0, 7) === month)
    .reduce((sum, item) => sum + item.amountMinor, 0n)
}

export function categoryActual(transactions: TransactionAggregate[], categoryId: string, month: string, currency: string): bigint {
  return transactions.filter((item) => item.type === 'expense' && item.currency === currency && item.occurredAt.slice(0, 7) === month)
    .reduce((sum, item) => sum + item.splits.filter((split) => split.categoryId === categoryId).reduce((subtotal, split) => subtotal + split.amountMinor, 0n), 0n)
}

export function assertTransactionInvariants(transaction: TransactionAggregate, accounts: Account[], categories: Category[]): void {
  if (typeof transaction.amountMinor !== 'bigint' || transaction.amountMinor <= 0n) throw new Error('Transaction amount must be positive.')
  assertMinorUnitRange(transaction.amountMinor, 'Transaction amount')
  if (!Number.isInteger(transaction.version) || transaction.version < 1) throw new Error('Transaction version is invalid.')
  if (!Object.hasOwn(CURRENCY_EXPONENT, transaction.currency)) throw new Error('Unsupported transaction currency.')
  if (!Number.isFinite(Date.parse(transaction.occurredAt)) || !Number.isFinite(Date.parse(transaction.createdAt)) || !Number.isFinite(Date.parse(transaction.updatedAt))) throw new Error('Transaction date is invalid.')
  if (!transaction.description.trim() || transaction.description.length > 160) throw new Error('Transaction description is invalid.')
  if (!Array.isArray(transaction.legs) || !Array.isArray(transaction.splits)) throw new Error('Transaction movements are invalid.')
  if (transaction.legs.length === 0) throw new Error('A transaction must contain at least one account movement.')

  for (const leg of transaction.legs) {
    const account = accounts.find((item) => item.id === leg.accountId)
    if (!account) throw new Error('Transaction references an unknown account.')
    assertSameCurrency(account.currency, leg.currency)
    assertSameCurrency(transaction.currency, leg.currency)
    if (leg.amountMinor === 0n) throw new Error('Account movements cannot be zero.')
    assertMinorUnitRange(leg.amountMinor, 'Account movement')
  }

  if (transaction.type === 'transfer') {
    if (transaction.legs.length !== 2 || transaction.splits.length !== 0) throw new Error('A transfer must have two movements and no category splits.')
    const [from, to] = transaction.legs
    if (from.accountId === to.accountId || from.amountMinor !== -transaction.amountMinor || to.amountMinor !== transaction.amountMinor) {
      throw new Error('Transfer movements must be equal, opposite and on different accounts.')
    }
    assertSameCurrency(from.currency, to.currency)
  } else if (transaction.type === 'expense' || transaction.type === 'income') {
    if (transaction.legs.length !== 1) throw new Error('Income and expenses must have exactly one account movement.')
    const expectedLeg = transaction.type === 'expense' ? -transaction.amountMinor : transaction.amountMinor
    if (transaction.legs[0].amountMinor !== expectedLeg) throw new Error('Account movement sign or amount does not match the transaction type.')
    if (transaction.splits.length === 0 || transaction.splits.some((split) => split.amountMinor <= 0n)) {
      throw new Error('Category splits must be positive and cannot be empty.')
    }
    for (const split of transaction.splits) assertMinorUnitRange(split.amountMinor, 'Category split amount')
    const splitTotal = transaction.splits.reduce((sum, split) => sum + split.amountMinor, 0n)
    if (splitTotal !== transaction.amountMinor) throw new Error('Category splits must equal the transaction amount.')
    for (const split of transaction.splits) {
      if (!categories.some((category) => category.id === split.categoryId && category.kind === transaction.type)) {
        throw new Error('Category type does not match the transaction.')
      }
    }
  } else if (transaction.type === 'adjustment') {
    if (transaction.legs.length !== 1 || transaction.splits.length !== 0 || !transaction.notes?.trim()) {
      throw new Error('Adjustment requires one account movement and a reason.')
    }
    const movement = transaction.legs[0].amountMinor
    if ((movement < 0n ? -movement : movement) !== transaction.amountMinor) {
      throw new Error('Adjustment movement must equal the adjustment amount.')
    }
  } else {
    throw new Error('Unsupported transaction type.')
  }
}

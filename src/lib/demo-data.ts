import { monthKey, type Account, type Budget, type Category, type FinanceSnapshot, type TransactionAggregate, type Workspace } from '@domain'

function uuid(): string {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure UUID generation is unavailable in this environment.')
  return globalThis.crypto.randomUUID()
}

function isoDate(daysAgo: number, hour = 12): string {
  const d = new Date()
  d.setHours(hour, 0, 0, 0)
  d.setDate(d.getDate() - daysAgo)
  return d.toISOString()
}

function monthOffset(monthsAgo: number): string {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - monthsAgo)
  return monthKey(d)
}

function tx(input: {
  type: TransactionAggregate['type']
  amountMinor: bigint
  currency: TransactionAggregate['currency']
  daysAgo: number
  hour?: number
  description: string
  merchant?: string | null
  accountId?: string
  toAccountId?: string
  categoryId?: string
  note?: string | null
}): TransactionAggregate {
  const id = uuid()
  const occurredAt = isoDate(input.daysAgo, input.hour ?? 12)
  const createdAt = occurredAt
  const legs = input.type === 'transfer'
    ? [
        { id: uuid(), accountId: input.accountId!, amountMinor: -input.amountMinor, currency: input.currency },
        { id: uuid(), accountId: input.toAccountId!, amountMinor: input.amountMinor, currency: input.currency },
      ]
    : [
        {
          id: uuid(),
          accountId: input.accountId!,
          amountMinor: input.type === 'expense' ? -input.amountMinor : input.amountMinor,
          currency: input.currency,
        },
      ]

  const splits = input.type === 'transfer' || input.type === 'adjustment' || !input.categoryId
    ? []
    : [{ id: uuid(), categoryId: input.categoryId, amountMinor: input.amountMinor }]

  return {
    id,
    type: input.type,
    amountMinor: input.amountMinor,
    currency: input.currency,
    occurredAt,
    description: input.description,
    merchant: input.merchant ?? null,
    notes: input.note ?? null,
    legs,
    splits,
    createdAt,
    updatedAt: createdAt,
    version: 1,
    correctionOf: null,
    status: 'posted',
  }
}

export function createDemoFinanceSnapshot(workspace: Workspace, categories: Category[]): FinanceSnapshot {
  const now = new Date().toISOString()
  const base = workspace.baseCurrency
  const byName = (name: string): string => {
    const found = categories.find((c) => c.name === name && c.kind === 'expense' && !c.isArchived)
    if (found) return found.id
    const fallback = categories.find((c) => c.kind === 'expense' && !c.isArchived)
    if (!fallback) throw new Error('No expense category available for demo data.')
    return fallback.id
  }
  const incomeName = (name: string): string => {
    const found = categories.find((c) => c.name === name && c.kind === 'income' && !c.isArchived)
    if (found) return found.id
    const fallback = categories.find((c) => c.kind === 'income' && !c.isArchived)
    if (!fallback) throw new Error('No income category available for demo data.')
    return fallback.id
  }

  const main: Account = {
    id: uuid(), name: 'Main account', type: 'bank', currency: base, openingBalanceMinor: 245000n,
    openingDate: '2025-01-01', icon: 'landmark', color: '#6257e8', isArchived: false, includeInNetWorth: true, version: 1, createdAt: now, updatedAt: now,
  }
  const cash: Account = {
    id: uuid(), name: 'Cash wallet', type: 'cash', currency: base, openingBalanceMinor: 18000n,
    openingDate: '2025-01-01', icon: 'wallet', color: '#24976c', isArchived: false, includeInNetWorth: true, version: 1, createdAt: now, updatedAt: now,
  }
  const savings: Account = {
    id: uuid(), name: 'Savings', type: 'savings', currency: base, openingBalanceMinor: 520000n,
    openingDate: '2025-01-01', icon: 'piggy-bank', color: '#3b82c4', isArchived: false, includeInNetWorth: true, version: 1, createdAt: now, updatedAt: now,
  }
  const usdCard: Account = {
    id: uuid(), name: 'USD card', type: 'bank', currency: 'USD', openingBalanceMinor: 90000n,
    openingDate: '2025-01-01', icon: 'credit-card', color: '#c58a3d', isArchived: false, includeInNetWorth: true, version: 1, createdAt: now, updatedAt: now,
  }

  const accounts = [main, cash, savings, usdCard]

  const transactions: TransactionAggregate[] = [
    tx({ type: 'income', amountMinor: 320000n, currency: base, daysAgo: 2, hour: 9, description: 'Salary', merchant: 'Employer', accountId: main.id, categoryId: incomeName('Salary') }),
    tx({ type: 'income', amountMinor: 45000n, currency: base, daysAgo: 18, hour: 14, description: 'Freelance project', merchant: 'Design client', accountId: main.id, categoryId: incomeName('Freelance') }),
    tx({ type: 'expense', amountMinor: 85000n, currency: base, daysAgo: 1, hour: 10, description: 'Rent payment', merchant: 'Landlord', accountId: main.id, categoryId: byName('Housing') }),
    tx({ type: 'expense', amountMinor: 12450n, currency: base, daysAgo: 1, hour: 18, description: 'Groceries', merchant: 'Fresh Market', accountId: main.id, categoryId: byName('Groceries') }),
    tx({ type: 'expense', amountMinor: 3890n, currency: base, daysAgo: 3, hour: 13, description: 'Lunch', merchant: 'Cafe', accountId: cash.id, categoryId: byName('Dining out') }),
    tx({ type: 'expense', amountMinor: 5600n, currency: base, daysAgo: 4, hour: 8, description: 'Metro pass', merchant: 'City Transport', accountId: main.id, categoryId: byName('Transport') }),
    tx({ type: 'expense', amountMinor: 2499n, currency: base, daysAgo: 5, hour: 20, description: 'Streaming subscription', merchant: 'Netflix', accountId: main.id, categoryId: byName('Subscriptions') }),
    tx({ type: 'expense', amountMinor: 7999n, currency: base, daysAgo: 6, hour: 19, description: 'Pharmacy', merchant: 'Pharma', accountId: main.id, categoryId: byName('Lifestyle') }),
    tx({ type: 'expense', amountMinor: 1590n, currency: base, daysAgo: 7, hour: 16, description: 'Coffee beans', merchant: 'Coffee shop', accountId: cash.id, categoryId: byName('Dining out') }),
    tx({ type: 'expense', amountMinor: 22000n, currency: base, daysAgo: 9, hour: 12, description: 'Home supplies', merchant: 'Home Store', accountId: main.id, categoryId: byName('Housing') }),
    tx({ type: 'expense', amountMinor: 6700n, currency: base, daysAgo: 11, hour: 17, description: 'Taxi', merchant: 'City Taxi', accountId: main.id, categoryId: byName('Transport') }),
    tx({ type: 'expense', amountMinor: 14500n, currency: base, daysAgo: 14, hour: 15, description: 'Dinner with friends', merchant: 'Restaurant', accountId: main.id, categoryId: byName('Dining out') }),
    tx({ type: 'transfer', amountMinor: 50000n, currency: base, daysAgo: 12, hour: 11, description: 'Monthly savings', accountId: main.id, toAccountId: savings.id }),
    tx({ type: 'income', amountMinor: 12000n, currency: base, daysAgo: 20, hour: 10, description: 'Gift', merchant: 'Family', accountId: cash.id, categoryId: incomeName('Other income') }),
    tx({ type: 'expense', amountMinor: 9800n, currency: base, daysAgo: 24, hour: 13, description: 'Books', merchant: 'Bookstore', accountId: main.id, categoryId: byName('Shopping') }),
    tx({ type: 'expense', amountMinor: 3500n, currency: base, daysAgo: 28, hour: 18, description: 'Cinema', merchant: 'Cinema City', accountId: cash.id, categoryId: byName('Lifestyle') }),
    // previous months for charts
    tx({ type: 'income', amountMinor: 320000n, currency: base, daysAgo: 35, hour: 9, description: 'Salary', merchant: 'Employer', accountId: main.id, categoryId: incomeName('Salary') }),
    tx({ type: 'expense', amountMinor: 85000n, currency: base, daysAgo: 34, hour: 10, description: 'Rent payment', merchant: 'Landlord', accountId: main.id, categoryId: byName('Housing') }),
    tx({ type: 'expense', amountMinor: 42000n, currency: base, daysAgo: 33, hour: 18, description: 'Groceries', merchant: 'Fresh Market', accountId: main.id, categoryId: byName('Groceries') }),
    tx({ type: 'expense', amountMinor: 16000n, currency: base, daysAgo: 40, hour: 17, description: 'Dining out', merchant: 'Restaurant', accountId: main.id, categoryId: byName('Dining out') }),
    tx({ type: 'income', amountMinor: 315000n, currency: base, daysAgo: 65, hour: 9, description: 'Salary', merchant: 'Employer', accountId: main.id, categoryId: incomeName('Salary') }),
    tx({ type: 'expense', amountMinor: 85000n, currency: base, daysAgo: 64, hour: 10, description: 'Rent payment', merchant: 'Landlord', accountId: main.id, categoryId: byName('Housing') }),
    tx({ type: 'expense', amountMinor: 38000n, currency: base, daysAgo: 62, hour: 18, description: 'Groceries', merchant: 'Fresh Market', accountId: main.id, categoryId: byName('Groceries') }),
    tx({ type: 'expense', amountMinor: 9000n, currency: base, daysAgo: 58, hour: 12, description: 'Transport', merchant: 'City Transport', accountId: main.id, categoryId: byName('Transport') }),
    // USD sample
    tx({ type: 'expense', amountMinor: 1299n, currency: 'USD', daysAgo: 8, hour: 10, description: 'App subscription', merchant: 'Apple', accountId: usdCard.id, categoryId: byName('Subscriptions') }),
  ]

  const currentMonth = monthOffset(0)
  const allocations = [
    { categoryId: byName('Housing'), amountMinor: 90000n },
    { categoryId: byName('Groceries'), amountMinor: 45000n },
    { categoryId: byName('Dining out'), amountMinor: 25000n },
    { categoryId: byName('Transport'), amountMinor: 15000n },
    { categoryId: byName('Subscriptions'), amountMinor: 6000n },
    { categoryId: byName('Lifestyle'), amountMinor: 12000n },
  ].filter((a, index, list) => a.categoryId && a.amountMinor > 0n && list.findIndex((x) => x.categoryId === a.categoryId) === index)

  const budgets: Budget[] = [
    {
      id: uuid(),
      month: currentMonth,
      currency: base,
      version: 1,
      createdAt: now,
      updatedAt: now,
      allocations,
    },
  ]

  return {
    workspace,
    accounts,
    categories,
    transactions,
    budgets,
    pendingSyncCount: 0,
  }
}

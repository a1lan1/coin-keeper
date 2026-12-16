import { describe, expect, it } from 'vitest'
import { createDefaultAccount, createDefaultWorkspace, DEFAULT_CATEGORIES, createTransaction, calculateAccountBalance, assertTransactionInvariants, transactionMonthTotal } from '@domain'
import type { FinanceSnapshot } from '@domain'

function snapshot(): FinanceSnapshot {
  const workspace = createDefaultWorkspace()
  const account = createDefaultAccount('EUR')
  account.openingBalanceMinor = 100000n
  return { workspace, accounts: [account], categories: DEFAULT_CATEGORIES, transactions: [], budgets: [], pendingSyncCount: 0 }
}

describe('financial domain', () => {
  it('creates an expense with a negative account movement and category split', () => {
    const state = snapshot()
    const transaction = createTransaction({
      type: 'expense', amountMinor: 2500n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: state.accounts[0].id, splits: [{ categoryId: '10000000-0000-4000-8000-000000000002', amountMinor: 2500n }]
    }, state)
    assertTransactionInvariants(transaction, state.accounts, state.categories)
    expect(transaction.legs[0].amountMinor).toBe(-2500n)
    expect(calculateAccountBalance(state.accounts[0], [transaction])).toBe(97500n)
  })

  it('creates income as a positive account movement and counts it as income', () => {
    const state = snapshot()
    const transaction = createTransaction({
      type: 'income', amountMinor: 125000n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: state.accounts[0].id, splits: [{ categoryId: '10000000-0000-4000-8000-000000000009', amountMinor: 125000n }]
    }, state)
    assertTransactionInvariants(transaction, state.accounts, state.categories)
    expect(transaction.legs[0].amountMinor).toBe(125000n)
    expect(calculateAccountBalance(state.accounts[0], [transaction])).toBe(225000n)
    expect(transactionMonthTotal([transaction], '2026-11', 'income', 'EUR')).toBe(125000n)
  })

  it('rejects an account whose currency differs from the transaction currency', () => {
    const state = snapshot()
    const usdAccount = { ...createDefaultAccount('USD'), name: 'USD account' }
    state.accounts.push(usdAccount)
    expect(() => createTransaction({
      type: 'expense', amountMinor: 100n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: usdAccount.id, splits: [{ categoryId: '10000000-0000-4000-8000-000000000002', amountMinor: 100n }]
    }, state)).toThrow('Currency mismatch')
  })

  it('rejects zero and negative transaction amounts', () => {
    const state = snapshot()
    for (const amountMinor of [0n, -1n]) {
      expect(() => createTransaction({
        type: 'expense', amountMinor, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
        accountId: state.accounts[0].id, splits: [{ categoryId: '10000000-0000-4000-8000-000000000002', amountMinor: 1n }]
      }, state)).toThrow('Amount must be greater than zero')
    }
  })

  it('rejects a split that does not equal the transaction amount', () => {
    const state = snapshot()
    expect(() => createTransaction({
      type: 'expense', amountMinor: 2500n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: state.accounts[0].id, splits: [{ categoryId: '10000000-0000-4000-8000-000000000002', amountMinor: 2400n }]
    }, state)).toThrow('add up to the transaction total')
  })



  it('rejects invalid adjustment movements', () => {
    const state = snapshot()
    const adjustment = createTransaction({
      type: 'adjustment', amountMinor: 500n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: state.accounts[0].id, reason: 'Balance correction'
    }, state)
    adjustment.legs[0].amountMinor = 400n
    expect(() => assertTransactionInvariants(adjustment, state.accounts, state.categories)).toThrow('Adjustment movement must equal')
  })

  it('rejects non-positive category splits even if their sum matches', () => {
    const state = snapshot()
    const transaction = createTransaction({
      type: 'expense', amountMinor: 2500n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: state.accounts[0].id,
      splits: [{ categoryId: '10000000-0000-4000-8000-000000000002', amountMinor: 2500n }]
    }, state)
    transaction.splits = [
      { ...transaction.splits[0], amountMinor: 2600n },
      { id: '00000000-0000-4000-8000-000000000099', categoryId: '10000000-0000-4000-8000-000000000003', amountMinor: -100n }
    ]
    expect(() => assertTransactionInvariants(transaction, state.accounts, state.categories)).toThrow('Category splits must be positive')
  })


  it('models credit-card debt as a negative balance and repayments as positive liability movements', () => {
    const state = snapshot()
    const bank = state.accounts[0]
    const card = { ...createDefaultAccount('EUR'), name: 'Credit card', type: 'credit-card' as const, openingBalanceMinor: -50_000n }
    state.accounts.push(card)

    const purchase = createTransaction({
      type: 'expense', amountMinor: 3_000n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: card.id, splits: [{ categoryId: '10000000-0000-4000-8000-000000000002', amountMinor: 3_000n }]
    }, state)
    const repayment = createTransaction({
      type: 'transfer', amountMinor: 10_000n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: bank.id, destinationAccountId: card.id
    }, state)

    expect(calculateAccountBalance(card, [purchase, repayment])).toBe(-43_000n)
    expect(calculateAccountBalance(bank, [purchase, repayment])).toBe(90_000n)
  })

  it('rejects transaction values that cannot be persisted in PostgreSQL BIGINT', () => {
    const state = snapshot()
    expect(() => createTransaction({
      type: 'expense', amountMinor: 9_223_372_036_854_775_808n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: state.accounts[0].id,
      splits: [{ categoryId: '10000000-0000-4000-8000-000000000002', amountMinor: 9_223_372_036_854_775_808n }]
    }, state)).toThrow('storage range')
  })

  it('keeps transfers out of income and expense totals', () => {
    const state = snapshot()
    const cash = { ...createDefaultAccount('EUR'), name: 'Cash' }
    state.accounts.push(cash)
    const transfer = createTransaction({ type: 'transfer', amountMinor: 1000n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z', accountId: state.accounts[0].id, destinationAccountId: cash.id }, state)
    expect(transfer.legs.reduce((sum, item) => sum + item.amountMinor, 0n)).toBe(0n)
    expect(transactionMonthTotal([transfer], '2026-11', 'expense', 'EUR')).toBe(0n)
    expect(transactionMonthTotal([transfer], '2026-11', 'income', 'EUR')).toBe(0n)
  })
})

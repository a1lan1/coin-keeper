const test = require('node:test')
const assert = require('node:assert/strict')
const defaultCategories = require('../packages/domain/default-categories.json')
const {
  MAX_BIGINT,
  validateAccountPayload,
  validateTransactionPayload,
  validateBudgetPayload,
  validateSnapshotPayload,
} = require('../electron/validation.cjs')

const now = '2026-11-27T12:00:00.000Z'
const workspaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const accountId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const transactionId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const legId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const splitId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const budgetId = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
const groceries = defaultCategories.find((category) => category.name === 'Groceries')

function account(overrides = {}) {
  return {
    id: accountId,
    name: 'Main account',
    type: 'bank',
    currency: 'EUR',
    openingBalanceMinor: 100_000n,
    openingDate: '2026-11-01',
    icon: 'landmark',
    color: '#6257e8',
    isArchived: false,
    includeInNetWorth: true,
    version: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function expense(overrides = {}) {
  return {
    id: transactionId,
    type: 'expense',
    amountMinor: 1_999n,
    currency: 'EUR',
    occurredAt: now,
    description: 'Groceries',
    merchant: null,
    notes: null,
    legs: [{ id: legId, accountId, amountMinor: -1_999n, currency: 'EUR' }],
    splits: [{ id: splitId, categoryId: groceries.id, amountMinor: 1_999n }],
    createdAt: now,
    updatedAt: now,
    version: 1,
    correctionOf: null,
    status: 'posted',
    ...overrides,
  }
}

function budget(overrides = {}) {
  return {
    id: budgetId,
    month: '2026-11',
    currency: 'EUR',
    allocations: [{ categoryId: groceries.id, amountMinor: 30_000n }],
    version: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function validationContext() {
  return {
    accounts: new Map([[accountId, account()]]),
    categories: new Map(defaultCategories.map((category) => [category.id, category])),
  }
}

function snapshot(overrides = {}) {
  return {
    workspace: {
      id: workspaceId,
      name: 'My finances',
      baseCurrency: 'EUR',
      locale: 'en-US',
      createdAt: now,
      schemaVersion: 1,
    },
    accounts: [account()],
    categories: defaultCategories,
    transactions: [expense()],
    budgets: [budget()],
    ...overrides,
  }
}

test('accepts a valid account and enforces PostgreSQL BIGINT limits', () => {
  assert.doesNotThrow(() => validateAccountPayload(account()))
  assert.doesNotThrow(() => validateAccountPayload(account({ openingBalanceMinor: -9_223_372_036_854_775_808n })))
  assert.throws(
    () => validateAccountPayload(account({ openingBalanceMinor: MAX_BIGINT + 1n })),
    /Invalid account payload/,
  )
})

test('accepts a valid expense and rejects inconsistent split totals', () => {
  assert.doesNotThrow(() => validateTransactionPayload(expense(), validationContext()))
  assert.throws(
    () => validateTransactionPayload(expense({ splits: [{ id: splitId, categoryId: groceries.id, amountMinor: 1_998n }] }), validationContext()),
    /Category splits must equal/,
  )
})

test('rejects unknown, archived or currency-mismatched accounts', () => {
  const context = validationContext()
  assert.throws(
    () => validateTransactionPayload(expense({ legs: [{ id: legId, accountId: '99999999-9999-4999-8999-999999999999', amountMinor: -1_999n, currency: 'EUR' }] }), context),
    /Account is missing/,
  )
  context.accounts.set(accountId, account({ isArchived: true }))
  assert.throws(() => validateTransactionPayload(expense(), context), /Account is missing/)
})

test('accepts multiple category split lines and rejects wrong category types', () => {
  const duplicate = expense({
    splits: [
      { id: splitId, categoryId: groceries.id, amountMinor: 999n },
      { id: '11111111-1111-4111-8111-111111111111', categoryId: groceries.id, amountMinor: 1_000n },
    ],
  })
  assert.doesNotThrow(() => validateTransactionPayload(duplicate, validationContext()))
  const incomeCategory = defaultCategories.find((category) => category.kind === 'income')
  assert.throws(
    () => validateTransactionPayload(expense({ splits: [{ id: splitId, categoryId: incomeCategory.id, amountMinor: 1_999n }] }), validationContext()),
    /Invalid category for this transaction/,
  )
})

test('rejects malformed or unbalanced transfers', () => {
  const cashId = '22222222-2222-4222-8222-222222222222'
  const context = validationContext()
  context.accounts.set(cashId, account({ id: cashId, name: 'Cash' }))
  const transfer = {
    ...expense(),
    type: 'transfer',
    splits: [],
    legs: [
      { id: legId, accountId, amountMinor: -1_999n, currency: 'EUR' },
      { id: '33333333-3333-4333-8333-333333333333', accountId: cashId, amountMinor: 1_999n, currency: 'EUR' },
    ],
  }
  assert.doesNotThrow(() => validateTransactionPayload(transfer, context))
  assert.throws(
    () => validateTransactionPayload({ ...transfer, legs: transfer.legs.map((leg, index) => index ? { ...leg, amountMinor: 1_998n } : leg) }, context),
    /Invalid transfer movements/,
  )
})

test('validates a complete backup snapshot and rejects duplicate budget periods', () => {
  assert.doesNotThrow(() => validateSnapshotPayload(snapshot()))
  assert.throws(
    () => validateSnapshotPayload(snapshot({ budgets: [budget(), budget({ id: '44444444-4444-4444-8444-444444444444' })] })),
    /Duplicate budget ID or month/,
  )
})

test('rejects archived categories in budgets and invalid dates', () => {
  const archived = { ...groceries, isArchived: true }
  const context = { categories: new Map([[archived.id, archived]]) }
  assert.throws(() => validateBudgetPayload(budget(), context), /unavailable expense category/)
  assert.throws(() => validateTransactionPayload(expense({ occurredAt: '2026-02-31T12:00:00.000Z' }), validationContext()), /Invalid transaction payload/)
})

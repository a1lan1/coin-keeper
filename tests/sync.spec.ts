import { describe, expect, it } from 'vitest'
import {
  createDefaultAccount,
  createDefaultWorkspace,
  createTransaction,
  DEFAULT_CATEGORIES,
  type FinanceSnapshot,
} from '@domain'
import { parseRemoteChange, validateRemoteChanges } from '@sync'

const workspaceId = '20000000-0000-4000-8000-000000000001'
const accountId = '20000000-0000-4000-8000-000000000002'

function createSnapshot(): FinanceSnapshot {
  const workspace = { ...createDefaultWorkspace(), id: workspaceId }
  const account = { ...createDefaultAccount('EUR'), id: accountId, openingBalanceMinor: 100_000n }
  return {
    workspace,
    accounts: [account],
    categories: DEFAULT_CATEGORIES,
    transactions: [],
    budgets: [],
    pendingSyncCount: 0,
  }
}

function toJsonSafe(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString()
  if (Array.isArray(value)) return value.map(toJsonSafe)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJsonSafe(item)]))
  }
  return value
}

describe('cloud sync boundary', () => {
  it('parses PostgreSQL BIGINT strings into exact bigint values', () => {
    const snapshot = createSnapshot()
    const account = snapshot.accounts[0]
    const change = parseRemoteChange({
      cursor: '9223372036854775807',
      aggregate_type: 'account',
      aggregate_id: account.id,
      aggregate_version: '1',
      payload: toJsonSafe(account),
    })

    if (change.aggregateType !== 'account') throw new Error('Expected an account change.')
    expect(change.aggregateType).toBe('account')
    expect(change.cursor).toBe('9223372036854775807')
    expect(change.payload.openingBalanceMinor).toBe(100_000n)
    validateRemoteChanges([change], snapshot)
  })

  it('rejects malformed or out-of-range cloud cursors', () => {
    const snapshot = createSnapshot()
    const account = snapshot.accounts[0]
    const base = {
      aggregate_type: 'account',
      aggregate_id: account.id,
      aggregate_version: 1,
      payload: toJsonSafe(account),
    }

    expect(() => parseRemoteChange({ ...base, cursor: '-1' })).toThrow('invalid cursor')
    expect(() => parseRemoteChange({ ...base, cursor: '9223372036854775808' })).toThrow('invalid cursor')
    expect(() => parseRemoteChange({ ...base, cursor: '1', aggregate_type: 'unknown' })).toThrow('Unsupported remote aggregate type')
  })

  it('validates remote transaction invariants before applying a change', () => {
    const snapshot = createSnapshot()
    const category = DEFAULT_CATEGORIES.find((item) => item.kind === 'expense')!
    const transaction = createTransaction({
      type: 'expense',
      amountMinor: 2_500n,
      currency: 'EUR',
      occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: snapshot.accounts[0].id,
      splits: [{ categoryId: category.id, amountMinor: 2_500n }],
    }, snapshot)

    const valid = parseRemoteChange({
      cursor: '1',
      aggregate_type: 'transaction',
      aggregate_id: transaction.id,
      aggregate_version: transaction.version,
      payload: toJsonSafe(transaction),
    })
    validateRemoteChanges([valid], snapshot)

    const tampered = toJsonSafe(transaction) as Record<string, unknown>
    tampered.splits = [{ ...(tampered.splits as Array<Record<string, unknown>>)[0], amountMinor: '1' }]
    const invalid = parseRemoteChange({
      cursor: '2',
      aggregate_type: 'transaction',
      aggregate_id: transaction.id,
      aggregate_version: transaction.version,
      payload: tampered,
    })

    expect(() => validateRemoteChanges([invalid], snapshot)).toThrow('Category splits must equal the transaction amount.')
  })
})

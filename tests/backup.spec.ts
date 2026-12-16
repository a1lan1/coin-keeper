import { describe, expect, it } from 'vitest'
import { createDefaultAccount, createDefaultWorkspace, createTransaction, DEFAULT_CATEGORIES, type FinanceSnapshot } from '@domain'
import { exportFinanceBackup, parseFinanceBackup } from '@application'

function sampleSnapshot(): FinanceSnapshot {
  const workspace = createDefaultWorkspace()
  const account = createDefaultAccount('EUR')
  const transaction = createTransaction({
    type: 'expense',
    amountMinor: 2599n,
    currency: 'EUR',
    occurredAt: '2026-11-27T10:00:00.000Z',
    accountId: account.id,
    splits: [{ categoryId: DEFAULT_CATEGORIES[1].id, amountMinor: 2599n }],
  }, {
    workspace,
    accounts: [account],
    categories: DEFAULT_CATEGORIES,
    transactions: [],
    budgets: [],
    pendingSyncCount: 0,
  })

  return {
    workspace,
    accounts: [account],
    categories: DEFAULT_CATEGORIES,
    transactions: [transaction],
    budgets: [{
      id: crypto.randomUUID(),
      month: '2026-11',
      currency: 'EUR',
      version: 1,
      createdAt: '2026-11-27T10:00:00.000Z',
      updatedAt: '2026-11-27T10:00:00.000Z',
      allocations: [{ categoryId: DEFAULT_CATEGORIES[1].id, amountMinor: 30000n }],
    }],
    pendingSyncCount: 3,
  }
}

describe('finance backup format', () => {
  it('round-trips money as integer minor units and excludes local sync counters', () => {
    const source = sampleSnapshot()
    const exported = exportFinanceBackup(source)
    const restored = parseFinanceBackup(exported)

    expect(JSON.parse(exported).format).toBe('coin-keeper-backup')
    expect(restored.transactions[0].amountMinor).toBe(2599n)
    expect(restored.transactions[0].legs[0].amountMinor).toBe(-2599n)
    expect(restored.budgets[0].allocations[0].amountMinor).toBe(30000n)
    expect(restored.pendingSyncCount).toBe(0)
  })

  it('restores backups written by the previous Personal Finance version', () => {
    const envelope = JSON.parse(exportFinanceBackup(sampleSnapshot())) as { format: string }
    envelope.format = 'personal-finance-backup'

    expect(() => parseFinanceBackup(JSON.stringify(envelope))).not.toThrow()
  })

  it('rejects a tampered expense whose category splits do not match the amount', () => {
    const source = sampleSnapshot()
    const envelope = JSON.parse(exportFinanceBackup(source)) as {
      data: { transactions: Array<{ splits: Array<{ amountMinor: string }> }> }
    }
    envelope.data.transactions[0].splits[0].amountMinor = '1'

    expect(() => parseFinanceBackup(JSON.stringify(envelope))).toThrow('Category splits must equal the transaction amount.')
  })


  it('rejects backup amounts outside the PostgreSQL BIGINT range', () => {
    const envelope = JSON.parse(exportFinanceBackup(sampleSnapshot())) as {
      data: { accounts: Array<{ openingBalanceMinor: string }> }
    }
    envelope.data.accounts[0].openingBalanceMinor = '9223372036854775808'
    expect(() => parseFinanceBackup(JSON.stringify(envelope))).toThrow('supported storage range')
  })

  it('rejects unsupported backup versions and oversized files', () => {
    expect(() => parseFinanceBackup('{"format":"coin-keeper-backup","version":2,"data":{}}')).toThrow('not a supported')
    expect(() => parseFinanceBackup(' '.repeat(25 * 1024 * 1024 + 1))).toThrow('too large')
  })
})

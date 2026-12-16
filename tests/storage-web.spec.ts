import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { DexieFinanceStorage } from '@storage-web'

const storage = new DexieFinanceStorage()

afterEach(async () => {
  await storage.clearLocalData()
})

describe('Dexie finance storage', () => {
  it('stores account changes in the outbox and acknowledges only versions covered by first link', async () => {
    const snapshot = await storage.initialize()
    const account = snapshot.accounts[0]

    const versionTwo = { ...account, version: 2, name: 'Main account renamed' }
    const versionThree = { ...versionTwo, version: 3, name: 'Main account renamed again' }

    await storage.saveAccount(versionTwo)
    await storage.saveAccount(versionThree)

    const queued = await storage.getPendingOutbox(10)
    expect(queued).toHaveLength(2)
    expect(queued.map((item) => item.payloadVersion)).toEqual([2, 3])
    expect(queued.map((item) => item.expectedVersion)).toEqual([1, 2])

    await storage.markAccountOutboxCovered([{ id: account.id, version: 2 }])

    const pending = await storage.getPendingOutbox(10)
    expect(pending).toHaveLength(1)
    expect(pending[0].aggregateType).toBe('account')
    expect((pending[0].payload as { version: number }).version).toBe(3)
  })

  it('treats imported backup aggregates as creates even when their local version is greater than one', async () => {
    const snapshot = await storage.initialize()
    const category = snapshot.categories.find((item) => item.kind === 'expense')!
    const budget = {
      id: crypto.randomUUID(),
      month: '2026-11',
      currency: snapshot.workspace.baseCurrency,
      allocations: [{ categoryId: category.id, amountMinor: 25_000n }],
      version: 4,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    await storage.importSnapshot({ ...snapshot, budgets: [budget] }, { syncMetadata: null, queueForSync: true })

    const queued = await storage.getPendingOutbox(10)
    const budgetMutation = queued.find((item) => item.aggregateType === 'budget')
    expect(budgetMutation?.payloadVersion).toBe(4)
    expect(budgetMutation?.expectedVersion).toBeNull()
  })

  it('uses the currently stored version as the expected version when updating a budget', async () => {
    const snapshot = await storage.initialize()
    const category = snapshot.categories.find((item) => item.kind === 'expense')!
    const now = new Date().toISOString()
    const budget = {
      id: crypto.randomUUID(),
      month: '2026-11',
      currency: snapshot.workspace.baseCurrency,
      allocations: [{ categoryId: category.id, amountMinor: 25_000n }],
      version: 1,
      createdAt: now,
      updatedAt: now,
    }
    await storage.saveBudget(budget)
    await storage.saveBudget({ ...budget, version: 2, updatedAt: new Date().toISOString() })

    const mutations = (await storage.getPendingOutbox(10)).filter((item) => item.aggregateType === 'budget')
    expect(mutations.map((item) => item.expectedVersion)).toEqual([null, 1])
  })


  it('rejects stale account and budget versions instead of silently overwriting newer local state', async () => {
    const snapshot = await storage.initialize()
    const account = snapshot.accounts[0]
    const updatedAccount = { ...account, version: 2, name: 'Updated once' }
    await storage.saveAccount(updatedAccount)
    await expect(storage.saveAccount(updatedAccount)).rejects.toThrow('changed elsewhere')

    const category = snapshot.categories.find((item) => item.kind === 'expense')!
    const now = new Date().toISOString()
    const budget = {
      id: crypto.randomUUID(), month: '2026-11', currency: snapshot.workspace.baseCurrency,
      allocations: [{ categoryId: category.id, amountMinor: 10_000n }], version: 1,
      createdAt: now, updatedAt: now,
    }
    await storage.saveBudget(budget)
    const versionTwo = { ...budget, version: 2, updatedAt: new Date().toISOString() }
    await storage.saveBudget(versionTwo)
    await expect(storage.saveBudget(versionTwo)).rejects.toThrow('changed elsewhere')
  })

  it('rejects two different budget aggregates for the same month', async () => {
    const snapshot = await storage.initialize()
    const category = snapshot.categories.find((item) => item.kind === 'expense')!
    const now = new Date().toISOString()
    const base = {
      month: '2026-11', currency: snapshot.workspace.baseCurrency,
      allocations: [{ categoryId: category.id, amountMinor: 10_000n }], version: 1,
      createdAt: now, updatedAt: now,
    }
    await storage.saveBudget({ ...base, id: crypto.randomUUID() })
    await expect(storage.saveBudget({ ...base, id: crypto.randomUUID() })).rejects.toThrow('already exists for this month')
  })

  it('does not acknowledge account mutations absent from the initial snapshot', async () => {
    const snapshot = await storage.initialize()
    const account = snapshot.accounts[0]
    await storage.saveAccount({ ...account, version: 2, name: 'Updated account' })

    await storage.markAccountOutboxCovered([])

    expect(await storage.getPendingOutbox(10)).toHaveLength(1)
  })
})

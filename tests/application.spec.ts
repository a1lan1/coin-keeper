import { describe, expect, it } from 'vitest'
import { createDefaultAccount, createDefaultWorkspace, DEFAULT_CATEGORIES, type FinanceSnapshot } from '@domain'
import { CreateTransactionUseCase, SaveBudgetUseCase, UpdateAccountUseCase } from '@application'
import type { FinanceStorage } from '@coin-keeper/storage-contracts'

function makeMemoryStorage(): FinanceStorage {
  const workspace = createDefaultWorkspace()
  const snapshot: FinanceSnapshot = {
    workspace, accounts: [createDefaultAccount('EUR')], categories: DEFAULT_CATEGORIES,
    transactions: [], budgets: [], pendingSyncCount: 0
  }
  return {
    initialize: async () => snapshot,
    exportSnapshot: async () => snapshot,
    saveTransaction: async (item) => { snapshot.transactions.push(item); snapshot.pendingSyncCount += 1 },
    saveAccount: async (item) => { snapshot.accounts.push(item); snapshot.pendingSyncCount += 1 },
    saveBudget: async (item) => { snapshot.budgets = [...snapshot.budgets.filter((budget) => budget.month !== item.month), item]; snapshot.pendingSyncCount += 1 },
    importSnapshot: async () => undefined,
    clearLocalData: async () => undefined,
    getPendingOutbox: async () => [],
    getQueuedAggregateRefs: async () => [],
    markAccountOutboxCovered: async () => undefined,
    markOutboxSynced: async () => undefined,
    markOutboxFailed: async () => undefined,
    applyRemoteChanges: async () => undefined,
    getSyncMetadata: async () => ({ cloudWorkspaceId: null, cloudUserId: null, cursor: '0' }),
    setSyncMetadata: async () => undefined
  }
}

describe('application use cases', () => {
  it('creates a locally persisted transaction through the finance storage port', async () => {
    const storage = makeMemoryStorage()
    const state = await storage.exportSnapshot()
    const useCase = new CreateTransactionUseCase(storage)
    const transaction = await useCase.execute({
      type: 'expense', amountMinor: 1250n, currency: 'EUR', occurredAt: '2026-11-27T10:00:00.000Z',
      accountId: state.accounts[0].id, splits: [{ categoryId: DEFAULT_CATEGORIES[1].id, amountMinor: 1250n }]
    })
    expect((await storage.exportSnapshot()).transactions[0].id).toBe(transaction.id)
  })

  it('updates only safe account settings and increments the optimistic version', async () => {
    const storage = makeMemoryStorage()
    const account = (await storage.exportSnapshot()).accounts[0]
    const useCase = new UpdateAccountUseCase(storage)

    const updated = await useCase.execute({
      id: account.id,
      name: 'Everyday account',
      icon: account.icon,
      color: '#123456',
      isArchived: true,
      includeInNetWorth: false,
    })

    expect(updated.version).toBe(account.version + 1)
    expect(updated.isArchived).toBe(true)
    await expect(useCase.execute({
      id: account.id,
      name: 'Invalid colour',
      icon: account.icon,
      color: 'red',
      isArchived: true,
      includeInNetWorth: false,
    })).rejects.toThrow('valid account colour')
  })

  it('uses UUID-compatible ids and updates a budget without duplicating its period', async () => {
    const storage = makeMemoryStorage()
    const useCase = new SaveBudgetUseCase(storage)
    const first = await useCase.execute({ month: '2026-11', allocations: [{ categoryId: DEFAULT_CATEGORIES[1].id, amount: '250.00' }] })
    const second = await useCase.execute({ month: '2026-11', allocations: [{ categoryId: DEFAULT_CATEGORIES[1].id, amount: '300.00' }] })
    const snapshot = await storage.exportSnapshot()
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/i)
    expect(second.id).toBe(first.id)
    expect(second.version).toBe(2)
    expect(snapshot.budgets).toHaveLength(1)
  })
})

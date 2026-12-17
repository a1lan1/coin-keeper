import Dexie, { type Table } from 'dexie'
import type { Account, Budget, Category, FinanceSnapshot, OutboxMutation, RemoteChange, SyncMetadata, TransactionAggregate, Workspace } from '@coin-keeper/domain'
import { createDefaultAccount, createDefaultWorkspace, DEFAULT_CATEGORIES } from '@coin-keeper/domain'
import type { ExchangeRateSnapshotRecord, FinanceStorage } from '@coin-keeper/storage-contracts'

class FinanceDatabase extends Dexie {
  workspaces!: Table<Workspace, string>
  accounts!: Table<Account, string>
  categories!: Table<Category, string>
  transactions!: Table<TransactionAggregate, string>
  budgets!: Table<Budget, string>
  outbox!: Table<OutboxMutation, string>
  metadata!: Table<{ key: string; value: string }, string>
  exchangeRates!: Table<ExchangeRateSnapshotRecord, string>

  constructor() {
    super('personal-finance-local')
    this.version(1).stores({
      workspaces: 'id',
      accounts: 'id, name, type, currency, isArchived, updatedAt',
      categories: 'id, name, kind, parentId, sortOrder, isArchived',
      transactions: 'id, occurredAt, type, currency, description',
      budgets: 'id, month, currency',
      outbox: 'id, workspaceId, aggregateType, aggregateId, status, createdAt' ,
      metadata: 'key'
    })
    this.version(2).stores({
      workspaces: 'id',
      accounts: 'id, name, type, currency, isArchived, updatedAt',
      categories: 'id, name, kind, parentId, sortOrder, isArchived',
      transactions: 'id, occurredAt, type, currency, description',
      budgets: 'id, month, currency',
      outbox: 'id, workspaceId, aggregateType, aggregateId, status, createdAt, nextAttemptAt',
      metadata: 'key'
    })
    this.version(3).stores({
      workspaces: 'id',
      accounts: 'id, name, type, currency, isArchived, updatedAt',
      categories: 'id, name, kind, parentId, sortOrder, isArchived',
      transactions: 'id, occurredAt, type, currency, description',
      budgets: 'id, month, currency',
      outbox: 'id, workspaceId, aggregateType, aggregateId, status, createdAt, nextAttemptAt',
      metadata: 'key',
      exchangeRates: 'base, fetchedAt'
    })
  }
}

const database = new FinanceDatabase()
const uuid = () => crypto.randomUUID()
async function createOutbox(aggregateType: OutboxMutation['aggregateType'], aggregateId: string, payload: { version?: number }, workspaceId: string, expectedVersion: number | null = null): Promise<OutboxMutation> {
  let device = await database.metadata.get('clientId')
  if (!device) { device = { key: 'clientId', value: uuid() }; await database.metadata.put(device) }
  return { id: uuid(), workspaceId, clientId: device.value, aggregateType, aggregateId, operation: 'upsert',
    idempotencyKey: uuid(), payloadVersion: Number.isSafeInteger(payload.version) ? payload.version! : 1, expectedVersion,
    payload, createdAt: new Date().toISOString(), attemptCount: 0, nextAttemptAt: null, status: 'pending', lastError: null }
}

export class DexieFinanceStorage implements FinanceStorage {
  async initialize(): Promise<FinanceSnapshot> {
    await database.transaction('rw', database.workspaces, database.accounts, database.categories, async () => {
      if (await database.workspaces.count() === 0) {
        const workspace = createDefaultWorkspace()
        await database.workspaces.add(workspace)
        await database.accounts.add(createDefaultAccount(workspace.baseCurrency))
        await database.categories.bulkAdd(DEFAULT_CATEGORIES)
      }
      if (await database.categories.count() === 0) await database.categories.bulkAdd(DEFAULT_CATEGORIES)
      if (await database.accounts.count() === 0) {
        const workspace = await database.workspaces.toCollection().first()
        if (workspace) await database.accounts.add(createDefaultAccount(workspace.baseCurrency))
      }
    })
    return this.exportSnapshot()
  }

  async exportSnapshot(): Promise<FinanceSnapshot> {
    const [workspace, accounts, categories, transactions, budgets, pendingSyncCount] = await Promise.all([
      database.workspaces.toCollection().first(), database.accounts.toArray(), database.categories.toArray(),
      database.transactions.toArray(), database.budgets.toArray(), database.outbox.toArray().then((items) => items.length)
    ])
    if (!workspace) throw new Error('Local workspace could not be initialized.')
    return { workspace, accounts, categories, transactions, budgets, pendingSyncCount }
  }

  async saveTransaction(transaction: TransactionAggregate): Promise<void> {
    await database.transaction('rw', database.transactions, database.outbox, database.workspaces, database.metadata, async () => {
      if (await database.transactions.get(transaction.id)) throw new Error('This transaction already exists.')
      const workspace = await database.workspaces.toCollection().first()
      if (!workspace) throw new Error('Workspace is missing.')
      await database.transactions.add(transaction)
      await database.outbox.add(await createOutbox('transaction', transaction.id, transaction, workspace.id))
    })
  }

  async saveAccount(account: Account): Promise<void> {
    await database.transaction('rw', database.accounts, database.outbox, database.workspaces, database.metadata, async () => {
      const workspace = await database.workspaces.toCollection().first()
      if (!workspace) throw new Error('Workspace is missing.')
      const previous = await database.accounts.get(account.id)
      if ((!previous && account.version !== 1) || (previous && account.version !== previous.version + 1)) {
        throw new Error('This account was changed elsewhere. Refresh the workspace and try again.')
      }
      await database.accounts.put(account)
      await database.outbox.add(await createOutbox('account', account.id, account, workspace.id, previous?.version ?? null))
    })
  }

  async saveBudget(budget: Budget): Promise<void> {
    await database.transaction('rw', database.budgets, database.outbox, database.workspaces, database.metadata, async () => {
      const workspace = await database.workspaces.toCollection().first()
      if (!workspace) throw new Error('Workspace is missing.')
      const previous = await database.budgets.get(budget.id)
      if ((!previous && budget.version !== 1) || (previous && budget.version !== previous.version + 1)) {
        throw new Error('This budget was changed elsewhere. Refresh the workspace and try again.')
      }
      const samePeriod = await database.budgets.where('month').equals(budget.month).first()
      if (samePeriod && samePeriod.id !== budget.id) throw new Error('A budget already exists for this month.')
      await database.budgets.put(budget)
      await database.outbox.add(await createOutbox('budget', budget.id, budget, workspace.id, previous?.version ?? null))
    })
  }

  async updateWorkspace(workspace: Workspace): Promise<void> {
    await database.workspaces.put(workspace)
  }

  async getExchangeRateSnapshot(base: string): Promise<ExchangeRateSnapshotRecord | null> {
    return (await database.exchangeRates.get(base)) ?? null
  }

  async saveExchangeRateSnapshot(snapshot: ExchangeRateSnapshotRecord): Promise<void> {
    await database.exchangeRates.put(snapshot)
  }

  async getPendingOutbox(limit = 50): Promise<OutboxMutation[]> {
    const now = Date.now()
    const items = await database.outbox.toArray()
    return items
      .filter((item) => item.status === 'pending' || (item.status === 'failed' && (!item.nextAttemptAt || Date.parse(item.nextAttemptAt) <= now)))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)
        || a.aggregateType.localeCompare(b.aggregateType)
        || a.aggregateId.localeCompare(b.aggregateId)
        || a.payloadVersion - b.payloadVersion
        || a.id.localeCompare(b.id))
      .slice(0, Math.max(1, limit))
  }

  async getQueuedAggregateRefs(): Promise<Array<Pick<OutboxMutation, 'aggregateType' | 'aggregateId'>>> {
    const queued = await database.outbox.toArray()
    return queued.map(({ aggregateType, aggregateId }) => ({ aggregateType, aggregateId }))
  }

  async markAccountOutboxCovered(snapshot: Array<{ id: string; version: number }>): Promise<void> {
    if (!snapshot.length) return
    const versions = new Map(snapshot.map((item) => [item.id, item.version]))
    await database.transaction('rw', database.outbox, async () => {
      const queued = await database.outbox.where('aggregateType').equals('account').toArray()
      const coveredIds = queued
        .filter((item) => {
          const coveredVersion = versions.get(item.aggregateId)
          const payload = item.payload as { version?: unknown }
          return coveredVersion !== undefined
            && typeof payload.version === 'number'
            && Number.isInteger(payload.version)
            && payload.version <= coveredVersion
        })
        .map((item) => item.id)
      if (coveredIds.length) await database.outbox.bulkDelete(coveredIds)
    })
  }

  async markOutboxSynced(id: string): Promise<void> {
    await database.outbox.delete(id)
  }

  async markOutboxFailed(id: string, message: string): Promise<void> {
    const item = await database.outbox.get(id)
    if (!item) return
    const attemptCount = item.attemptCount + 1
    const delayMs = Math.min(60 * 60 * 1000, 1000 * 2 ** Math.min(attemptCount, 10))
    await database.outbox.update(id, {
      status: 'failed',
      attemptCount,
      nextAttemptAt: new Date(Date.now() + delayMs).toISOString(),
      lastError: message.slice(0, 500)
    })
  }

  async applyRemoteChanges(changes: RemoteChange[]): Promise<void> {
    await database.transaction('rw', database.accounts, database.transactions, database.budgets, async () => {
      for (const change of changes) {
        if (change.aggregateType === 'account') {
          await database.accounts.put(change.payload as Account)
        } else if (change.aggregateType === 'transaction') {
          await database.transactions.put(change.payload as TransactionAggregate)
        } else if (change.aggregateType === 'budget') {
          await database.budgets.put(change.payload as Budget)
        }
      }
    })
  }

  async getSyncMetadata(): Promise<SyncMetadata> {
    const rows = await database.metadata.bulkGet(['cloudWorkspaceId', 'cloudUserId', 'syncCursor'])
    return {
      cloudWorkspaceId: rows[0]?.value ?? null,
      cloudUserId: rows[1]?.value ?? null,
      cursor: rows[2]?.value ?? '0'
    }
  }

  async setSyncMetadata(metadata: SyncMetadata): Promise<void> {
    await database.transaction('rw', database.metadata, async () => {
      await database.metadata.bulkPut([
        { key: 'cloudWorkspaceId', value: metadata.cloudWorkspaceId ?? '' },
        { key: 'cloudUserId', value: metadata.cloudUserId ?? '' },
        { key: 'syncCursor', value: metadata.cursor }
      ])
    })
  }

  private cloneForStorage<T>(value: T): T {
    return JSON.parse(JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? { __financeBigInt: item.toString() } : item), (_key, item) => {
      if (item && typeof item === 'object' && typeof (item as { __financeBigInt?: unknown }).__financeBigInt === 'string') {
        return BigInt((item as { __financeBigInt: string }).__financeBigInt)
      }
      return item
    }) as T
  }

  async importSnapshot(
    snapshot: FinanceSnapshot,
    options: { syncMetadata: SyncMetadata | null; queueForSync: boolean },
  ): Promise<void> {
    snapshot = this.cloneForStorage(snapshot)
    await database.transaction(
      'rw',
      [
        database.workspaces,
        database.accounts,
        database.categories,
        database.transactions,
        database.budgets,
        database.outbox,
        database.metadata,
      ],
      async () => {
        await Promise.all([
          database.workspaces.clear(),
          database.accounts.clear(),
          database.categories.clear(),
          database.transactions.clear(),
          database.budgets.clear(),
          database.outbox.clear(),
        ])
        await database.workspaces.put(snapshot.workspace)
        await database.accounts.bulkPut(snapshot.accounts)
        await database.categories.bulkPut(snapshot.categories)
        await database.transactions.bulkPut(snapshot.transactions)
        await database.budgets.bulkPut(snapshot.budgets)

        if (options.queueForSync) {
          for (const account of snapshot.accounts) {
            await database.outbox.add(await createOutbox('account', account.id, account, snapshot.workspace.id, null))
          }
          for (const transaction of snapshot.transactions) {
            await database.outbox.add(await createOutbox('transaction', transaction.id, transaction, snapshot.workspace.id, null))
          }
          for (const budget of snapshot.budgets) {
            await database.outbox.add(await createOutbox('budget', budget.id, budget, snapshot.workspace.id, null))
          }
        }

        const metadata = options.syncMetadata
        await database.metadata.bulkPut([
          { key: 'cloudWorkspaceId', value: metadata?.cloudWorkspaceId ?? '' },
          { key: 'cloudUserId', value: metadata?.cloudUserId ?? '' },
          { key: 'syncCursor', value: metadata?.cursor ?? '0' },
        ])
      },
    )
  }

  async clearLocalData(): Promise<void> {
    await database.delete()
    await database.open()
    await this.initialize()
  }
}

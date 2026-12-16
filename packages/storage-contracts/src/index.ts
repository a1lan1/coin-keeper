import type {
  Account,
  Budget,
  FinanceSnapshot,
  OutboxMutation,
  RemoteChange,
  SyncMetadata,
  TransactionAggregate,
  Workspace,
} from '@coin-keeper/domain'

export interface ExchangeRateSnapshotRecord {
  base: string
  rates: Record<string, number>
  fetchedAt: string
  source: string
}

/**
 * Persistence boundary shared by Web IndexedDB and Electron SQLite adapters.
 * Implementations must commit each aggregate and its outbox item atomically.
 */
export interface FinanceStorage {
  initialize(): Promise<FinanceSnapshot>
  saveTransaction(transaction: TransactionAggregate): Promise<void>
  saveAccount(account: Account): Promise<void>
  saveBudget(budget: Budget): Promise<void>
  updateWorkspace?(workspace: Workspace): Promise<void>
  getExchangeRateSnapshot?(base: string): Promise<ExchangeRateSnapshotRecord | null>
  saveExchangeRateSnapshot?(snapshot: ExchangeRateSnapshotRecord): Promise<void>
  exportSnapshot(): Promise<FinanceSnapshot>
  importSnapshot(
    snapshot: FinanceSnapshot,
    options: { syncMetadata: SyncMetadata | null; queueForSync: boolean },
  ): Promise<void>
  clearLocalData(): Promise<void>
  getPendingOutbox(limit?: number): Promise<OutboxMutation[]>
  getQueuedAggregateRefs(): Promise<Array<Pick<OutboxMutation, 'aggregateType' | 'aggregateId'>>>
  markAccountOutboxCovered(snapshot: Array<{ id: string; version: number }>): Promise<void>
  markOutboxSynced(id: string): Promise<void>
  markOutboxFailed(id: string, message: string): Promise<void>
  applyRemoteChanges(changes: RemoteChange[]): Promise<void>
  getSyncMetadata(): Promise<SyncMetadata>
  setSyncMetadata(metadata: SyncMetadata): Promise<void>
}

/** Narrow, validated IPC contract exposed to the Electron renderer. */
export interface DesktopFinanceBridge extends FinanceStorage {
  getSecureValue(key: string): Promise<string | null>
  setSecureValue(key: string, value: string): Promise<void>
  removeSecureValue(key: string): Promise<void>
}

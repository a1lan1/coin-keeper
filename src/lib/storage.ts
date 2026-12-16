import { DexieFinanceStorage } from '@storage-web'
import type { RemoteChange, SyncMetadata } from '@domain'
import type { FinanceStorage } from '@storage-contracts'

class DesktopFinanceStorage implements FinanceStorage {
  private bridge: NonNullable<Window['financeDesktop']>
  constructor(bridge: NonNullable<Window['financeDesktop']>) { this.bridge = bridge }
  initialize() { return this.bridge.initialize() }
  saveTransaction(value: Parameters<FinanceStorage['saveTransaction']>[0]) { return this.bridge.saveTransaction(value) }
  saveAccount(value: Parameters<FinanceStorage['saveAccount']>[0]) { return this.bridge.saveAccount(value) }
  saveBudget(value: Parameters<FinanceStorage['saveBudget']>[0]) { return this.bridge.saveBudget(value) }
  async updateWorkspace(value: { id: string; name: string; baseCurrency: string; locale: string; createdAt: string; schemaVersion: number }) {
    const bridge = this.bridge as unknown as { updateWorkspace: (workspace: typeof value) => Promise<void> }
    return await bridge.updateWorkspace(value)
  }
  async getExchangeRateSnapshot(base: string) {
    const bridge = this.bridge as unknown as { getExchangeRateSnapshot?: (base: string) => Promise<{ base: string; rates: Record<string, number>; fetchedAt: string; source: string } | null> }
    return (await bridge.getExchangeRateSnapshot?.(base)) ?? null
  }
  async saveExchangeRateSnapshot(snapshot: { base: string; rates: Record<string, number>; fetchedAt: string; source: string }) {
    const bridge = this.bridge as unknown as { saveExchangeRateSnapshot?: (snapshot: { base: string; rates: Record<string, number>; fetchedAt: string; source: string }) => Promise<void> }
    await bridge.saveExchangeRateSnapshot?.(snapshot)
  }
  exportSnapshot() { return this.bridge.exportSnapshot() }
  importSnapshot(value: Parameters<FinanceStorage['importSnapshot']>[0], options: Parameters<FinanceStorage['importSnapshot']>[1]) { return this.bridge.importSnapshot(value, options) }
  clearLocalData() { return this.bridge.clearLocalData() }
  getPendingOutbox(limit?: number) { return this.bridge.getPendingOutbox(limit) }
  markOutboxSynced(id: string) { return this.bridge.markOutboxSynced(id) }
  getQueuedAggregateRefs() { return this.bridge.getQueuedAggregateRefs() }
  markAccountOutboxCovered(snapshot: Array<{ id: string; version: number }>) { return this.bridge.markAccountOutboxCovered(snapshot) }
  markOutboxFailed(id: string, message: string) { return this.bridge.markOutboxFailed(id, message) }
  applyRemoteChanges(changes: RemoteChange[]) { return this.bridge.applyRemoteChanges(changes) }
  getSyncMetadata() { return this.bridge.getSyncMetadata() }
  setSyncMetadata(metadata: SyncMetadata) { return this.bridge.setSyncMetadata(metadata) }
  getSecureValue(key: string) { return this.bridge.getSecureValue(key) }
  setSecureValue(key: string, value: string) { return this.bridge.setSecureValue(key, value) }
  removeSecureValue(key: string) { return this.bridge.removeSecureValue(key) }
}

let instance: FinanceStorage | undefined
export function getFinanceStorage(): FinanceStorage {
  if (!instance) instance = window.financeDesktop ? new DesktopFinanceStorage(window.financeDesktop) : new DexieFinanceStorage()
  return instance
}

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('financeDesktop', {
  initialize: () => ipcRenderer.invoke('finance:initialize'),
  saveTransaction: (transaction) => ipcRenderer.invoke('finance:save-transaction', transaction),
  saveAccount: (account) => ipcRenderer.invoke('finance:save-account', account),
  saveBudget: (budget) => ipcRenderer.invoke('finance:save-budget', budget),
  updateWorkspace: (workspace) => ipcRenderer.invoke('finance:update-workspace', workspace),
  getExchangeRateSnapshot: (base) => ipcRenderer.invoke('finance:get-exchange-rate-snapshot', base),
  saveExchangeRateSnapshot: (snapshot) => ipcRenderer.invoke('finance:save-exchange-rate-snapshot', snapshot),
  exportSnapshot: () => ipcRenderer.invoke('finance:export-snapshot'),
  importSnapshot: (snapshot, options) => ipcRenderer.invoke('finance:import-snapshot', snapshot, options),
  clearLocalData: () => ipcRenderer.invoke('finance:clear-local-data'),
  getPendingOutbox: (limit) => ipcRenderer.invoke('finance:get-pending-outbox', limit),
  getQueuedAggregateRefs: () => ipcRenderer.invoke('finance:get-queued-aggregate-refs'),
  markAccountOutboxCovered: (snapshot) => ipcRenderer.invoke('finance:mark-account-outbox-covered', snapshot),
  markOutboxSynced: (id) => ipcRenderer.invoke('finance:mark-outbox-synced', id),
  markOutboxFailed: (id, message) => ipcRenderer.invoke('finance:mark-outbox-failed', id, message),
  applyRemoteChanges: (changes) => ipcRenderer.invoke('finance:apply-remote-changes', changes),
  getSyncMetadata: () => ipcRenderer.invoke('finance:get-sync-metadata'),
  setSyncMetadata: (metadata) => ipcRenderer.invoke('finance:set-sync-metadata', metadata),
  getSecureValue: (key) => ipcRenderer.invoke('finance:secure-get', key),
  setSecureValue: (key, value) => ipcRenderer.invoke('finance:secure-set', key, value),
  removeSecureValue: (key) => ipcRenderer.invoke('finance:secure-remove', key)
})

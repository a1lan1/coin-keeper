import { computed, ref, toRaw } from 'vue'
import { defineStore } from 'pinia'
import { calculateAccountBalance, monthKey, type Account, type AccountType, type Category, type CreateTransactionInput, type CurrencyCode, type FinanceSnapshot } from '@domain'
import { CreateAccountUseCase, CreateTransactionUseCase, SaveBudgetUseCase, UpdateAccountUseCase, exportFinanceBackup, parseFinanceBackup } from '@application'
import { createDemoFinanceSnapshot } from '@/lib/demo-data'
import { getFinanceStorage } from '@/lib/storage'
import type { FinanceStorage } from '@storage-contracts'

function notifyLocalWrite(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('finance:local-write'))
}

export const useFinanceStore = defineStore('finance', () => {
  const availableCurrencies: CurrencyCode[] = ['EUR', 'USD', 'RUB']
  const snapshot = ref<FinanceSnapshot | null>(null)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)
  const initialized = ref(false)
  const storage = getFinanceStorage()
  const createTransactionUseCase = new CreateTransactionUseCase(storage)
  const createAccountUseCase = new CreateAccountUseCase(storage)
  const saveBudgetUseCase = new SaveBudgetUseCase(storage)
  const updateAccountUseCase = new UpdateAccountUseCase(storage)

  const accounts = computed(() => snapshot.value?.accounts ?? [])
  const categories = computed(() => snapshot.value?.categories ?? [])
  const transactions = computed(() => snapshot.value?.transactions ?? [])
  const budgets = computed(() => snapshot.value?.budgets ?? [])
  const workspace = computed(() => snapshot.value?.workspace ?? null)
  const activeAccounts = computed(() => accounts.value.filter((account) => !account.isArchived))
  const todayMonth = computed(() => monthKey())
  const pendingSyncCount = computed(() => snapshot.value?.pendingSyncCount ?? 0)
  const currencyCodes = computed(() => {
    const used = [workspace.value?.baseCurrency, ...accounts.value.map((item) => item.currency)].filter(Boolean) as CurrencyCode[]
    return Array.from(new Set([...availableCurrencies, ...used]))
  })

  async function refresh() {
    snapshot.value = await storage.exportSnapshot()
  }

  async function initialize() {
    if (initialized.value || loading.value) return
    loading.value = true
    error.value = null
    try {
      snapshot.value = await storage.initialize()
      initialized.value = true
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'Unable to open local finance data.'
      throw cause
    } finally { loading.value = false }
  }

  async function createTransactionAction(input: CreateTransactionInput) {
    saving.value = true
    error.value = null
    try {
      const transaction = await createTransactionUseCase.execute(input)
      await refresh()
      notifyLocalWrite()
      return transaction
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'Could not save this transaction.'
      throw cause
    } finally { saving.value = false }
  }

  async function createAccountAction(input: { name: string; type: AccountType; currency: CurrencyCode; openingBalance: string; color: string }) {
    saving.value = true
    try {
      const account = await createAccountUseCase.execute(input)
      await refresh()
      notifyLocalWrite()
      return account
    } finally { saving.value = false }
  }

  async function updateAccountAction(account: Pick<Account, 'id' | 'name' | 'icon' | 'color' | 'isArchived' | 'includeInNetWorth'>) {
    saving.value = true
    try { await updateAccountUseCase.execute(account); await refresh(); notifyLocalWrite() }
    finally { saving.value = false }
  }

  async function createBudgetAction(input: { month: string; allocations: Array<{ categoryId: string; amount: string }> }) {
    saving.value = true
    try {
      const budget = await saveBudgetUseCase.execute(input)
      await refresh()
      notifyLocalWrite()
      return budget
    } finally { saving.value = false }
  }

  function balanceForAccount(account: Account): bigint {
    return calculateAccountBalance(account, transactions.value)
  }

  function categoryById(id: string): Category | undefined { return categories.value.find((category) => category.id === id) }

  function exportJson(): string {
    if (!snapshot.value) throw new Error('Nothing to export.')
    return exportFinanceBackup(snapshot.value)
  }

  async function importJson(text: string) {
    const restored = parseFinanceBackup(text)
    // A restored backup is a new local intent. Queue accounts, transactions and budgets.
    // During a first cloud link, account versions included in the initial snapshot are acknowledged.
    await storage.importSnapshot(restored, {
      syncMetadata: null,
      queueForSync: true,
    })
    await refresh()
    notifyLocalWrite()
  }

  async function clearLocalData() {
    await storage.clearLocalData()
    await refresh()
  }

  function cloneSnapshot<T>(value: T): T {
    return JSON.parse(JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? { __financeBigInt: item.toString() } : item), (_key, item) => {
      if (item && typeof item === 'object' && typeof (item as { __financeBigInt?: unknown }).__financeBigInt === 'string') {
        return BigInt((item as { __financeBigInt: string }).__financeBigInt)
      }
      return item
    }) as T
  }

  async function seedDemoData() {
    if (!snapshot.value) throw new Error('Workspace is not ready.')
    if (snapshot.value.transactions.length > 0 || snapshot.value.budgets.length > 0 || snapshot.value.accounts.length > 1) {
      throw new Error('Demo data can be loaded only into an empty workspace.')
    }
    const raw = toRaw(snapshot.value)
    const demo = createDemoFinanceSnapshot(cloneSnapshot(raw.workspace), cloneSnapshot(raw.categories))
    await storage.importSnapshot(cloneSnapshot(demo), { syncMetadata: null, queueForSync: true })
    await refresh()
    notifyLocalWrite()
  }

  async function updateBaseCurrency(currency: CurrencyCode) {
    if (!snapshot.value) throw new Error('Workspace is not ready.')
    if (!availableCurrencies.includes(currency)) throw new Error('Unsupported currency.')
    const nextWorkspace = { ...snapshot.value.workspace, baseCurrency: currency }
    const storageWithWorkspace = storage as FinanceStorage & { updateWorkspace?: (workspace: FinanceSnapshot['workspace']) => Promise<void> }
    if (typeof storageWithWorkspace.updateWorkspace === 'function') {
      await storageWithWorkspace.updateWorkspace(nextWorkspace)
    } else {
      await storage.importSnapshot({ ...snapshot.value, workspace: nextWorkspace }, { syncMetadata: null, queueForSync: false })
    }
    await refresh()
  }

  return {
    snapshot, loading, saving, error, initialized, accounts, categories, transactions, budgets, workspace,
    activeAccounts, todayMonth, pendingSyncCount, currencyCodes, initialize, refresh,
    createTransaction: createTransactionAction, createAccount: createAccountAction, updateAccount: updateAccountAction,
    createBudget: createBudgetAction, balanceForAccount, categoryById, exportJson, importJson, clearLocalData, seedDemoData, updateBaseCurrency
  }
})

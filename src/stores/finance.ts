import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { calculateAccountBalance, monthKey, type Account, type AccountType, type Category, type CreateTransactionInput, type CurrencyCode, type FinanceSnapshot } from '@domain'
import { CreateAccountUseCase, CreateTransactionUseCase, SaveBudgetUseCase, UpdateAccountUseCase, exportFinanceBackup, parseFinanceBackup } from '@application'
import { getFinanceStorage } from '@/lib/storage'

const currencyCodes: CurrencyCode[] = ['EUR', 'USD', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD']

function notifyLocalWrite(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('finance:local-write'))
}

export const useFinanceStore = defineStore('finance', () => {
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

  return {
    snapshot, loading, saving, error, initialized, accounts, categories, transactions, budgets, workspace,
    activeAccounts, todayMonth, pendingSyncCount, currencyCodes, initialize, refresh,
    createTransaction: createTransactionAction, createAccount: createAccountAction, updateAccount: updateAccountAction,
    createBudget: createBudgetAction, balanceForAccount, categoryById, exportJson, importJson, clearLocalData
  }
})

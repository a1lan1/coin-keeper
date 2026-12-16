import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js'
import { assertMinorUnitRange, assertTransactionInvariants, CURRENCY_EXPONENT, type Account,
  type Budget,
  type FinanceSnapshot,
  type OutboxMutation,
  type RemoteChange,
  type SyncMetadata,
  type TransactionAggregate,
} from '@coin-keeper/domain'
import type { FinanceStorage } from '@coin-keeper/storage-contracts'

export interface SyncServiceOptions {
  supabaseUrl: string
  supabaseAnonKey: string
  storage: FinanceStorage
  authStorage?: {
    getItem(key: string): Promise<string | null>
    setItem(key: string, value: string): Promise<void>
    removeItem(key: string): Promise<void>
  }
}

export interface SyncResult {
  pushed: number
  pulled: number
  failed: number
  requiresRemoteRestore?: boolean
  remoteWorkspaceName?: string
}

interface RemoteWorkspace {
  id: string
  name: string
  base_currency: string
}

interface RemoteSnapshot {
  workspace: Record<string, unknown>
  accounts: Array<Record<string, unknown>>
  categories: Array<Record<string, unknown>>
  transactions: Array<Record<string, unknown>>
  budgets: Array<Record<string, unknown>>
  cursor: string
}

const stringifyBigInts = (value: unknown): unknown => {
  if (typeof value === 'bigint') return value.toString()
  if (Array.isArray(value)) return value.map(stringifyBigInts)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stringifyBigInts(item)]))
  }
  return value
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function parseStoredMinor(value: unknown, field: string): bigint {
  if (typeof value !== 'string' && typeof value !== 'bigint' && !(typeof value === 'number' && Number.isSafeInteger(value))) {
    throw new Error(`The cloud ${field} is invalid.`)
  }
  if (typeof value === 'string' && !/^-?\d+$/.test(value)) throw new Error(`The cloud ${field} is invalid.`)
  const parsed = BigInt(String(value))
  assertMinorUnitRange(parsed, `Cloud ${field}`)
  return parsed
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value))
}

function parseAccount(raw: Record<string, unknown>): Account {
  if (!UUID_PATTERN.test(String(raw.id ?? ''))
    || typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 80
    || !['cash', 'bank', 'savings', 'credit-card', 'loan', 'other'].includes(String(raw.type))
    || typeof raw.currency !== 'string' || !Object.hasOwn(CURRENCY_EXPONENT, raw.currency)
    || !isIsoDate(raw.openingDate) || typeof raw.icon !== 'string' || !raw.icon.trim() || raw.icon.length > 50
    || typeof raw.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(raw.color)
    || typeof raw.isArchived !== 'boolean' || typeof raw.includeInNetWorth !== 'boolean'
    || !Number.isSafeInteger(raw.version) || Number(raw.version) < 1
    || !isIsoDate(raw.createdAt) || !isIsoDate(raw.updatedAt)) {
    throw new Error('The cloud workspace contains an invalid account.')
  }
  return {
    ...(raw as unknown as Account),
    openingBalanceMinor: parseStoredMinor(raw.openingBalanceMinor, 'account opening balance'),
  }
}

function parseTransaction(raw: Record<string, unknown>): TransactionAggregate {
  if (!UUID_PATTERN.test(String(raw.id ?? '')) || !Array.isArray(raw.legs) || !Array.isArray(raw.splits)) {
    throw new Error('The cloud workspace contains an invalid transaction.')
  }
  const legs = raw.legs.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('The cloud workspace contains an invalid account movement.')
    const leg = entry as Record<string, unknown>
    if (!UUID_PATTERN.test(String(leg.id ?? '')) || !UUID_PATTERN.test(String(leg.accountId ?? ''))
      || typeof leg.currency !== 'string' || !Object.hasOwn(CURRENCY_EXPONENT, leg.currency)) {
      throw new Error('The cloud workspace contains an invalid account movement.')
    }
    return { ...leg, amountMinor: parseStoredMinor(leg.amountMinor, 'account movement') }
  })
  const splits = raw.splits.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('The cloud workspace contains an invalid category split.')
    const split = entry as Record<string, unknown>
    if (!UUID_PATTERN.test(String(split.id ?? '')) || !UUID_PATTERN.test(String(split.categoryId ?? ''))) {
      throw new Error('The cloud workspace contains an invalid category split.')
    }
    return { ...split, amountMinor: parseStoredMinor(split.amountMinor, 'category split') }
  })
  return {
    ...(raw as unknown as TransactionAggregate),
    amountMinor: parseStoredMinor(raw.amountMinor, 'transaction amount'),
    legs: legs as TransactionAggregate['legs'],
    splits: splits as TransactionAggregate['splits'],
  }
}

function parseBudget(raw: Record<string, unknown>): Budget {
  if (!UUID_PATTERN.test(String(raw.id ?? ''))
    || typeof raw.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month)
    || typeof raw.currency !== 'string' || !Object.hasOwn(CURRENCY_EXPONENT, raw.currency)
    || !Number.isSafeInteger(raw.version) || Number(raw.version) < 1
    || !isIsoDate(raw.createdAt) || !isIsoDate(raw.updatedAt)
    || !Array.isArray(raw.allocations) || raw.allocations.length === 0) {
    throw new Error('The cloud workspace contains an invalid budget.')
  }
  const allocations = raw.allocations.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('The cloud workspace contains an invalid budget allocation.')
    const allocation = entry as Record<string, unknown>
    if (!UUID_PATTERN.test(String(allocation.categoryId ?? ''))) throw new Error('The cloud workspace contains an invalid budget allocation.')
    return { ...allocation, amountMinor: parseStoredMinor(allocation.amountMinor, 'budget allocation') }
  })
  return { ...(raw as unknown as Budget), allocations: allocations as Budget['allocations'] }
}

function assertSnapshotInvariants(snapshot: FinanceSnapshot): FinanceSnapshot {
  if (!UUID_PATTERN.test(snapshot.workspace.id) || typeof snapshot.workspace.name !== 'string'
    || !snapshot.workspace.name.trim() || snapshot.workspace.name.length > 80
    || !Object.hasOwn(CURRENCY_EXPONENT, snapshot.workspace.baseCurrency)
    || typeof snapshot.workspace.locale !== 'string' || !snapshot.workspace.locale.trim() || snapshot.workspace.locale.length > 40
    || !isIsoDate(snapshot.workspace.createdAt)
    || !Number.isSafeInteger(snapshot.workspace.schemaVersion) || snapshot.workspace.schemaVersion < 1) {
    throw new Error('The cloud workspace contains invalid metadata.')
  }
  const accountIds = new Set(snapshot.accounts.map((item) => item.id))
  const categoryIds = new Set(snapshot.categories.map((item) => item.id))
  if (accountIds.size !== snapshot.accounts.length || categoryIds.size !== snapshot.categories.length) {
    throw new Error('The cloud workspace contains duplicate account or category IDs.')
  }
  for (const category of snapshot.categories) {
    if (!UUID_PATTERN.test(category.id) || !category.name.trim() || category.name.length > 60
      || !['expense', 'income'].includes(category.kind) || typeof category.isArchived !== 'boolean'
      || !Number.isSafeInteger(category.sortOrder) || typeof category.icon !== 'string' || !category.icon.trim()
      || category.icon.length > 50 || typeof category.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(category.color)
      || !(category.parentId === null || UUID_PATTERN.test(category.parentId))) {
      throw new Error('The cloud workspace contains an invalid category.')
    }
  }
  const categoryIdsForParents = new Set(snapshot.categories.map((item) => item.id))
  if (snapshot.categories.some((item) => item.parentId && (!categoryIdsForParents.has(item.parentId) || item.parentId === item.id))) {
    throw new Error('The cloud workspace contains an invalid category hierarchy.')
  }
  for (const account of snapshot.accounts) {
    if (!UUID_PATTERN.test(account.id) || !account.name.trim() || account.name.length > 80 || !Object.hasOwn(CURRENCY_EXPONENT, account.currency)
      || !['cash', 'bank', 'savings', 'credit-card', 'loan', 'other'].includes(account.type)
      || !Number.isSafeInteger(account.version) || account.version < 1
      || typeof account.isArchived !== 'boolean' || typeof account.includeInNetWorth !== 'boolean'
      || !/^#[0-9a-f]{6}$/i.test(account.color) || !account.icon.trim()
      || !isIsoDate(account.openingDate) || !isIsoDate(account.createdAt) || !isIsoDate(account.updatedAt)) {
      throw new Error('The cloud workspace contains an invalid account.')
    }
  }
  const transactionIds = new Set<string>()
  for (const transaction of snapshot.transactions) {
    if (transactionIds.has(transaction.id)) throw new Error('The cloud workspace contains duplicate transaction IDs.')
    transactionIds.add(transaction.id)
    assertTransactionInvariants(transaction, snapshot.accounts, snapshot.categories)
  }
  const budgetIds = new Set<string>()
  for (const budget of snapshot.budgets) {
    if (budgetIds.has(budget.id) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(budget.month) || budget.currency !== snapshot.workspace.baseCurrency
      || !Number.isInteger(budget.version) || budget.version < 1 || budget.allocations.length === 0) {
      throw new Error('The cloud workspace contains an invalid or duplicate budget.')
    }
    if (!UUID_PATTERN.test(budget.id) || !isIsoDate(budget.createdAt) || !isIsoDate(budget.updatedAt)
      || snapshot.budgets.some((item) => item.id !== budget.id && item.month === budget.month)) {
      throw new Error('The cloud workspace contains an invalid or duplicate budget period.')
    }
    budgetIds.add(budget.id)
    const allocationIds = new Set<string>()
    for (const allocation of budget.allocations) {
      const category = snapshot.categories.find((item) => item.id === allocation.categoryId)
      if (allocationIds.has(allocation.categoryId) || !category || category.kind !== 'expense'
        || typeof allocation.amountMinor !== 'bigint' || allocation.amountMinor <= 0n) {
        throw new Error('The cloud workspace contains an invalid budget allocation.')
      }
      allocationIds.add(allocation.categoryId)
    }
  }
  return snapshot
}

const parseSnapshot = (raw: RemoteSnapshot): FinanceSnapshot => assertSnapshotInvariants({
  workspace: raw.workspace as unknown as FinanceSnapshot['workspace'],
  accounts: raw.accounts.map(parseAccount),
  categories: raw.categories as unknown as FinanceSnapshot['categories'],
  transactions: raw.transactions.map(parseTransaction),
  budgets: raw.budgets.map(parseBudget),
  pendingSyncCount: 0,
})

export function validateRemoteChanges(changes: RemoteChange[], current: FinanceSnapshot): void {
  const accounts = new Map(current.accounts.map((item) => [item.id, item]))
  const budgets = new Map(current.budgets.map((item) => [item.id, item]))
  for (const change of changes) {
    if (change.aggregateType === 'account') accounts.set(change.payload.id, change.payload)
    if (change.aggregateType === 'budget') budgets.set(change.payload.id, change.payload)
  }
  const accountList = [...accounts.values()]
  const budgetMonths = new Map<string, string>()
  for (const budget of budgets.values()) {
    const existingId = budgetMonths.get(budget.month)
    if (existingId && existingId !== budget.id) throw new Error('A cloud change conflicts with another budget for the same month.')
    budgetMonths.set(budget.month, budget.id)
  }
  for (const change of changes) {
    if (change.aggregateVersion !== change.payload.version || change.aggregateId !== change.payload.id) {
      throw new Error('A cloud change contains an inconsistent aggregate identity or version.')
    }
    if (change.aggregateType === 'account') {
      const account = change.payload
      if (!account.name.trim() || account.name.length > 80 || !Object.hasOwn(CURRENCY_EXPONENT, account.currency)
        || !['cash', 'bank', 'savings', 'credit-card', 'loan', 'other'].includes(account.type)) {
        throw new Error('A cloud change contains an invalid account.')
      }
    } else if (change.aggregateType === 'transaction') {
      assertTransactionInvariants(change.payload, accountList, current.categories)
    } else if (change.aggregateType === 'budget') {
      const budget = change.payload
      if (budget.currency !== current.workspace.baseCurrency || !/^\d{4}-(0[1-9]|1[0-2])$/.test(budget.month)) {
        throw new Error('A cloud change contains an invalid budget header.')
      }
      const categoryIds = new Set<string>()
      for (const allocation of budget.allocations) {
        const category = current.categories.find((item) => item.id === allocation.categoryId)
        if (categoryIds.has(allocation.categoryId) || !category || category.kind !== 'expense' || allocation.amountMinor <= 0n) {
          throw new Error('A cloud change contains an invalid budget allocation.')
        }
        categoryIds.add(allocation.categoryId)
      }
    }
  }
}

export const parseRemoteChange = (raw: Record<string, unknown>): RemoteChange => {
  const aggregateType = raw.aggregate_type as RemoteChange['aggregateType']
  const payload = raw.payload
  const cursor = raw.cursor
  const aggregateId = raw.aggregate_id
  const aggregateVersion = Number(raw.aggregate_version)

  if (!['account', 'transaction', 'budget'].includes(aggregateType)) {
    throw new Error(`Unsupported remote aggregate type: ${String(raw.aggregate_type)}`)
  }
  if (typeof cursor !== 'string' && typeof cursor !== 'number') {
    throw new Error('A cloud change contains an invalid cursor.')
  }
  const normalizedCursor = String(cursor)
  if (!/^[0-9]+$/.test(normalizedCursor) || BigInt(normalizedCursor) > 9_223_372_036_854_775_807n
    || typeof aggregateId !== 'string' || !aggregateId.trim()) {
    throw new Error('A cloud change contains an invalid cursor or aggregate ID.')
  }
  if (!Number.isSafeInteger(aggregateVersion) || aggregateVersion < 1) {
    throw new Error('A cloud change contains an invalid aggregate version.')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('A cloud change contains an invalid payload.')
  }

  const record = payload as Record<string, unknown>
  const common = { cursor: normalizedCursor, aggregateId, aggregateVersion }

  if (aggregateType === 'account') {
    return { ...common, aggregateType, payload: parseAccount(record) }
  }
  if (aggregateType === 'transaction') {
    return { ...common, aggregateType, payload: parseTransaction(record) }
  }
  return { ...common, aggregateType: 'budget', payload: parseBudget(record) }
}

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

function hasLocalData(snapshot: FinanceSnapshot): boolean {
  return snapshot.pendingSyncCount > 0
    || snapshot.transactions.length > 0
    || snapshot.budgets.length > 0
    || snapshot.accounts.length > 1
    || snapshot.accounts.some((account) => account.openingBalanceMinor !== 0n)
}

export class SupabaseSyncService {
  readonly client: SupabaseClient
  private readonly storage: FinanceStorage
  private syncing = false

  constructor(options: SyncServiceOptions) {
    this.storage = options.storage
    this.client = createClient(options.supabaseUrl, options.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        ...(options.authStorage ? { storage: options.authStorage } : {}),
      },
      global: { headers: { 'x-client-info': 'coin-keeper/0.2.0' } },
    })
  }

  async getSession(): Promise<Session | null> {
    const { data, error } = await this.client.auth.getSession()
    throwIfError(error)
    return data.session
  }

  async signUp(email: string, password: string): Promise<{ user: User | null; session: Session | null }> {
    const { data, error } = await this.client.auth.signUp({ email: email.trim(), password })
    throwIfError(error)
    return { user: data.user, session: data.session }
  }

  async signIn(email: string, password: string): Promise<Session> {
    const { data, error } = await this.client.auth.signInWithPassword({ email: email.trim(), password })
    throwIfError(error)
    if (!data.session) throw new Error('Authentication succeeded but no session was returned.')
    return data.session
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut()
    throwIfError(error)
  }

  onAuthStateChange(callback: (session: Session | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => callback(session))
    return () => data.subscription.unsubscribe()
  }

  async restoreCloudCopy(): Promise<void> {
    if (this.syncing) throw new Error('A synchronization is already running.')
    this.syncing = true
    try {
      const session = await this.getSession()
      if (!session?.user) throw new Error('Sign in before restoring a cloud workspace.')

      const metadata = await this.storage.getSyncMetadata()
      if (metadata.cloudUserId && metadata.cloudUserId !== session.user.id) {
        throw new Error('This local workspace is linked to another account. Sign in with the original account first.')
      }

      let workspaceId = metadata.cloudWorkspaceId
      if (!workspaceId) {
        const { data, error } = await this.client.rpc('list_my_workspaces')
        throwIfError(error)
        const workspaces = (data ?? []) as RemoteWorkspace[]
        if (workspaces.length !== 1) {
          throw new Error(workspaces.length === 0
            ? 'There is no cloud workspace to restore.'
            : 'This MVP supports one cloud workspace per account.')
        }
        workspaceId = workspaces[0].id
      }

      const remote = await this.fetchRemoteSnapshot(workspaceId)
      await this.storage.importSnapshot(remote.snapshot, {
        syncMetadata: {
          cloudWorkspaceId: workspaceId,
          cloudUserId: session.user.id,
          cursor: remote.cursor,
        },
        queueForSync: false,
      })
    } finally {
      this.syncing = false
    }
  }

  async syncNow(options: { replaceLocalWithRemote?: boolean } = {}): Promise<SyncResult> {
    if (this.syncing) throw new Error('A synchronization is already running.')
    this.syncing = true
    try {
      const session = await this.getSession()
      if (!session?.user) throw new Error('Sign in before starting cloud synchronization.')

      let snapshot = await this.storage.exportSnapshot()
      let metadata = await this.storage.getSyncMetadata()
      if (metadata.cloudUserId && metadata.cloudUserId !== session.user.id) {
        throw new Error('This local workspace is linked to another account. Sign in with the original account or reset this device workspace first.')
      }

      if (!metadata.cloudWorkspaceId) {
        const { data, error } = await this.client.rpc('list_my_workspaces')
        throwIfError(error)
        const workspaces = (data ?? []) as RemoteWorkspace[]
        if (workspaces.length > 1) throw new Error('This MVP supports one cloud workspace per account. Select or consolidate workspaces in a later version.')

        if (workspaces.length === 1 && workspaces[0].id !== snapshot.workspace.id) {
          const localHasData = hasLocalData(snapshot)
          if (localHasData && !options.replaceLocalWithRemote) {
            return {
              pushed: 0,
              pulled: 0,
              failed: 0,
              requiresRemoteRestore: true,
              remoteWorkspaceName: workspaces[0].name,
            }
          }
          const remote = await this.fetchRemoteSnapshot(workspaces[0].id)
          metadata = {
            cloudWorkspaceId: workspaces[0].id,
            cloudUserId: session.user.id,
            cursor: remote.cursor,
          }
          await this.storage.importSnapshot(remote.snapshot, { syncMetadata: metadata, queueForSync: false })
          snapshot = remote.snapshot
        } else if (workspaces.length === 1) {
          // A missing local link marker is ambiguous: this may be a restored backup or
          // an interrupted first link. Never merge two copies implicitly in this MVP.
          const localHasData = hasLocalData(snapshot)
          if (localHasData && !options.replaceLocalWithRemote) {
            return {
              pushed: 0,
              pulled: 0,
              failed: 0,
              requiresRemoteRestore: true,
              remoteWorkspaceName: workspaces[0].name,
            }
          }
          if (localHasData && options.replaceLocalWithRemote) {
            const remote = await this.fetchRemoteSnapshot(workspaces[0].id)
            metadata = { cloudWorkspaceId: workspaces[0].id, cloudUserId: session.user.id, cursor: remote.cursor }
            await this.storage.importSnapshot(remote.snapshot, { syncMetadata: metadata, queueForSync: false })
            snapshot = remote.snapshot
          } else {
            metadata = { cloudWorkspaceId: workspaces[0].id, cloudUserId: session.user.id, cursor: '0' }
            await this.storage.setSyncMetadata(metadata)
          }
        } else {
          const { error: linkError } = await this.client.rpc('link_personal_workspace', {
            p_workspace_id: snapshot.workspace.id,
            p_name: snapshot.workspace.name,
            p_base_currency: snapshot.workspace.baseCurrency,
            p_accounts: stringifyBigInts(snapshot.accounts),
            p_categories: snapshot.categories,
          })
          throwIfError(linkError)
          // The initial link RPC creates the accounts directly from this exact snapshot.
          // Acknowledge only account outbox versions covered by that snapshot; edits made
          // while the request was in flight remain queued and are pushed normally.
          await this.storage.markAccountOutboxCovered(
            snapshot.accounts.map(({ id, version }) => ({ id, version })),
          )
          metadata = { cloudWorkspaceId: snapshot.workspace.id, cloudUserId: session.user.id, cursor: '0' }
          await this.storage.setSyncMetadata(metadata)
        }
      }

      if (metadata.cloudWorkspaceId !== snapshot.workspace.id) {
        throw new Error('The local workspace ID does not match the linked cloud workspace.')
      }

      let pushed = 0
      let failed = 0
      const outbox = await this.storage.getPendingOutbox(100)
      for (const mutation of outbox) {
        try {
          await this.pushMutation(metadata.cloudWorkspaceId, mutation)
          await this.storage.markOutboxSynced(mutation.id)
          pushed += 1
        } catch (error) {
          failed += 1
          await this.storage.markOutboxFailed(
            mutation.id,
            error instanceof Error ? error.message : 'Unknown synchronization error.',
          )
        }
      }

      const pulled = await this.pullChanges(metadata)
      return { pushed, pulled, failed }
    } finally {
      this.syncing = false
    }
  }

  private async fetchRemoteSnapshot(workspaceId: string): Promise<{ snapshot: FinanceSnapshot; cursor: string }> {
    const { data, error } = await this.client.rpc('get_workspace_snapshot', { p_workspace_id: workspaceId })
    throwIfError(error)
    if (!data || typeof data !== 'object') throw new Error('The cloud workspace returned an invalid snapshot.')
    const raw = data as RemoteSnapshot
    const cursor = String(raw.cursor ?? '0')
    if (!/^[0-9]+$/.test(cursor) || BigInt(cursor) > 9_223_372_036_854_775_807n) {
      throw new Error('The cloud workspace returned an invalid synchronization cursor.')
    }
    return { snapshot: parseSnapshot(raw), cursor }
  }

  private async pushMutation(workspaceId: string, mutation: OutboxMutation): Promise<void> {
    const payload = stringifyBigInts(mutation.payload)
    const common = {
      p_workspace_id: workspaceId,
      p_idempotency_key: mutation.idempotencyKey,
    }
    if (mutation.aggregateType === 'transaction') {
      const { error } = await this.client.rpc('create_transaction_atomic', {
        ...common,
        p_payload: payload,
      })
      throwIfError(error)
      return
    }
    if (mutation.aggregateType === 'account') {
      const { error } = await this.client.rpc('upsert_account_atomic', {
        ...common,
        p_expected_version: mutation.expectedVersion,
        p_payload: payload,
      })
      throwIfError(error)
      return
    }
    const { error } = await this.client.rpc('upsert_budget_atomic', {
      ...common,
      p_expected_version: mutation.expectedVersion,
      p_payload: payload,
    })
    throwIfError(error)
  }

  private async pullChanges(metadata: SyncMetadata): Promise<number> {
    const workspaceId = metadata.cloudWorkspaceId
    if (!workspaceId) return 0
    let cursor = metadata.cursor
    let pulled = 0
    // Never let an incoming change overwrite an aggregate that still has local work in the outbox.
    // A version mismatch is surfaced as a failed upload; the user can retain/export the local copy.
    const queuedRefs = await this.storage.getQueuedAggregateRefs()
    const protectedKeys = new Set(queuedRefs.map((item) => `${item.aggregateType}:${item.aggregateId}`))
    for (let page = 0; page < 20; page += 1) {
      const { data, error } = await this.client.rpc('pull_workspace_changes', {
        p_workspace_id: workspaceId,
        p_after_cursor: cursor,
        p_limit: 200,
      })
      throwIfError(error)
      const rows = (data ?? []) as Array<Record<string, unknown>>
      if (rows.length === 0) break
      const changes = rows.map(parseRemoteChange)
      const firstProtectedIndex = changes.findIndex((change) => protectedKeys.has(`${change.aggregateType}:${change.aggregateId}`))
      const safeChanges = firstProtectedIndex === -1 ? changes : changes.slice(0, firstProtectedIndex)
      if (safeChanges.length > 0) {
        const current = await this.storage.exportSnapshot()
        validateRemoteChanges(safeChanges, current)
        await this.storage.applyRemoteChanges(safeChanges)
        cursor = safeChanges[safeChanges.length - 1].cursor
        await this.storage.setSyncMetadata({ ...metadata, cursor })
        pulled += safeChanges.length
      }
      // Do not advance past a remote update for an aggregate with unacknowledged local work.
      // Keeping the cursor before it prevents a later successful retry from silently losing that change.
      if (firstProtectedIndex !== -1) break
      cursor = changes[changes.length - 1].cursor
      await this.storage.setSyncMetadata({ ...metadata, cursor })
      if (rows.length < 200) break
    }
    return pulled
  }
}

export function createSupabaseSyncService(options: SyncServiceOptions): SupabaseSyncService {
  return new SupabaseSyncService(options)
}

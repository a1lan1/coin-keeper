const { app, BrowserWindow, ipcMain, shell, safeStorage, screen } = require('electron')
const path = require('node:path')
const crypto = require('node:crypto')
const fs = require('node:fs')
const { isDeepStrictEqual } = require('node:util')
const Database = require('better-sqlite3')
const { createRendererTrust } = require('./trust.cjs')
const {
  UUID_PATTERN,
  MAX_BIGINT,
  validateAccountPayload,
  validateTransactionPayload,
  validateBudgetPayload,
  validateSnapshotPayload,
} = require('./validation.cjs')

let db
let dbClosed = false
const uuid = () => crypto.randomUUID()
const encode = (value) => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? { __financeBigInt: item.toString() } : item)
const decode = (value) => JSON.parse(value, (_key, item) => item && typeof item === 'object' && typeof item.__financeBigInt === 'string' ? BigInt(item.__financeBigInt) : item)

const defaultCategories = require('../packages/domain/default-categories.json')
const rendererTrust = createRendererTrust()

app.setName('Coin Keeper')

function migrateLegacyDatabase() {
  const userData = app.getPath('userData')
  const target = path.join(userData, 'coin-keeper.sqlite')
  if (fs.existsSync(target)) return
  fs.mkdirSync(userData, { recursive: true })

  const legacyDirs = [
    userData,
    ...['Personal Finance', 'personal-finance-desktop', 'personal-finance-app']
      .map((name) => path.join(path.dirname(userData), name)),
  ]
  for (const dir of legacyDirs) {
    for (const suffix of ['', '-wal', '-shm']) {
      const from = path.join(dir, `personal-finance.sqlite${suffix}`)
      const to = `${target}${suffix}`
      if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to)
    }
    if (fs.existsSync(path.join(dir, 'personal-finance.sqlite'))) break
  }
}

function openDatabase() {
  migrateLegacyDatabase()
  const file = path.join(app.getPath('userData'), 'coin-keeper.sqlite')
  db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  const schemaVersion = db.pragma('user_version', { simple: true })
  if (schemaVersion > 3) throw new Error(`Database schema ${schemaVersion} is newer than this app supports.`)
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS secure_values (key TEXT PRIMARY KEY, encrypted_value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, account_type TEXT NOT NULL, currency TEXT NOT NULL,
      opening_balance_minor TEXT NOT NULL, opening_date TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL,
      is_archived INTEGER NOT NULL DEFAULT 0, include_in_net_worth INTEGER NOT NULL DEFAULT 1,
      version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL,
      parent_id TEXT, is_archived INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY, occurred_at TEXT NOT NULL, transaction_type TEXT NOT NULL, currency TEXT NOT NULL,
      amount_minor TEXT NOT NULL, description TEXT NOT NULL, merchant TEXT, notes TEXT, correction_of TEXT,
      version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'posted'
    );
    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(occurred_at);
    CREATE TABLE IF NOT EXISTS transaction_legs (
      id TEXT PRIMARY KEY, transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT, amount_minor TEXT NOT NULL, currency TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_transaction_legs_account ON transaction_legs(account_id);
    CREATE TABLE IF NOT EXISTS transaction_splits (
      id TEXT PRIMARY KEY, transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT, amount_minor TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_transaction_splits_category ON transaction_splits(category_id);
    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY, month TEXT NOT NULL UNIQUE, currency TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS exchange_rates (
      base TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS budget_allocations (
      id TEXT PRIMARY KEY, budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT, amount_minor TEXT NOT NULL,
      UNIQUE (budget_id, category_id)
    );
    CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY, workspace_id TEXT, client_id TEXT, aggregate_type TEXT NOT NULL, aggregate_id TEXT NOT NULL,
      operation TEXT NOT NULL DEFAULT 'upsert', idempotency_key TEXT NOT NULL UNIQUE,
      payload_version INTEGER NOT NULL DEFAULT 1, expected_version INTEGER, payload TEXT NOT NULL,
      created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempt_count INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT, last_error TEXT
    );
  `)
  migrateOutbox(schemaVersion)
  db.pragma('user_version = 3')
  seedIfNeeded()
}

function migrateOutbox(previousVersion) {
  if (previousVersion >= 2) return
  const columns = new Set(db.prepare('PRAGMA table_info(outbox)').all().map(column => column.name))
  const additions = [
    ['workspace_id', 'TEXT'], ['client_id', 'TEXT'], ['operation', "TEXT NOT NULL DEFAULT 'upsert'"],
    ['payload_version', 'INTEGER NOT NULL DEFAULT 1'], ['expected_version', 'INTEGER'],
    ['attempt_count', 'INTEGER NOT NULL DEFAULT 0'], ['next_attempt_at', 'TEXT'], ['last_error', 'TEXT']
  ]
  for (const [name, definition] of additions) {
    if (!columns.has(name)) db.exec(`ALTER TABLE outbox ADD COLUMN ${name} ${definition}`)
  }
  // Convert the wrapper format used by the initial local-only release into the stable outbox shape.
  for (const row of db.prepare('SELECT id, payload FROM outbox').all()) {
    try {
      const old = decode(row.payload)
      if (old && old.data && old.workspaceId && old.clientId) {
        db.prepare(`UPDATE outbox SET workspace_id = ?, client_id = ?, expected_version = ?,
          payload_version = ?, payload = ? WHERE id = ?`)
          .run(old.workspaceId, old.clientId, old.expectedVersion ?? null, old.payloadVersion ?? 1, encode(old.data), row.id)
      }
    } catch { /* Leave unrecognised legacy rows visible for manual recovery. */ }
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_outbox_status_retry ON outbox(status, next_attempt_at, created_at)')
}

function seedIfNeeded() {
  const seed = db.transaction(() => {
    if (db.prepare('SELECT COUNT(*) AS count FROM workspaces').get().count === 0) {
      const workspace = { id: uuid(), name: 'My finances', baseCurrency: 'EUR', locale: 'en-IE', createdAt: new Date().toISOString(), schemaVersion: 1 }
      db.prepare('INSERT INTO workspaces (id, payload) VALUES (?, ?)').run(workspace.id, encode(workspace))
      const now = new Date().toISOString()
      const account = { id: uuid(), name: 'Main account', type: 'bank', currency: 'EUR', openingBalanceMinor: 0n, openingDate: now.slice(0, 10), icon: 'landmark', color: '#6257e8', isArchived: false, includeInNetWorth: true, version: 1, createdAt: now, updatedAt: now }
      insertAccount(account)
    }
    if (db.prepare('SELECT COUNT(*) AS count FROM categories').get().count === 0) {
      const insert = db.prepare('INSERT INTO categories (id, name, kind, icon, color, parent_id, is_archived, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      defaultCategories.forEach(category => insert.run(category.id, category.name, category.kind, category.icon, category.color, category.parentId, category.isArchived ? 1 : 0, category.sortOrder))
    }
  })
  seed()
}

function insertAccount(account) {
  db.prepare(`INSERT INTO accounts (id, name, account_type, currency, opening_balance_minor, opening_date, icon, color, is_archived, include_in_net_worth, version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, account_type=excluded.account_type, currency=excluded.currency,
    opening_balance_minor=excluded.opening_balance_minor, opening_date=excluded.opening_date, icon=excluded.icon, color=excluded.color,
    is_archived=excluded.is_archived, include_in_net_worth=excluded.include_in_net_worth, version=excluded.version, updated_at=excluded.updated_at`)
    .run(account.id, account.name, account.type, account.currency, account.openingBalanceMinor.toString(), account.openingDate, account.icon, account.color,
      account.isArchived ? 1 : 0, account.includeInNetWorth ? 1 : 0, account.version ?? 1, account.createdAt, account.updatedAt)
}


function insertTransactionAggregate(transaction) {
  db.prepare(`INSERT INTO transactions (id, occurred_at, transaction_type, currency, amount_minor, description, merchant, notes, correction_of, version, created_at, updated_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET occurred_at=excluded.occurred_at, transaction_type=excluded.transaction_type,
    currency=excluded.currency, amount_minor=excluded.amount_minor, description=excluded.description,
    merchant=excluded.merchant, notes=excluded.notes, correction_of=excluded.correction_of,
    version=excluded.version, updated_at=excluded.updated_at, status=excluded.status`)
    .run(transaction.id, transaction.occurredAt, transaction.type, transaction.currency, transaction.amountMinor.toString(),
      transaction.description, transaction.merchant, transaction.notes, transaction.correctionOf, transaction.version,
      transaction.createdAt, transaction.updatedAt, transaction.status)
  db.prepare('DELETE FROM transaction_legs WHERE transaction_id = ?').run(transaction.id)
  db.prepare('DELETE FROM transaction_splits WHERE transaction_id = ?').run(transaction.id)
  const insertLeg = db.prepare('INSERT INTO transaction_legs (id, transaction_id, account_id, amount_minor, currency) VALUES (?, ?, ?, ?, ?)')
  transaction.legs.forEach(leg => insertLeg.run(leg.id, transaction.id, leg.accountId, leg.amountMinor.toString(), leg.currency))
  const insertSplit = db.prepare('INSERT INTO transaction_splits (id, transaction_id, category_id, amount_minor) VALUES (?, ?, ?, ?)')
  transaction.splits.forEach(split => insertSplit.run(split.id, transaction.id, split.categoryId, split.amountMinor.toString()))
}

function insertBudget(budget) {
  db.prepare(`INSERT INTO budgets (id, month, currency, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET month=excluded.month, currency=excluded.currency, version=excluded.version, updated_at=excluded.updated_at`)
    .run(budget.id, budget.month, budget.currency, budget.version, budget.createdAt, budget.updatedAt)
  db.prepare('DELETE FROM budget_allocations WHERE budget_id = ?').run(budget.id)
  const insert = db.prepare('INSERT INTO budget_allocations (id, budget_id, category_id, amount_minor) VALUES (?, ?, ?, ?)')
  budget.allocations.forEach(item => insert.run(uuid(), budget.id, item.categoryId, item.amountMinor.toString()))
}

function loadSnapshot() {
  const workspaceRow = db.prepare('SELECT payload FROM workspaces LIMIT 1').get()
  const accounts = db.prepare('SELECT * FROM accounts').all().map(row => ({
    id: row.id, name: row.name, type: row.account_type, currency: row.currency, openingBalanceMinor: BigInt(row.opening_balance_minor),
    openingDate: row.opening_date, icon: row.icon, color: row.color, isArchived: Boolean(row.is_archived),
    includeInNetWorth: Boolean(row.include_in_net_worth), version: row.version, createdAt: row.created_at, updatedAt: row.updated_at
  }))
  const categories = db.prepare('SELECT * FROM categories ORDER BY sort_order').all().map(row => ({
    id: row.id, name: row.name, kind: row.kind, icon: row.icon, color: row.color, parentId: row.parent_id,
    isArchived: Boolean(row.is_archived), sortOrder: row.sort_order
  }))
  const transactions = db.prepare('SELECT * FROM transactions ORDER BY occurred_at DESC').all().map(row => ({
    id: row.id, type: row.transaction_type, amountMinor: BigInt(row.amount_minor), currency: row.currency,
    occurredAt: row.occurred_at, description: row.description, merchant: row.merchant, notes: row.notes,
    legs: db.prepare('SELECT * FROM transaction_legs WHERE transaction_id = ?').all(row.id).map(leg => ({ id: leg.id, accountId: leg.account_id, amountMinor: BigInt(leg.amount_minor), currency: leg.currency })),
    splits: db.prepare('SELECT * FROM transaction_splits WHERE transaction_id = ?').all(row.id).map(split => ({ id: split.id, categoryId: split.category_id, amountMinor: BigInt(split.amount_minor) })),
    createdAt: row.created_at, updatedAt: row.updated_at, version: row.version, correctionOf: row.correction_of, status: row.status
  }))
  const budgets = db.prepare('SELECT * FROM budgets ORDER BY month DESC').all().map(row => ({
    id: row.id, month: row.month, currency: row.currency, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
    allocations: db.prepare('SELECT * FROM budget_allocations WHERE budget_id = ?').all(row.id).map(allocation => ({ categoryId: allocation.category_id, amountMinor: BigInt(allocation.amount_minor) }))
  }))
  return {
    workspace: decode(workspaceRow.payload), accounts, categories, transactions, budgets,
    pendingSyncCount: db.prepare("SELECT COUNT(*) AS count FROM outbox WHERE status IN ('pending','failed')").get().count
  }
}

function getDeviceId() {
  let row = db.prepare("SELECT value FROM app_meta WHERE key = 'clientId'").get()
  if (!row) { const value = uuid(); db.prepare("INSERT INTO app_meta (key, value) VALUES ('clientId', ?)").run(value); return value }
  return row.value
}

function addOutbox(type, id, payload, workspaceId, expectedVersion = null) {
  db.prepare(`INSERT INTO outbox
    (id, workspace_id, client_id, aggregate_type, aggregate_id, operation, idempotency_key,
     payload_version, expected_version, payload, created_at, status, attempt_count)
    VALUES (?, ?, ?, ?, ?, 'upsert', ?, ?, ?, ?, ?, 'pending', 0)`)
    .run(uuid(), workspaceId, getDeviceId(), type, id, uuid(), payload.version ?? 1,
      expectedVersion, encode(payload), new Date().toISOString())
}

function assertTrustedSender(event) {
  if (!rendererTrust.isTrustedIpcSender(event)) {
    throw new Error('IPC is restricted to the trusted application renderer.')
  }
}


function registerHandlers() {
  ipcMain.handle('finance:initialize', (event) => { assertTrustedSender(event); return loadSnapshot() })
  ipcMain.handle('finance:export-snapshot', (event) => { assertTrustedSender(event); return loadSnapshot() })
  ipcMain.handle('finance:save-transaction', (event, transaction) => {
    assertTrustedSender(event)
    const currentSnapshot = loadSnapshot()
    validateTransactionPayload(transaction, {
      accounts: new Map(currentSnapshot.accounts.map(account => [account.id, account])),
      categories: new Map(currentSnapshot.categories.map(category => [category.id, category])),
    })
    const write = db.transaction(() => {
      if (db.prepare('SELECT id FROM transactions WHERE id = ?').get(transaction.id)) throw new Error('This transaction already exists.')
      insertTransactionAggregate(transaction)
      addOutbox('transaction', transaction.id, transaction, db.prepare('SELECT id FROM workspaces LIMIT 1').get().id)
    })
    write()
  })
  ipcMain.handle('finance:save-account', (event, account) => {
    assertTrustedSender(event)
    validateAccountPayload(account)
    const write = db.transaction(() => {
      const previous = db.prepare('SELECT version, account_type, currency, opening_balance_minor, opening_date FROM accounts WHERE id = ?').get(account.id)
      if ((!previous && account.version !== 1) || (previous && account.version !== previous.version + 1)) {
        throw new Error('This account was changed elsewhere. Refresh the workspace and try again.')
      }
      if (previous && db.prepare('SELECT 1 FROM transaction_legs WHERE account_id = ? LIMIT 1').get(account.id)
        && (previous.account_type !== account.type || previous.currency !== account.currency
          || previous.opening_balance_minor !== account.openingBalanceMinor.toString() || previous.opening_date !== account.openingDate)) {
        throw new Error('Account type, currency and opening balance/date cannot change after ledger entries exist.')
      }
      insertAccount(account)
      addOutbox('account', account.id, account, db.prepare('SELECT id FROM workspaces LIMIT 1').get().id, previous?.version ?? null)
    })
    write()
  })
  ipcMain.handle('finance:save-budget', (event, budget) => {
    assertTrustedSender(event)
    const currentWorkspace = decode(db.prepare('SELECT payload FROM workspaces LIMIT 1').get()?.payload ?? '{}')
    const currentCategories = db.prepare('SELECT * FROM categories').all().map(row => ({
      id: row.id, kind: row.kind, isArchived: Boolean(row.is_archived),
    }))
    validateBudgetPayload(budget, {
      categories: new Map(currentCategories.map(category => [category.id, category])),
      baseCurrency: currentWorkspace.baseCurrency,
    })
    const write = db.transaction(() => {
      const previous = db.prepare('SELECT version FROM budgets WHERE id = ?').get(budget.id)
      if ((!previous && budget.version !== 1) || (previous && budget.version !== previous.version + 1)) {
        throw new Error('This budget was changed elsewhere. Refresh the workspace and try again.')
      }
      const sameMonth = db.prepare('SELECT id FROM budgets WHERE month = ? AND id <> ?').get(budget.month, budget.id)
      if (sameMonth) throw new Error('A budget already exists for this month.')
      const workspace = decode(db.prepare('SELECT payload FROM workspaces LIMIT 1').get()?.payload ?? '{}')
      if (workspace.baseCurrency !== budget.currency) throw new Error('Budget currency must match the workspace base currency.')
      for (const item of budget.allocations) {
        const category = db.prepare('SELECT kind, is_archived FROM categories WHERE id = ?').get(item.categoryId)
        if (!category || category.kind !== 'expense' || category.is_archived) throw new Error('Budget allocation references an unavailable expense category.')
      }
      insertBudget(budget)
      addOutbox('budget', budget.id, budget, db.prepare('SELECT id FROM workspaces LIMIT 1').get().id, previous?.version ?? null)
    })
    write()
  })

  ipcMain.handle('finance:update-workspace', (event, workspace) => {
    assertTrustedSender(event)
    if (!workspace || typeof workspace !== 'object') throw new Error('Invalid workspace payload.')
    const supported = new Set(['EUR', 'USD', 'RUB'])
    if (!supported.has(workspace.baseCurrency)) throw new Error('Unsupported base currency.')
    const locale = typeof workspace.locale === 'string' && workspace.locale.trim() ? workspace.locale.slice(0, 40) : 'en-US'
    const name = typeof workspace.name === 'string' && workspace.name.trim() ? workspace.name.trim().slice(0, 80) : 'My finances'
    const current = loadSnapshot().workspace
    const next = { ...current, name, baseCurrency: workspace.baseCurrency, locale }
    db.prepare('UPDATE workspaces SET payload = ? WHERE id = ?').run(encode(next), current.id)
    return next
  })

  ipcMain.handle('finance:get-exchange-rate-snapshot', (event, base) => {
    assertTrustedSender(event)
    if (typeof base !== 'string' || !['EUR','USD','RUB'].includes(base)) throw new Error('Invalid exchange rate base.')
    const row = db.prepare('SELECT payload FROM exchange_rates WHERE base = ?').get(base)
    return row ? decode(row.payload) : null
  })

  ipcMain.handle('finance:save-exchange-rate-snapshot', (event, snapshot) => {
    assertTrustedSender(event)
    if (!snapshot || typeof snapshot !== 'object') throw new Error('Invalid exchange rate snapshot.')
    const base = snapshot.base
    if (typeof base !== 'string' || !['EUR','USD','RUB'].includes(base)) throw new Error('Invalid exchange rate base.')
    if (typeof snapshot.fetchedAt !== 'string' || Number.isNaN(Date.parse(snapshot.fetchedAt))) throw new Error('Invalid exchange rate timestamp.')
    if (typeof snapshot.source !== 'string' || snapshot.source.length === 0 || snapshot.source.length > 120) throw new Error('Invalid exchange rate source.')
    if (!snapshot.rates || typeof snapshot.rates !== 'object') throw new Error('Invalid exchange rates payload.')
    for (const code of ['EUR','USD','RUB']) {
      const value = snapshot.rates[code]
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error('Invalid exchange rate value.')
    }
    db.prepare('INSERT OR REPLACE INTO exchange_rates (base, payload, fetched_at) VALUES (?, ?, ?)').run(base, encode(snapshot), snapshot.fetchedAt)
  })
  ipcMain.handle('finance:get-pending-outbox', (event, limit = 50) => {
    assertTrustedSender(event)
    const now = new Date().toISOString()
    return db.prepare(`SELECT * FROM outbox WHERE status IN ('pending','failed')
      AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at, aggregate_type, aggregate_id, payload_version, id LIMIT ?`)
      .all(now, Math.max(1, Math.min(200, Number(limit) || 50))).map(row => ({
        id: row.id, workspaceId: row.workspace_id, clientId: row.client_id,
        aggregateType: row.aggregate_type, aggregateId: row.aggregate_id, operation: row.operation,
        idempotencyKey: row.idempotency_key, payloadVersion: row.payload_version,
        expectedVersion: row.expected_version, payload: decode(row.payload), createdAt: row.created_at,
        attemptCount: row.attempt_count, nextAttemptAt: row.next_attempt_at, status: row.status, lastError: row.last_error
      }))
  })
  ipcMain.handle('finance:get-queued-aggregate-refs', (event) => {
    assertTrustedSender(event)
    return db.prepare("SELECT DISTINCT aggregate_type AS aggregateType, aggregate_id AS aggregateId FROM outbox WHERE status IN ('pending','failed')").all()
  })
  ipcMain.handle('finance:mark-account-outbox-covered', (event, snapshot) => {
    assertTrustedSender(event)
    if (!Array.isArray(snapshot) || snapshot.length > 1000) throw new Error('Invalid account snapshot.')
    const coveredVersions = new Map()
    for (const item of snapshot) {
      if (!item || typeof item.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(item.id)
        || !Number.isSafeInteger(item.version) || item.version < 1) {
        throw new Error('Invalid account snapshot entry.')
      }
      coveredVersions.set(item.id, item.version)
    }
    const rows = db.prepare("SELECT id, aggregate_id, payload FROM outbox WHERE aggregate_type = 'account'").all()
    const removeIds = rows.filter(row => {
      const maxVersion = coveredVersions.get(row.aggregate_id)
      if (maxVersion === undefined) return false
      try {
        const payload = decode(row.payload)
        return Number.isSafeInteger(payload?.version) && payload.version <= maxVersion
      } catch {
        return false
      }
    }).map(row => row.id)
    if (removeIds.length) {
      const remove = db.prepare('DELETE FROM outbox WHERE id = ?')
      const write = db.transaction(() => removeIds.forEach(id => remove.run(id)))
      write()
    }
    return removeIds.length
  })
  ipcMain.handle('finance:mark-outbox-synced', (event, id) => {
    assertTrustedSender(event)
    if (typeof id !== 'string') throw new Error('Invalid outbox id.')
    db.prepare('DELETE FROM outbox WHERE id = ?').run(id)
  })
  ipcMain.handle('finance:mark-outbox-failed', (event, id, message) => {
    assertTrustedSender(event)
    if (typeof id !== 'string' || typeof message !== 'string') throw new Error('Invalid outbox failure.')
    const row = db.prepare('SELECT attempt_count FROM outbox WHERE id = ?').get(id)
    if (!row) return
    const attempts = row.attempt_count + 1
    const delay = Math.min(60 * 60 * 1000, 1000 * (2 ** Math.min(attempts, 10)))
    const next = new Date(Date.now() + delay).toISOString()
    db.prepare(`UPDATE outbox SET status='failed', attempt_count=?, next_attempt_at=?, last_error=? WHERE id=?`)
      .run(attempts, next, message.slice(0, 500), id)
  })
  ipcMain.handle('finance:apply-remote-changes', (event, changes) => {
    assertTrustedSender(event)
    if (!Array.isArray(changes) || changes.length > 500) throw new Error('Invalid remote changes batch.')

    const current = loadSnapshot()
    const accountMap = new Map(current.accounts.map(account => [account.id, account]))
    const categoryMap = new Map(current.categories.map(category => [category.id, category]))
    const budgetMap = new Map(current.budgets.map(budget => [budget.id, budget]))
    const transactionMap = new Map(current.transactions.map(transaction => [transaction.id, transaction]))
    const budgetMonths = new Map(current.budgets.map(budget => [budget.month, budget.id]))
    const lastStoredCursor = BigInt(db.prepare("SELECT value FROM app_meta WHERE key = 'syncCursor'").get()?.value ?? '0')
    let lastCursor = lastStoredCursor

    for (const change of changes) {
      if (!change || !['account', 'transaction', 'budget'].includes(change.aggregateType)
        || !change.payload || typeof change.cursor !== 'string' || !/^\d+$/.test(change.cursor)) {
        throw new Error('Invalid remote change envelope.')
      }
      const cursor = BigInt(change.cursor)
      if (cursor <= lastCursor || cursor > MAX_BIGINT) throw new Error('Remote change cursors must be strictly increasing and in range.')
      lastCursor = cursor
      if (change.aggregateId !== change.payload.id || change.aggregateVersion !== change.payload.version) {
        throw new Error('Remote change identity or version does not match its payload.')
      }

      if (change.aggregateType === 'account') {
        validateAccountPayload(change.payload)
        const existing = accountMap.get(change.payload.id)
        if (existing && change.payload.version < existing.version) throw new Error('A stale account version was received.')
        if (existing && change.payload.version === existing.version && !isDeepStrictEqual(existing, change.payload)) {
          throw new Error('An account changed without advancing its version.')
        }
        if (existing && db.prepare('SELECT 1 FROM transaction_legs WHERE account_id = ? LIMIT 1').get(existing.id)
          && (existing.currency !== change.payload.currency || existing.type !== change.payload.type
            || existing.openingBalanceMinor !== change.payload.openingBalanceMinor || existing.openingDate !== change.payload.openingDate)) {
          throw new Error('A remote update attempted to change ledger-defining account fields.')
        }
        accountMap.set(change.payload.id, change.payload)
      } else if (change.aggregateType === 'transaction') {
        validateTransactionPayload(change.payload, { accounts: accountMap, categories: categoryMap })
        const existingTransaction = transactionMap.get(change.payload.id)
        if (existingTransaction && !isDeepStrictEqual(existingTransaction, change.payload)) {
          throw new Error('Transactions are immutable; a remote event attempted to replace an existing transaction.')
        }
        if (!existingTransaction) transactionMap.set(change.payload.id, change.payload)
      } else {
        validateBudgetPayload(change.payload, { categories: categoryMap, baseCurrency: current.workspace.baseCurrency })
        const existingBudget = budgetMap.get(change.payload.id)
        if (existingBudget && change.payload.version < existingBudget.version) throw new Error('A stale budget version was received.')
        if (existingBudget && change.payload.version === existingBudget.version && !isDeepStrictEqual(existingBudget, change.payload)) {
          throw new Error('A budget changed without advancing its version.')
        }
        if (existingBudget && existingBudget.month !== change.payload.month
          && budgetMonths.get(existingBudget.month) === change.payload.id) {
          budgetMonths.delete(existingBudget.month)
        }
        const existingMonthId = budgetMonths.get(change.payload.month)
        if (existingMonthId && existingMonthId !== change.payload.id) throw new Error('A remote update conflicts with another budget for the same month.')
        budgetMap.set(change.payload.id, change.payload)
        budgetMonths.set(change.payload.month, change.payload.id)
      }
    }

    const write = db.transaction(() => {
      for (const change of changes) {
        if (change.aggregateType === 'account') insertAccount(change.payload)
        else if (change.aggregateType === 'transaction') {
          // A client's own committed transaction can return in its next pull batch.
          // Exact echoes are idempotent; an existing transaction is never overwritten.
          if (!db.prepare('SELECT id FROM transactions WHERE id = ?').get(change.payload.id)) {
            insertTransactionAggregate(change.payload)
          }
        } else insertBudget(change.payload)
      }
    })
    write()
  })
  ipcMain.handle('finance:get-sync-metadata', (event) => {
    assertTrustedSender(event)
    const get = key => db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key)?.value ?? ''
    return { cloudWorkspaceId: get('cloudWorkspaceId') || null, cloudUserId: get('cloudUserId') || null, cursor: get('syncCursor') || '0' }
  })
  ipcMain.handle('finance:set-sync-metadata', (event, metadata) => {
    assertTrustedSender(event)
    if (!metadata || typeof metadata.cursor !== 'string' || !/^\d+$/.test(metadata.cursor)
      || BigInt(metadata.cursor) > MAX_BIGINT
      || !(metadata.cloudWorkspaceId === null || UUID_PATTERN.test(String(metadata.cloudWorkspaceId)))
      || !(metadata.cloudUserId === null || UUID_PATTERN.test(String(metadata.cloudUserId)))) throw new Error('Invalid sync metadata.')
    const set = db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    const write = db.transaction(() => {
      set.run('cloudWorkspaceId', metadata.cloudWorkspaceId ?? '')
      set.run('cloudUserId', metadata.cloudUserId ?? '')
      set.run('syncCursor', metadata.cursor)
    })
    write()
  })
  const validateSecureKey = key => {
    if (typeof key !== 'string' || key.length > 200 || !/^sb-[a-z0-9-]+-auth-token$/.test(key)) {
      throw new Error('Unsupported secure storage key.')
    }
  }
  ipcMain.handle('finance:secure-get', (event, key) => {
    assertTrustedSender(event)
    validateSecureKey(key)
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Operating-system secure storage is unavailable.')
    const row = db.prepare('SELECT encrypted_value FROM secure_values WHERE key = ?').get(key)
    return row ? safeStorage.decryptString(Buffer.from(row.encrypted_value, 'base64')) : null
  })
  ipcMain.handle('finance:secure-set', (event, key, value) => {
    assertTrustedSender(event)
    validateSecureKey(key)
    if (typeof value !== 'string' || value.length > 100_000) throw new Error('Invalid secure storage value.')
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Operating-system secure storage is unavailable.')
    const encrypted = safeStorage.encryptString(value).toString('base64')
    db.prepare(`INSERT INTO secure_values(key, encrypted_value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET encrypted_value=excluded.encrypted_value`).run(key, encrypted)
  })
  ipcMain.handle('finance:secure-remove', (event, key) => {
    assertTrustedSender(event)
    validateSecureKey(key)
    db.prepare('DELETE FROM secure_values WHERE key = ?').run(key)
  })
  ipcMain.handle('finance:import-snapshot', (event, snapshot, options) => {
    assertTrustedSender(event)
    validateSnapshotPayload(snapshot)
    if (!options || typeof options.queueForSync !== 'boolean' || !(options.syncMetadata === null || (options.syncMetadata && typeof options.syncMetadata === 'object'))) throw new Error('Invalid snapshot import options.')
    const metadata = options.syncMetadata
    if (metadata && (typeof metadata.cursor !== 'string' || !/^\d+$/.test(metadata.cursor)
      || BigInt(metadata.cursor) > MAX_BIGINT || !UUID_PATTERN.test(String(metadata.cloudWorkspaceId ?? ''))
      || !UUID_PATTERN.test(String(metadata.cloudUserId ?? '')) || metadata.cloudWorkspaceId !== snapshot.workspace.id)) {
      throw new Error('Invalid imported sync metadata.')
    }
    const write = db.transaction(() => {
      db.exec('DELETE FROM workspaces; DELETE FROM transaction_splits; DELETE FROM transaction_legs; DELETE FROM transactions; DELETE FROM budget_allocations; DELETE FROM budgets; DELETE FROM accounts; DELETE FROM categories; DELETE FROM outbox;')
      db.prepare('INSERT INTO workspaces (id, payload) VALUES (?, ?)').run(snapshot.workspace.id, encode(snapshot.workspace))
      snapshot.accounts.forEach(insertAccount)
      const insertCategory = db.prepare('INSERT INTO categories (id, name, kind, icon, color, parent_id, is_archived, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      snapshot.categories.forEach(item => insertCategory.run(item.id, item.name, item.kind, item.icon, item.color, item.parentId, item.isArchived ? 1 : 0, item.sortOrder))
      snapshot.transactions.forEach(insertTransactionAggregate)
      snapshot.budgets.forEach(insertBudget)
      if (options.queueForSync) {
        snapshot.accounts.forEach(item => addOutbox('account', item.id, item, snapshot.workspace.id, null))
        snapshot.transactions.forEach(item => addOutbox('transaction', item.id, item, snapshot.workspace.id, null))
        snapshot.budgets.forEach(item => addOutbox('budget', item.id, item, snapshot.workspace.id, null))
      }
      if (metadata === null) {
        db.prepare("DELETE FROM app_meta WHERE key IN ('cloudWorkspaceId','cloudUserId','syncCursor')").run()
      } else {
        const set = db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
        set.run('cloudWorkspaceId', metadata.cloudWorkspaceId)
        set.run('cloudUserId', metadata.cloudUserId)
        set.run('syncCursor', metadata.cursor)
      }
    })
    write()
  })
  ipcMain.handle('finance:clear-local-data', (event) => {
    assertTrustedSender(event)
    const write = db.transaction(() => db.exec('DELETE FROM workspaces; DELETE FROM transaction_splits; DELETE FROM transaction_legs; DELETE FROM transactions; DELETE FROM budget_allocations; DELETE FROM budgets; DELETE FROM accounts; DELETE FROM categories; DELETE FROM outbox;'))
    write()
    db.prepare("DELETE FROM app_meta WHERE key IN ('cloudWorkspaceId','cloudUserId','syncCursor')").run()
    seedIfNeeded()
  })
}

const WINDOW_STATE_KEY = 'windowState'
const DEFAULT_WINDOW_STATE = { width: 1440, height: 940 }

function getAppMetaValue(key) {
  if (!db || dbClosed) return null
  try {
    return db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key)?.value ?? null
  } catch {
    return null
  }
}

function setAppMetaValue(key, value) {
  if (!db || dbClosed) return
  try {
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value)
  } catch {
    // Ignore persistence failures during shutdown.
  }
}

function isVisibleWindowState(state) {
  return screen.getAllDisplays().some((display) => {
    const area = display.workArea
    return (
      state.x < area.x + area.width - 80 &&
      state.x + state.width > area.x + 80 &&
      state.y < area.y + area.height - 80 &&
      state.y + state.height > area.y + 80
    )
  })
}

function loadWindowState() {
  const raw = getAppMetaValue(WINDOW_STATE_KEY)
  if (!raw) return { ...DEFAULT_WINDOW_STATE }
  try {
    const parsed = JSON.parse(raw)
    const width = Number.isInteger(parsed?.width) ? parsed.width : DEFAULT_WINDOW_STATE.width
    const height = Number.isInteger(parsed?.height) ? parsed.height : DEFAULT_WINDOW_STATE.height
    const state = {
      width: Math.max(920, Math.min(width, 4000)),
      height: Math.max(640, Math.min(height, 2400)),
    }
    if (Number.isInteger(parsed?.x) && Number.isInteger(parsed?.y)) {
      state.x = parsed.x
      state.y = parsed.y
    }
    if (parsed?.isMaximized === true) state.isMaximized = true
    if (state.x !== undefined && state.y !== undefined && !isVisibleWindowState(state)) {
      delete state.x
      delete state.y
    }
    return state
  } catch {
    return { ...DEFAULT_WINDOW_STATE }
  }
}

function saveWindowState(win) {
  if (!db || dbClosed || !win || win.isDestroyed()) return
  try {
    const bounds = win.isMaximized() ? win.getNormalBounds() : win.getBounds()
    const state = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized: win.isMaximized(),
    }
    setAppMetaValue(WINDOW_STATE_KEY, JSON.stringify(state))
  } catch {
    // Ignore persistence failures during shutdown.
  }
}

function createWindow() {
  const windowState = loadWindowState()
  const win = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    minWidth: 920,
    minHeight: 640,
    title: 'Coin Keeper',
    backgroundColor: '#f7f8fc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  if (windowState.isMaximized) win.maximize()

  let saveTimer = null
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      saveWindowState(win)
    }, 250)
  }

  win.on('resize', scheduleSave)
  win.on('move', scheduleSave)
  win.on('maximize', scheduleSave)
  win.on('unmaximize', scheduleSave)
  win.on('close', () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveWindowState(win)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!rendererTrust.isTrustedRendererUrl(url)) event.preventDefault()
  })
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) win.loadURL(devUrl)
  else win.loadFile(path.join(__dirname, '../dist/index.html'))
}

app.whenReady().then(() => {
  openDatabase()
  registerHandlers()
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('before-quit', () => {
  dbClosed = true
  if (db) {
    try { db.close() } catch { /* ignore */ }
  }
})

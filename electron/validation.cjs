const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SUPPORTED_CURRENCIES = new Set(['EUR', 'USD', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD'])
const MIN_BIGINT = -9223372036854775808n
const MAX_BIGINT = 9223372036854775807n

function isIsoTimestamp(value) {
  if (typeof value !== 'string' || value.length > 40
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    || !isDateOnly(value.slice(0, 10))) return false
  return Number.isFinite(Date.parse(value))
}

function isDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validateCategoryPayload(category) {
  if (!category || !UUID_PATTERN.test(String(category.id ?? ''))
    || typeof category.name !== 'string' || !category.name.trim() || category.name.length > 60
    || !['expense', 'income'].includes(category.kind)
    || typeof category.icon !== 'string' || !category.icon.trim() || category.icon.length > 50
    || typeof category.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(category.color)
    || !(category.parentId === null || UUID_PATTERN.test(category.parentId))
    || typeof category.isArchived !== 'boolean' || !Number.isSafeInteger(category.sortOrder)) {
    throw new Error('Invalid category payload.')
  }
}

function validateAccountPayload(account) {
  if (!account || !UUID_PATTERN.test(String(account.id ?? ''))
    || typeof account.name !== 'string' || !account.name.trim() || account.name.length > 80
    || !['cash', 'bank', 'savings', 'credit-card', 'loan', 'other'].includes(account.type)
    || !SUPPORTED_CURRENCIES.has(account.currency)
    || typeof account.openingBalanceMinor !== 'bigint' || account.openingBalanceMinor < MIN_BIGINT || account.openingBalanceMinor > MAX_BIGINT
    || !isDateOnly(account.openingDate)
    || typeof account.icon !== 'string' || !account.icon.trim() || account.icon.length > 50
    || typeof account.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(account.color)
    || typeof account.isArchived !== 'boolean' || typeof account.includeInNetWorth !== 'boolean'
    || !Number.isSafeInteger(account.version) || account.version < 1
    || !isIsoTimestamp(account.createdAt) || !isIsoTimestamp(account.updatedAt)) {
    throw new Error('Invalid account payload.')
  }
}

function readAccount(accountId, accountMap) {
  return accountMap?.get(accountId)
}

function readCategory(categoryId, categoryMap) {
  return categoryMap?.get(categoryId)
}

function accountIsArchived(account) {
  return account.isArchived === undefined ? Boolean(account.is_archived) : account.isArchived
}

function categoryIsArchived(category) {
  return category.isArchived === undefined ? Boolean(category.is_archived) : category.isArchived
}

function validateTransactionPayload(transaction, context = {}) {
  if (!transaction || !UUID_PATTERN.test(String(transaction.id ?? ''))
    || !['expense', 'income', 'transfer', 'adjustment'].includes(transaction.type)
    || typeof transaction.amountMinor !== 'bigint' || transaction.amountMinor <= 0n || transaction.amountMinor > MAX_BIGINT
    || !SUPPORTED_CURRENCIES.has(transaction.currency)
    || !isIsoTimestamp(transaction.occurredAt) || !isIsoTimestamp(transaction.createdAt) || !isIsoTimestamp(transaction.updatedAt)
    || typeof transaction.description !== 'string' || !transaction.description.trim() || transaction.description.length > 160
    || !(transaction.merchant === null || (typeof transaction.merchant === 'string' && transaction.merchant.length <= 120))
    || !(transaction.notes === null || (typeof transaction.notes === 'string' && transaction.notes.length <= 2000))
    || !(transaction.correctionOf === null || UUID_PATTERN.test(transaction.correctionOf))
    || transaction.status !== 'posted' || !Number.isSafeInteger(transaction.version) || transaction.version < 1
    || !Array.isArray(transaction.legs) || !Array.isArray(transaction.splits)) {
    throw new Error('Invalid transaction payload.')
  }
  if (!transaction.legs.length || transaction.legs.length > 2 || transaction.splits.length > 100) throw new Error('Invalid transaction movements.')

  const accountIds = new Set()
  const legIds = new Set()
  for (const leg of transaction.legs) {
    if (!leg || !UUID_PATTERN.test(String(leg.id ?? '')) || !UUID_PATTERN.test(String(leg.accountId ?? ''))
      || legIds.has(leg.id) || typeof leg.amountMinor !== 'bigint' || leg.amountMinor === 0n
      || leg.amountMinor < MIN_BIGINT || leg.amountMinor > MAX_BIGINT || leg.currency !== transaction.currency) {
      throw new Error('Invalid account movements.')
    }
    legIds.add(leg.id)
    const account = readAccount(leg.accountId, context.accounts)
    if (!account || accountIsArchived(account) || account.currency !== leg.currency) {
      throw new Error('Account is missing, archived or uses another currency.')
    }
    accountIds.add(leg.accountId)
  }

  const splitIds = new Set()
  for (const split of transaction.splits) {
    if (!split || !UUID_PATTERN.test(String(split.id ?? '')) || !UUID_PATTERN.test(String(split.categoryId ?? ''))
      || splitIds.has(split.id) || typeof split.amountMinor !== 'bigint'
      || split.amountMinor <= 0n || split.amountMinor > MAX_BIGINT) {
      throw new Error('Invalid category split.')
    }
    splitIds.add(split.id)
  }

  if (transaction.type === 'expense' || transaction.type === 'income') {
    const expectedLeg = transaction.type === 'expense' ? -transaction.amountMinor : transaction.amountMinor
    if (transaction.legs.length !== 1 || transaction.legs[0].amountMinor !== expectedLeg) throw new Error('Invalid income or expense account movement.')
    const total = transaction.splits.reduce((sum, split) => sum + split.amountMinor, 0n)
    if (!transaction.splits.length || total !== transaction.amountMinor) throw new Error('Category splits must equal the transaction amount.')
    for (const split of transaction.splits) {
      const category = readCategory(split.categoryId, context.categories)
      if (!category || categoryIsArchived(category) || category.kind !== transaction.type) throw new Error('Invalid category for this transaction.')
    }
  } else if (transaction.type === 'transfer') {
    if (transaction.legs.length !== 2 || transaction.splits.length || accountIds.size !== 2
      || transaction.legs[0].amountMinor !== -transaction.amountMinor
      || transaction.legs[1].amountMinor !== transaction.amountMinor) {
      throw new Error('Invalid transfer movements.')
    }
  } else {
    const movement = transaction.legs[0]?.amountMinor
    const absoluteMovement = movement < 0n ? -movement : movement
    if (transaction.legs.length !== 1 || transaction.splits.length || absoluteMovement !== transaction.amountMinor
      || typeof transaction.notes !== 'string' || !transaction.notes.trim()) {
      throw new Error('Adjustment requires one matching movement and a reason.')
    }
  }
}

function validateBudgetPayload(budget, context = {}) {
  if (!budget || !UUID_PATTERN.test(String(budget.id ?? ''))
    || typeof budget.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(budget.month)
    || !SUPPORTED_CURRENCIES.has(budget.currency)
    || !Number.isSafeInteger(budget.version) || budget.version < 1
    || !isIsoTimestamp(budget.createdAt) || !isIsoTimestamp(budget.updatedAt)
    || !Array.isArray(budget.allocations) || !budget.allocations.length || budget.allocations.length > 100) {
    throw new Error('Invalid budget payload.')
  }
  if (context.baseCurrency && budget.currency !== context.baseCurrency) throw new Error('Budget currency must match the workspace base currency.')
  const categoryIds = new Set()
  for (const allocation of budget.allocations) {
    if (!allocation || !UUID_PATTERN.test(String(allocation.categoryId ?? ''))
      || categoryIds.has(allocation.categoryId) || typeof allocation.amountMinor !== 'bigint'
      || allocation.amountMinor <= 0n || allocation.amountMinor > MAX_BIGINT) {
      throw new Error('Invalid budget allocation.')
    }
    categoryIds.add(allocation.categoryId)
    const category = readCategory(allocation.categoryId, context.categories)
    if (!category || categoryIsArchived(category) || category.kind !== 'expense') {
      throw new Error('Budget allocation references an unavailable expense category.')
    }
  }
}

function validateSnapshotPayload(snapshot) {
  if (!snapshot || !snapshot.workspace || !Array.isArray(snapshot.accounts) || !Array.isArray(snapshot.categories)
    || !Array.isArray(snapshot.transactions) || !Array.isArray(snapshot.budgets)
    || snapshot.accounts.length > 10000 || snapshot.categories.length > 1000
    || snapshot.transactions.length > 100000 || snapshot.budgets.length > 240) {
    throw new Error('Invalid or excessively large finance snapshot.')
  }
  const workspace = snapshot.workspace
  if (!UUID_PATTERN.test(String(workspace.id ?? '')) || typeof workspace.name !== 'string'
    || !workspace.name.trim() || workspace.name.length > 80 || !SUPPORTED_CURRENCIES.has(workspace.baseCurrency)
    || typeof workspace.locale !== 'string' || !workspace.locale.trim() || workspace.locale.length > 40
    || !isIsoTimestamp(workspace.createdAt) || !Number.isSafeInteger(workspace.schemaVersion) || workspace.schemaVersion < 1) {
    throw new Error('Invalid workspace metadata in snapshot.')
  }
  const categoryMap = new Map()
  for (const category of snapshot.categories) {
    validateCategoryPayload(category)
    if (categoryMap.has(category.id)) throw new Error('Duplicate category in snapshot.')
    categoryMap.set(category.id, category)
  }
  for (const category of categoryMap.values()) {
    if (category.parentId && (!categoryMap.has(category.parentId) || category.parentId === category.id)) {
      throw new Error('Invalid category parent reference in snapshot.')
    }
  }
  const accountMap = new Map()
  for (const account of snapshot.accounts) {
    validateAccountPayload(account)
    if (accountMap.has(account.id)) throw new Error('Duplicate account in snapshot.')
    accountMap.set(account.id, account)
  }
  if (accountMap.size === 0) throw new Error('A workspace must contain at least one account.')
  const transactionIds = new Set()
  for (const transaction of snapshot.transactions) {
    validateTransactionPayload(transaction, { accounts: accountMap, categories: categoryMap })
    if (transactionIds.has(transaction.id)) throw new Error('Duplicate transaction in snapshot.')
    transactionIds.add(transaction.id)
  }
  const budgetIds = new Set()
  const budgetMonths = new Set()
  for (const budget of snapshot.budgets) {
    validateBudgetPayload(budget, { categories: categoryMap, baseCurrency: workspace.baseCurrency })
    if (budgetIds.has(budget.id) || budgetMonths.has(budget.month)) throw new Error('Duplicate budget ID or month in snapshot.')
    budgetIds.add(budget.id)
    budgetMonths.add(budget.month)
  }
}

module.exports = {
  UUID_PATTERN,
  MAX_BIGINT,
  validateCategoryPayload,
  validateAccountPayload,
  validateTransactionPayload,
  validateBudgetPayload,
  validateSnapshotPayload,
}

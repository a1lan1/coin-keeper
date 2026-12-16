import type { Account, Category, Workspace } from './types'

import defaultCategories from '../default-categories.json'

export const DEFAULT_CATEGORIES: Category[] = defaultCategories.map((category) => ({
  ...category,
  kind: category.kind as Category['kind'],
  parentId: category.parentId as string | null,
}))

export function createDefaultWorkspace(): Workspace {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure UUID generation is unavailable in this environment.')
  const locale = typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ru') ? 'ru-RU' : 'en-US'
  return { id: globalThis.crypto.randomUUID(), name: 'My finances', baseCurrency: 'EUR', locale, createdAt: new Date().toISOString(), schemaVersion: 1 }
}

export function createDefaultAccount(workspaceCurrency: Workspace['baseCurrency']): Account {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure UUID generation is unavailable in this environment.')
  const now = new Date().toISOString()
  return {
    id: globalThis.crypto.randomUUID(), name: 'Main account', type: 'bank', currency: workspaceCurrency,
    openingBalanceMinor: 0n, openingDate: now.slice(0, 10), icon: 'landmark', color: '#6257e8',
    isArchived: false, includeInNetWorth: true, version: 1, createdAt: now, updatedAt: now
  }
}

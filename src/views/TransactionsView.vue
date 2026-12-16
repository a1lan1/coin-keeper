<script setup lang="ts">
import { computed, ref } from 'vue'
import { Search, SlidersHorizontal, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Plus, X, Download } from '@lucide/vue'
import { formatMoney, minorToDecimalString } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'

const emit = defineEmits<{ addTransaction: [] }>()
const finance = useFinanceStore()
const { t, intlLocale, locale } = useI18n()
const search = ref('')
const typeFilter = ref('all')
const accountFilter = ref('all')
const periodFilter = ref('all')
const showFilters = ref(false)
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  const now = new Date()
  return [...finance.transactions].filter((item) => {
    const haystack = `${item.description} ${item.merchant ?? ''} ${item.notes ?? ''}`.toLowerCase()
    const matchesSearch = !query || haystack.includes(query)
    const matchesType = typeFilter.value === 'all' || item.type === typeFilter.value
    const matchesAccount = accountFilter.value === 'all' || item.legs.some((leg) => leg.accountId === accountFilter.value)
    const date = new Date(item.occurredAt)
    const matchesPeriod = periodFilter.value === 'all' || (periodFilter.value === 'month' && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()) || (periodFilter.value === 'last-month' && date.getFullYear() === new Date(now.getFullYear(), now.getMonth() - 1, 1).getFullYear() && date.getMonth() === new Date(now.getFullYear(), now.getMonth() - 1, 1).getMonth())
    return matchesSearch && matchesType && matchesAccount && matchesPeriod
  }).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
})
const groups = computed(() => {
  const map = new Map<string, typeof filtered.value>()
  filtered.value.forEach((item) => {
    const key = new Date(item.occurredAt).toLocaleDateString(intlLocale.value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(item)
  })
  return [...map.entries()]
})
function accountName(id: string) { return finance.accounts.find((account) => account.id === id)?.name ?? (locale.value === 'ru' ? 'Счёт' : 'Account') }
function categoryName(id: string) { return finance.categoryById(id)?.name ?? (locale.value === 'ru' ? 'Без категории' : 'Uncategorised') }
function amount(item: (typeof filtered.value)[number]) {
  const formatted = formatMoney(item.amountMinor, item.currency, intlLocale.value)
  return item.type === 'expense' ? `−${formatted}` : item.type === 'income' ? `+${formatted}` : formatted
}
function exportCsv() {
  const rows = [['Date', 'Type', 'Description', 'Merchant', 'Account', 'Category', 'Currency', 'Amount']]
  filtered.value.forEach((item) => rows.push([
    item.occurredAt, item.type, item.description, item.merchant ?? '', accountName(item.legs[0]?.accountId ?? ''),
    item.splits.map((split) => categoryName(split.categoryId)).join('; '), item.currency, minorToDecimalString(item.amountMinor, item.currency)
  ]))
  const safe = (value: string) => `"${value.replace(/^[=+@-]/, "'").replace(/"/g, '""')}"`
  const blob = new Blob([rows.map((row) => row.map(safe).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'transactions.csv'; anchor.click(); URL.revokeObjectURL(url)
}
function clearFilters() { typeFilter.value = 'all'; accountFilter.value = 'all'; periodFilter.value = 'all'; search.value = '' }
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">{{ t('transactions.title').toUpperCase() }}</div><h1>{{ t('transactions.title') }}</h1><p>{{ t('transactions.subtitle') }}</p></div><button class="button button-primary" @click="emit('addTransaction')"><Plus :size="17" /> {{ t('app.addTransaction') }}</button></div>
  <section class="card transaction-page-card">
    <div class="transaction-toolbar"><div class="search-field"><Search :size="17" /><input v-model="search" type="search" :placeholder="t('transactions.searchPlaceholder')" :aria-label="t('transactions.searchPlaceholder')" /></div><button class="button button-outline" :class="{ 'filter-active': typeFilter !== 'all' || accountFilter !== 'all' || periodFilter !== 'all' }" @click="showFilters = !showFilters"><SlidersHorizontal :size="16" /> {{ t('transactions.filters') }}</button><button class="icon-button export-button" aria-label="Export filtered transactions to CSV" :title="t('transactions.exportCsv')" @click="exportCsv"><Download :size="17" /></button></div>
    <div v-if="showFilters" class="filter-panel"><label class="field compact-field"><span>{{ t('common.type') }}</span><select v-model="typeFilter"><option value="all">{{ t('transactions.allTypes') }}</option><option value="expense">{{ t('txForm.expense') }}</option><option value="income">{{ t('txForm.income') }}</option><option value="transfer">{{ t('txForm.transfer') }}</option><option value="adjustment">{{ locale === 'ru' ? 'Корректировка' : 'Adjustment' }}</option></select></label><label class="field compact-field"><span>{{ t('common.account') }}</span><select v-model="accountFilter"><option value="all">{{ t('transactions.allAccounts') }}</option><option v-for="account in finance.accounts" :key="account.id" :value="account.id">{{ account.name }}</option></select></label><label class="field compact-field"><span>{{ t('common.date') }}</span><select v-model="periodFilter"><option value="all">{{ t('transactions.anyTime') }}</option><option value="month">{{ t('transactions.thisMonth') }}</option><option value="last-month">{{ locale === 'ru' ? 'Прошлый месяц' : 'Last month' }}</option></select></label><button class="text-button clear-filter" @click="clearFilters"><X :size="14" /> {{ t('transactions.clearFilters') }}</button></div>
    <div class="transaction-list-heading"><span>{{ t('transactions.showing', { shown: filtered.length, total: finance.transactions.length }) }}</span><span></span></div>
    <div v-if="filtered.length" class="grouped-transactions"><section v-for="group in groups" :key="group[0]" class="transaction-date-group"><h3>{{ group[0] }}</h3><div v-for="item in group[1]" :key="item.id" class="transaction-item"><div class="transaction-icon" :class="`${item.type}-tint`"><ArrowUpRight v-if="item.type === 'expense'" :size="18"/><ArrowDownLeft v-else-if="item.type === 'income'" :size="18"/><ArrowLeftRight v-else :size="18"/></div><div class="transaction-main"><strong>{{ item.description }}</strong><span>{{ item.splits.length ? item.splits.map((split) => categoryName(split.categoryId)).join(' · ') : item.type === 'transfer' ? `${accountName(item.legs[0]?.accountId ?? '')} → ${accountName(item.legs[1]?.accountId ?? '')}` : (locale === 'ru' ? 'Корректировка баланса' : 'Balance adjustment') }}<i v-if="item.merchant"> · {{ item.merchant }}</i></span></div><div class="transaction-account">{{ accountName(item.legs[0]?.accountId ?? '') }}</div><div class="transaction-value" :class="`${item.type}-amount`">{{ amount(item) }}</div><span class="local-state" title="Saved on this device"><i></i>{{ t('common.local') }}</span></div></section></div>
    <div v-else class="empty-state large-empty"><div class="empty-icon"><Search :size="23" /></div><h3>{{ finance.transactions.length ? t('transactions.noMatch') : t('transactions.noTransactions') }}</h3><p>{{ finance.transactions.length ? t('transactions.noMatchCopy') : t('transactions.noTransactionsCopy') }}</p><button v-if="!finance.transactions.length" class="button button-primary" @click="emit('addTransaction')"><Plus :size="16" /> {{ t('app.addTransaction') }}</button><button v-else class="button button-soft" @click="clearFilters">{{ t('transactions.clearFilters') }}</button></div>
  </section>
</template>

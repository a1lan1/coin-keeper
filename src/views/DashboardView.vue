<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowDownLeft, ArrowUpRight, ExternalLink, ArrowLeftRight, Plus, Wallet, PiggyBank, TrendingUp, Receipt, ChevronRight, Calendar, Sparkles } from '@lucide/vue'
import { categoryActual, formatMoney, monthKey } from '@domain'
import type { CurrencyCode } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'

const emit = defineEmits<{ addTransaction: [] }>()
const finance = useFinanceStore()
const { t, intlLocale, locale } = useI18n()
function localeBalanceAdjustment(){ return locale.value === 'ru' ? 'Корректировка баланса' : 'Balance adjustment' }
const month = monthKey()
const currency = computed(() => finance.workspace?.baseCurrency ?? 'EUR')
const monthLabel = computed(() => new Intl.DateTimeFormat(intlLocale.value, { month: 'long', year: 'numeric' }).format(new Date()))
const transactionsThisMonth = computed(() => finance.transactions.filter((item) => item.occurredAt.slice(0, 7) === month))
const income = computed(() => transactionsThisMonth.value.filter((item) => item.type === 'income' && item.currency === currency.value).reduce((sum, item) => sum + item.amountMinor, 0n))
const expenses = computed(() => transactionsThisMonth.value.filter((item) => item.type === 'expense' && item.currency === currency.value).reduce((sum, item) => sum + item.amountMinor, 0n))
const netFlow = computed(() => income.value - expenses.value)
const includedAccounts = computed(() => finance.activeAccounts.filter((item) => item.includeInNetWorth))
const totalBalance = computed(() => includedAccounts.value.filter((item) => item.currency === currency.value).reduce((sum, account) => sum + finance.balanceForAccount(account), 0n))
const otherBalances = computed(() => {
  const map = new Map<CurrencyCode, bigint>()
  includedAccounts.value.filter((item) => item.currency !== currency.value).forEach((account) => map.set(account.currency, (map.get(account.currency) ?? 0n) + finance.balanceForAccount(account)))
  return [...map.entries()]
})
const currentBudget = computed(() => finance.budgets.find((item) => item.month === month))
const budgetAllocations = computed(() => currentBudget.value?.allocations ?? [])
const budgetAllocated = computed(() => budgetAllocations.value.reduce((sum, item) => sum + item.amountMinor, 0n))
const budgetSpent = computed(() => budgetAllocations.value.reduce((sum, item) => sum + categoryActual(finance.transactions, item.categoryId, month, currency.value), 0n))
const budgetRemaining = computed(() => budgetAllocated.value - budgetSpent.value)
const budgetProgress = computed(() => budgetAllocated.value > 0n ? Math.min(100, Number((budgetSpent.value * 100n) / budgetAllocated.value)) : 0)
const recentTransactions = computed(() => [...finance.transactions].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 5))
const topCategories = computed(() => budgetAllocations.value.map((allocation) => {
  const category = finance.categoryById(allocation.categoryId)
  const spent = categoryActual(finance.transactions, allocation.categoryId, month, currency.value)
  return { ...allocation, category, spent, ratio: allocation.amountMinor > 0n ? Math.min(100, Number(spent * 100n / allocation.amountMinor)) : 0 }
}).sort((a, b) => a.spent === b.spent ? 0 : a.spent > b.spent ? -1 : 1).slice(0, 4))
const hasFinancialActivity = computed(() => finance.transactions.length > 0)
const chartBars = computed(() => Array.from({ length: 6 }, (_, index) => {
  const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() - (5 - index))
  const key = monthKey(date)
  const value = finance.transactions.filter((item) => item.type === 'expense' && item.currency === currency.value && item.occurredAt.slice(0, 7) === key).reduce((sum, item) => sum + item.amountMinor, 0n)
  return { label: date.toLocaleDateString(intlLocale.value, { month: 'short' }), value }
}))
const maxBar = computed(() => chartBars.value.reduce((max, bar) => bar.value > max ? bar.value : max, 1n))
function format(value: bigint, code: CurrencyCode = currency.value) { return formatMoney(value, code, intlLocale.value) }
function categoryName(id: string) { return finance.categoryById(id)?.name ?? (locale.value === 'ru' ? 'Без категории' : 'Uncategorised') }
function transactionAmount(item: (typeof recentTransactions.value)[number]) {
  if (item.type === 'expense') return `−${format(item.amountMinor, item.currency)}`
  if (item.type === 'income') return `+${format(item.amountMinor, item.currency)}`
  return format(item.amountMinor, item.currency)
}
function transactionSubline(item: (typeof recentTransactions.value)[number]) {
  if (item.type === 'transfer') return t('txForm.transfer')
  if (item.type === 'adjustment') return localeBalanceAdjustment()
  return item.splits.length ? item.splits.map((split) => categoryName(split.categoryId)).join(', ') : 'Uncategorised'
}
function accountName(id: string) { return finance.accounts.find((account) => account.id === id)?.name ?? (locale.value === 'ru' ? 'Счёт' : 'Account') }
</script>

<template>
  <div class="page-heading page-heading-dashboard">
    <div><div class="eyebrow"><Calendar :size="14" /> {{ monthLabel }}</div><h1>{{ t('dashboard.title') }}</h1><p>{{ t('dashboard.subtitle') }}</p></div>
    <button class="button button-primary" @click="emit('addTransaction')"><Plus :size="17" /> {{ t('app.addTransaction') }}</button>
  </div>

  <p v-if="includedAccounts.some((account) => account.currency !== (finance.workspace?.baseCurrency ?? 'EUR'))" class="muted-note">{{ t('accounts.netWorthNote') }}</p>
  <section class="dashboard-grid">
    <article class="card hero-balance-card">
      <div class="hero-card-top"><div><span class="card-kicker">{{ t('dashboard.totalBalance') }} · {{ currency }}</span><div class="hero-balance">{{ format(totalBalance) }}</div><div class="hero-caption">Across {{ includedAccounts.filter((item) => item.currency === currency).length }} included account{{ includedAccounts.filter((item) => item.currency === currency).length === 1 ? '' : 's' }}</div></div><div class="balance-icon"><Wallet :size="22" /></div></div>
      <div v-if="otherBalances.length" class="other-currency-row"><span>{{ t('common.currency') }}</span><span v-for="entry in otherBalances" :key="entry[0]">{{ format(entry[1], entry[0]) }}</span></div>
      <div class="balance-card-bottom"><div class="balance-card-note"><span class="live-dot"></span>{{ finance.pendingSyncCount > 0 ? t('dashboard.syncingChanges', { count: finance.pendingSyncCount }) : t('app.localDataSafe') }}</div><RouterLink to="/accounts" class="light-link">{{ t('dashboard.viewAccounts') }} <ExternalLink :size="13" /></RouterLink></div>
    </article>

    <article class="card stat-card"><div class="stat-top"><span>{{ t('dashboard.income') }}</span><div class="stat-icon income-icon"><ArrowDownLeft :size="17" /></div></div><div class="stat-value">{{ format(income) }}</div><div class="stat-foot"><span class="stat-neutral">{{ transactionsThisMonth.filter((item) => item.type === 'income').length }} transactions</span><span class="stat-period">This month</span></div></article>
    <article class="card stat-card"><div class="stat-top"><span>{{ t('dashboard.expenses') }}</span><div class="stat-icon expense-icon"><ArrowUpRight :size="17" /></div></div><div class="stat-value">{{ format(expenses) }}</div><div class="stat-foot"><span class="stat-neutral">{{ transactionsThisMonth.filter((item) => item.type === 'expense').length }} transactions</span><span class="stat-period">This month</span></div></article>
    <article class="card stat-card"><div class="stat-top"><span>{{ t('dashboard.netFlow') }}</span><div class="stat-icon flow-icon"><TrendingUp :size="17" /></div></div><div class="stat-value" :class="netFlow >= 0n ? 'positive-value' : 'negative-value'">{{ netFlow >= 0n ? '+' : '−' }}{{ format(netFlow >= 0n ? netFlow : -netFlow) }}</div><div class="stat-foot"><span class="stat-neutral">{{ t('dashboard.netFlow') }}</span><span class="stat-period">This month</span></div></article>

    <article class="card budget-overview-card">
      <div class="section-card-heading"><div><div class="section-eyebrow">{{ t('dashboard.budgetOverview').toUpperCase() }}</div><h2>{{ t('dashboard.budgetOverview') }}</h2></div><RouterLink to="/budgets" class="subtle-link">{{ t('dashboard.viewAll') }} <ChevronRight :size="15" /></RouterLink></div>
      <template v-if="currentBudget && budgetAllocated > 0n">
        <div class="budget-summary"><div><strong>{{ format(budgetRemaining) }}</strong><span>{{ t('dashboard.left') }}</span></div><div class="budget-spend"><strong>{{ format(budgetSpent) }}</strong><span>of {{ format(budgetAllocated) }}</span></div></div>
        <div class="progress-track large-progress"><div class="progress-fill" :class="budgetProgress > 100 ? 'over' : ''" :style="{ width: `${budgetProgress}%` }"></div></div>
        <div class="progress-caption"><span>{{ budgetProgress }}% of budget used</span><span>{{ format(budgetAllocated) }} planned</span></div>
        <div class="budget-category-list"><div v-for="item in topCategories" :key="item.categoryId" class="budget-category-row"><span class="category-color-dot" :style="{ background: item.category?.color }"></span><span class="budget-category-name">{{ item.category?.name }}</span><span class="budget-category-value">{{ format(item.spent) }} <i>/ {{ format(item.amountMinor) }}</i></span></div></div>
      </template>
      <div v-else class="empty-budget"><div class="empty-icon"><PiggyBank :size="22" /></div><div><strong>{{ t('dashboard.noBudgets') }}</strong><p>{{ t('dashboard.noBudgetsCopy') }}</p><RouterLink to="/budgets" class="text-link">{{ t('dashboard.createBudget') }} <ArrowUpRight :size="14" /></RouterLink></div></div>
    </article>

    <article class="card spending-card">
      <div class="section-card-heading"><div><div class="section-eyebrow">{{ t('dashboard.spendingByCategory').toUpperCase() }}</div><h2>{{ t('analytics.last6Months') }}</h2></div><span class="chart-legend"><i></i> {{ t('dashboard.expenses') }}</span></div>
      <div class="bar-chart" role="img" aria-label="Expense totals for the last six months"><div v-for="bar in chartBars" :key="bar.label" class="bar-chart-column"><div class="bar-value">{{ bar.value > 0n ? format(bar.value).replace(currency, '').trim() : '—' }}</div><div class="bar-track"><div class="bar-fill" :class="bar.label === chartBars[5]?.label ? 'current' : ''" :style="{ height: `${bar.value === 0n ? 3 : Number(bar.value * 100n / maxBar)}%` }"></div></div><span>{{ bar.label }}</span></div></div>
      <div class="chart-note">{{ t('analytics.localNote') }}</div>
    </article>

    <article class="card recent-card">
      <div class="section-card-heading"><div><div class="section-eyebrow">{{ t('dashboard.recentActivity').toUpperCase() }}</div><h2>{{ t('dashboard.recentActivity') }}</h2></div><RouterLink to="/transactions" class="subtle-link">{{ t('dashboard.viewAll') }} <ChevronRight :size="15" /></RouterLink></div>
      <div v-if="recentTransactions.length" class="recent-list"><div v-for="item in recentTransactions" :key="item.id" class="recent-row"><div class="transaction-icon" :class="`${item.type}-tint`"><ArrowUpRight v-if="item.type === 'expense'" :size="17"/><ArrowDownLeft v-else-if="item.type === 'income'" :size="17"/><ArrowLeftRight v-else :size="17"/></div><div class="recent-description"><strong>{{ item.description }}</strong><span>{{ transactionSubline(item) }} · {{ accountName(item.legs[0]?.accountId ?? '') }}</span></div><div class="recent-amount" :class="`${item.type}-amount`">{{ transactionAmount(item) }}<small>{{ new Date(item.occurredAt).toLocaleDateString(intlLocale, { day: 'numeric', month: 'short' }) }}</small></div></div></div>
      <div v-else class="empty-activity"><div class="empty-icon"><Receipt :size="22" /></div><strong>{{ t('dashboard.noTransactions') }}</strong><p>{{ t('dashboard.noTransactionsCopy') }}</p><button class="button button-soft" @click="emit('addTransaction')"><Plus :size="15" /> {{ t('app.addTransaction') }}</button></div>
    </article>
  </section>

  <section v-if="!hasFinancialActivity" class="first-run-note"><div class="first-run-art"><Sparkles :size="18" /></div><div><strong>{{ t('dashboard.firstTransaction') }}</strong><p>{{ t('dashboard.firstTransactionCopy') }}</p></div><button class="text-link" @click="emit('addTransaction')">{{ t('app.addTransaction') }} <ArrowUpRight :size="14" /></button></section>
</template>

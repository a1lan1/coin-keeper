<script setup lang="ts">
import { computed, ref } from 'vue'
import { BarChart3, ArrowUpRight, ArrowDownRight, Calendar, Info } from '@lucide/vue'
import { formatMoney, monthKey } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'

const finance = useFinanceStore()
const { t, intlLocale } = useI18n()
const range = ref(6)
const currency = computed(() => finance.workspace?.baseCurrency ?? 'EUR')
const chartData = computed(() => Array.from({ length: range.value }, (_, index) => {
  const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() - (range.value - 1 - index))
  const key = monthKey(date)
  const income = finance.transactions.filter((item) => item.type === 'income' && item.currency === currency.value && item.occurredAt.slice(0, 7) === key).reduce((sum, item) => sum + item.amountMinor, 0n)
  const expense = finance.transactions.filter((item) => item.type === 'expense' && item.currency === currency.value && item.occurredAt.slice(0, 7) === key).reduce((sum, item) => sum + item.amountMinor, 0n)
  return { key, label: date.toLocaleDateString(intlLocale.value, { month: 'short' }), income, expense, net: income - expense }
}))
const maxValue = computed(() => chartData.value.reduce((max, item) => item.income > max ? item.income : item.expense > max ? item.expense : max, 1n))
const currentMonth = monthKey()
const categoryBreakdown = computed(() => {
  const map = new Map<string, bigint>()
  finance.transactions.filter((item) => item.type === 'expense' && item.currency === currency.value && item.occurredAt.slice(0, 7) === currentMonth).forEach((item) => item.splits.forEach((split) => map.set(split.categoryId, (map.get(split.categoryId) ?? 0n) + split.amountMinor)))
  return [...map.entries()].map(([id, amount]) => ({ category: finance.categoryById(id), amount })).sort((a, b) => a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1)
})
const totalExpenses = computed(() => categoryBreakdown.value.reduce((sum, item) => sum + item.amount, 0n))
const currentIncome = computed(() => chartData.value[chartData.value.length - 1]?.income ?? 0n)
const currentExpense = computed(() => chartData.value[chartData.value.length - 1]?.expense ?? 0n)
const currentNet = computed(() => currentIncome.value - currentExpense.value)
function format(value: bigint) { return formatMoney(value, currency.value, intlLocale.value) }
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">{{ t('analytics.title').toUpperCase() }}</div><h1>{{ t('analytics.title') }}</h1><p>{{ t('analytics.subtitle') }}</p></div><label class="range-select"><Calendar :size="16" /><select v-model.number="range" aria-label="Chart period"><option :value="3">{{ t('analytics.last3Months') }}</option><option :value="6">{{ t('analytics.last6Months') }}</option><option :value="12">{{ t('analytics.thisYear') }}</option></select></label></div>
  <div class="analytics-summary-grid"><article class="card analytics-summary-card"><div class="analytics-summary-icon income-icon"><ArrowDownRight :size="18" /></div><span>{{ t('analytics.income') }}</span><strong>{{ format(currentIncome) }}</strong></article><article class="card analytics-summary-card"><div class="analytics-summary-icon expense-icon"><ArrowUpRight :size="18" /></div><span>{{ t('analytics.expenses') }}</span><strong>{{ format(currentExpense) }}</strong></article><article class="card analytics-summary-card"><div class="analytics-summary-icon flow-icon"><BarChart3 :size="18" /></div><span>{{ t('analytics.netFlow') }}</span><strong :class="currentNet >= 0n ? 'positive-value' : 'negative-value'">{{ format(currentNet) }}</strong></article></div>
  <div class="analytics-grid"><article class="card analytics-chart-card"><div class="section-card-heading"><div><div class="section-eyebrow">{{ t('analytics.cashFlow').toUpperCase() }}</div><h2>{{ t('analytics.cashFlow') }}</h2></div><div class="chart-legend-group"><span><i class="legend-income"></i> {{ t('analytics.income') }}</span><span><i class="legend-expense"></i> {{ t('analytics.expenses') }}</span></div></div><div class="cashflow-chart" role="img" :aria-label="`Income and expenses over the last ${range} months`"><div v-for="item in chartData" :key="item.key" class="cashflow-group"><div class="cashflow-bars"><div class="cashflow-bar income-bar" :style="{ height: `${Number(item.income * 100n / maxValue)}%` }" :title="`Income ${format(item.income)}`"></div><div class="cashflow-bar expense-bar" :style="{ height: `${Number(item.expense * 100n / maxValue)}%` }" :title="`Expenses ${format(item.expense)}`"></div></div><span>{{ item.label }}</span></div></div><div class="chart-note">{{ t('analytics.localNote') }}</div></article>
    <article class="card analytics-category-card"><div class="section-card-heading"><div><div class="section-eyebrow">{{ t('analytics.thisMonth').toUpperCase() }}</div><h2>{{ t('analytics.spendingByCategory') }}</h2></div></div><div v-if="categoryBreakdown.length" class="category-breakdown"><div class="category-donut" :style="{ background: `conic-gradient(${categoryBreakdown.map((item, index) => `${item.category?.color ?? '#9aa3b3'} ${Number(categoryBreakdown.slice(0,index).reduce((sum, x) => sum + x.amount, 0n) * 100n / totalExpenses)}% ${Number(categoryBreakdown.slice(0,index+1).reduce((sum, x) => sum + x.amount, 0n) * 100n / totalExpenses)}%`).join(', ')})` }"><div><strong>{{ format(totalExpenses) }}</strong><span>{{ t('analytics.total') }}</span></div></div><div class="category-legend"> <div v-for="item in categoryBreakdown.slice(0, 6)" :key="item.category?.id" class="category-legend-row"><i :style="{ background: item.category?.color }"></i><span>{{ item.category?.name }}</span><strong>{{ format(item.amount) }}</strong></div></div></div><div v-else class="empty-chart"><div class="empty-icon"><BarChart3 :size="22" /></div><strong>{{ t('analytics.noCategoryData') }}</strong><p>{{ t('analytics.noCategoryDataCopy') }}</p></div></article>
  </div>
  <div class="analytics-info"><Info :size="16" /><span>{{ t('analytics.localNote') }}</span></div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus, ChevronLeft, ChevronRight, PiggyBank, ArrowUpRight, AlertCircle, CheckCircle, Calendar } from '@lucide/vue'
import { categoryActual, formatMoney, monthKey } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'
import BudgetDialog from '@/components/BudgetDialog.vue'

const finance = useFinanceStore()
const { t, intlLocale, locale } = useI18n()
const currentMonth = ref(monthKey())
const dialogOpen = ref(false)
const currency = computed(() => finance.workspace?.baseCurrency ?? 'EUR')
const budget = computed(() => finance.budgets.find((item) => item.month === currentMonth.value))
const rows = computed(() => (budget.value?.allocations ?? []).map((allocation) => {
  const category = finance.categoryById(allocation.categoryId)
  const spent = categoryActual(finance.transactions, allocation.categoryId, currentMonth.value, currency.value)
  const remaining = allocation.amountMinor - spent
  const percent = allocation.amountMinor > 0n ? Number(spent * 100n / allocation.amountMinor) : 0
  return { ...allocation, category, spent, remaining, percent: Math.min(100, percent), over: spent > allocation.amountMinor }
}).sort((a, b) => a.spent === b.spent ? 0 : a.spent > b.spent ? -1 : 1))
const totalAllocated = computed(() => rows.value.reduce((sum, item) => sum + item.amountMinor, 0n))
const totalSpent = computed(() => rows.value.reduce((sum, item) => sum + item.spent, 0n))
const totalRemaining = computed(() => totalAllocated.value - totalSpent.value)
const totalPercent = computed(() => totalAllocated.value > 0n ? Math.min(100, Number(totalSpent.value * 100n / totalAllocated.value)) : 0)
const monthLabel = computed(() => new Date(`${currentMonth.value}-01T12:00:00`).toLocaleDateString(intlLocale.value, { month: 'long', year: 'numeric' }))
function shiftMonth(delta: number) { const date = new Date(`${currentMonth.value}-01T12:00:00`); date.setMonth(date.getMonth() + delta); currentMonth.value = monthKey(date) }
function format(value: bigint) { return formatMoney(value, currency.value, intlLocale.value) }
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">{{ t('budgets.title').toUpperCase() }}</div><h1>{{ t('budgets.title') }}</h1><p>{{ t('budgets.subtitle') }}</p></div><button class="button button-primary" @click="dialogOpen = true"><Plus :size="17" /> {{ budget ? t('budgets.editBudgets') : t('budgets.createFirst') }}</button></div>
  <section class="card budget-period-card"><div class="period-controls"><button class="icon-button" :aria-label="t('budgets.previousMonth')" @click="shiftMonth(-1)"><ChevronLeft :size="18" /></button><div class="period-title"><Calendar :size="17" /><strong>{{ monthLabel }}</strong><span>{{ t('dashboard.thisMonth') }}</span></div><button class="icon-button" :aria-label="t('budgets.nextMonth')" @click="shiftMonth(1)"><ChevronRight :size="18" /></button></div>
    <template v-if="budget && rows.length"><div class="budget-totals-grid"><div><span>{{ t('budgets.budgeted') }}</span><strong>{{ format(totalAllocated) }}</strong></div><div><span>{{ t('budgets.spent') }}</span><strong>{{ format(totalSpent) }}</strong></div><div><span>{{ t('budgets.leftToSpend') }}</span><strong :class="totalRemaining < 0n ? 'negative-value' : 'positive-value'">{{ format(totalRemaining) }}</strong></div></div><div class="budget-total-progress"><div class="progress-track large-progress"><div class="progress-fill" :class="totalSpent > totalAllocated ? 'over' : ''" :style="{ width: `${totalPercent}%` }"></div></div><div class="progress-caption"><span>{{ totalPercent }}{{ t('budgets.used', { percent: totalPercent }) }}</span><span>{{ rows.filter((item) => item.over).length }} {{ locale==='ru' ? 'категорий с превышением' : 'categories over limit' }}</span></div></div></template>
    <div v-else class="budget-empty-inline"><div class="empty-icon"><PiggyBank :size="22" /></div><div><strong>{{ t('budgets.noBudgetsTitle') }}</strong><p>{{ t('budgets.noBudgetsCopy') }}</p><button class="text-link" @click="dialogOpen = true">{{ t('budgets.createFirst') }} <ArrowUpRight :size="14" /></button></div></div>
  </section>
  <section v-if="rows.length" class="budget-category-section"><div class="section-title-row"><div><h2>{{ t('budgets.budgetedCategories') }}</h2><p>{{ t('budgets.budgetVsActual') }}</p></div><span class="category-count">{{ rows.length }} {{ locale==='ru' ? 'категорий' : 'categories' }}</span></div><div class="budget-card-grid"><article v-for="item in rows" :key="item.categoryId" class="card budget-category-card"><div class="budget-row-top"><span class="category-icon-bubble" :style="{ '--category-color': item.category?.color }">{{ item.category?.icon === 'house' ? '⌂' : item.category?.icon === 'car' ? '↗' : item.category?.icon === 'shopping-cart' ? '◌' : item.category?.icon === 'utensils' ? '◡' : '✦' }}</span><div class="budget-category-title"><strong>{{ item.category?.name ?? t('common.category') }}</strong><small>{{ item.over ? t('budgets.over') : t('budgets.onTrack') }}</small></div><span class="budget-status-icon" :class="item.over ? 'warning' : 'good'"> <AlertCircle v-if="item.over" :size="17"/><CheckCircle v-else :size="17"/></span></div><div class="budget-category-numbers"><strong>{{ format(item.spent) }}</strong><span >{{ locale==='ru' ? 'из ' : 'of ' }}{{ format(item.amountMinor) }}</span></div><div class="progress-track"><div class="progress-fill" :class="item.over ? 'over' : ''" :style="{ width: `${item.percent}%` }"></div></div><div class="budget-bottom-row"><span>{{ item.percent }}{{ t('budgets.used', { percent: totalPercent }) }}</span><strong :class="item.over ? 'negative-value' : ''">{{ item.over ? `${format(-item.remaining)} over` : `${format(item.remaining)} left` }}</strong></div></article></div></section>
  <div class="budget-footnote"><CheckCircle :size="16" /> {{ t('budgets.budgetTip') }}</div>
  <BudgetDialog v-model="dialogOpen" :month="currentMonth" />
</template>


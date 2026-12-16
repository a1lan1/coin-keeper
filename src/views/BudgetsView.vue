<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus, ChevronLeft, ChevronRight, PiggyBank, ArrowUpRight, AlertCircle, CheckCircle, Calendar } from '@lucide/vue'
import { categoryActual, formatMoney, monthKey } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import BudgetDialog from '@/components/BudgetDialog.vue'

const finance = useFinanceStore()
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
const monthLabel = computed(() => new Date(`${currentMonth.value}-01T12:00:00`).toLocaleDateString('en-IE', { month: 'long', year: 'numeric' }))
function shiftMonth(delta: number) { const date = new Date(`${currentMonth.value}-01T12:00:00`); date.setMonth(date.getMonth() + delta); currentMonth.value = monthKey(date) }
function format(value: bigint) { return formatMoney(value, currency.value, finance.workspace?.locale ?? 'en-IE') }
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">A PLAN FOR EVERY EURO</div><h1>Budgets</h1><p>Set a thoughtful limit. Spend with a little more confidence.</p></div><button class="button button-primary" @click="dialogOpen = true"><Plus :size="17" /> {{ budget ? 'Edit budget' : 'Set monthly budget' }}</button></div>
  <section class="card budget-period-card"><div class="period-controls"><button class="icon-button" aria-label="Previous month" @click="shiftMonth(-1)"><ChevronLeft :size="18" /></button><div class="period-title"><Calendar :size="17" /><strong>{{ monthLabel }}</strong><span>Monthly overview</span></div><button class="icon-button" aria-label="Next month" @click="shiftMonth(1)"><ChevronRight :size="18" /></button></div>
    <template v-if="budget && rows.length"><div class="budget-totals-grid"><div><span>Planned</span><strong>{{ format(totalAllocated) }}</strong></div><div><span>Spent</span><strong>{{ format(totalSpent) }}</strong></div><div><span>Remaining</span><strong :class="totalRemaining < 0n ? 'negative-value' : 'positive-value'">{{ format(totalRemaining) }}</strong></div></div><div class="budget-total-progress"><div class="progress-track large-progress"><div class="progress-fill" :class="totalSpent > totalAllocated ? 'over' : ''" :style="{ width: `${totalPercent}%` }"></div></div><div class="progress-caption"><span>{{ totalPercent }}% used</span><span>{{ rows.filter((item) => item.over).length }} categories over limit</span></div></div></template>
    <div v-else class="budget-empty-inline"><div class="empty-icon"><PiggyBank :size="22" /></div><div><strong>No plan for this month yet</strong><p>Start by setting limits for groceries, housing and the categories that matter to you.</p><button class="text-link" @click="dialogOpen = true">Create this month's budget <ArrowUpRight :size="14" /></button></div></div>
  </section>
  <section v-if="rows.length" class="budget-category-section"><div class="section-title-row"><div><h2>Category budgets</h2><p>Actual spending comes from expense transactions only.</p></div><span class="category-count">{{ rows.length }} categories</span></div><div class="budget-card-grid"><article v-for="item in rows" :key="item.categoryId" class="card budget-category-card"><div class="budget-row-top"><span class="category-icon-bubble" :style="{ '--category-color': item.category?.color }">{{ item.category?.icon === 'house' ? '⌂' : item.category?.icon === 'car' ? '↗' : item.category?.icon === 'shopping-cart' ? '◌' : item.category?.icon === 'utensils' ? '◡' : '✦' }}</span><div class="budget-category-title"><strong>{{ item.category?.name ?? 'Category' }}</strong><small>{{ item.over ? 'Over budget' : 'On track' }}</small></div><span class="budget-status-icon" :class="item.over ? 'warning' : 'good'"> <AlertCircle v-if="item.over" :size="17"/><CheckCircle v-else :size="17"/></span></div><div class="budget-category-numbers"><strong>{{ format(item.spent) }}</strong><span>of {{ format(item.amountMinor) }}</span></div><div class="progress-track"><div class="progress-fill" :class="item.over ? 'over' : ''" :style="{ width: `${item.percent}%` }"></div></div><div class="budget-bottom-row"><span>{{ item.percent }}% used</span><strong :class="item.over ? 'negative-value' : ''">{{ item.over ? `${format(-item.remaining)} over` : `${format(item.remaining)} left` }}</strong></div></article></div></section>
  <div class="budget-footnote"><CheckCircle :size="16" /> Budgets use {{ currency }} only; foreign-currency expenses are not converted. No rollover is applied in this version.</div>
  <BudgetDialog v-model="dialogOpen" :month="currentMonth" />
</template>


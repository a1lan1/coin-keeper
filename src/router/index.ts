import { createRouter, createWebHashHistory } from 'vue-router'
import DashboardView from '@/views/DashboardView.vue'
import TransactionsView from '@/views/TransactionsView.vue'
import AccountsView from '@/views/AccountsView.vue'
import BudgetsView from '@/views/BudgetsView.vue'
import AnalyticsView from '@/views/AnalyticsView.vue'
import ExchangeRatesView from '@/views/ExchangeRatesView.vue'
import SettingsView from '@/views/SettingsView.vue'

export const routes = [
  { path: '/', name: 'overview', component: DashboardView, meta: { title: 'Overview', titleKey: 'nav.overview' } },
  { path: '/transactions', name: 'transactions', component: TransactionsView, meta: { title: 'Transactions', titleKey: 'nav.transactions' } },
  { path: '/accounts', name: 'accounts', component: AccountsView, meta: { title: 'Accounts', titleKey: 'nav.accounts' } },
  { path: '/budgets', name: 'budgets', component: BudgetsView, meta: { title: 'Budgets', titleKey: 'nav.budgets' } },
  { path: '/analytics', name: 'analytics', component: AnalyticsView, meta: { title: 'Analytics', titleKey: 'nav.analytics' } },
  { path: '/rates', name: 'rates', component: ExchangeRatesView, meta: { title: 'Exchange rates', titleKey: 'nav.rates' } },
  { path: '/settings', name: 'settings', component: SettingsView, meta: { title: 'Settings', titleKey: 'nav.settings' } }
]

const router = createRouter({ history: createWebHashHistory(), routes })
export default router

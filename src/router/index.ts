import { createRouter, createWebHashHistory } from 'vue-router'
import DashboardView from '@/views/DashboardView.vue'
import TransactionsView from '@/views/TransactionsView.vue'
import AccountsView from '@/views/AccountsView.vue'
import BudgetsView from '@/views/BudgetsView.vue'
import AnalyticsView from '@/views/AnalyticsView.vue'
import SettingsView from '@/views/SettingsView.vue'

export const routes = [
  { path: '/', name: 'overview', component: DashboardView, meta: { title: 'Overview' } },
  { path: '/transactions', name: 'transactions', component: TransactionsView, meta: { title: 'Transactions' } },
  { path: '/accounts', name: 'accounts', component: AccountsView, meta: { title: 'Accounts' } },
  { path: '/budgets', name: 'budgets', component: BudgetsView, meta: { title: 'Budgets' } },
  { path: '/analytics', name: 'analytics', component: AnalyticsView, meta: { title: 'Analytics' } },
  { path: '/settings', name: 'settings', component: SettingsView, meta: { title: 'Settings' } }
]

const router = createRouter({ history: createWebHashHistory(), routes })
export default router

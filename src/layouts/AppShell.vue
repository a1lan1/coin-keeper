<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, RouterLink, RouterView } from 'vue-router'
import { LayoutDashboard, Receipt, Wallet, BarChart3, PiggyBank, Settings, Plus, Search, Menu, X, CloudOff, CheckCircle } from '@lucide/vue'
import { useFinanceStore } from '@/stores/finance'
import BrandMark from '@/components/BrandMark.vue'

const emit = defineEmits<{ addTransaction: [] }>()
const route = useRoute()
const finance = useFinanceStore()
const mobileMenuOpen = ref(false)
const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
const links = [
  { label: 'Overview', to: '/', icon: LayoutDashboard },
  { label: 'Transactions', to: '/transactions', icon: Receipt },
  { label: 'Accounts', to: '/accounts', icon: Wallet },
  { label: 'Budgets', to: '/budgets', icon: PiggyBank },
  { label: 'Analytics', to: '/analytics', icon: BarChart3 }
]
const title = computed(() => String(route.meta.title ?? 'Overview'))
const dateLabel = computed(() => new Intl.DateTimeFormat('en-IE', { month: 'long', year: 'numeric' }).format(new Date()))
function quickAdd() { emit('addTransaction'); mobileMenuOpen.value = false }
function handleOnline() {
  online.value = true
  void finance.refresh().catch(() => undefined)
}
function handleOffline() { online.value = false }
onMounted(() => {
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
})
onUnmounted(() => {
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
})
</script>

<template>
  <div class="app-frame">
    <aside class="sidebar" :class="{ 'sidebar-open': mobileMenuOpen }">
      <div class="sidebar-brand">
        <BrandMark class="brand-mark" />
        <div><div class="brand-name">Coin Keeper</div><div class="brand-caption">YOUR MONEY, IN FOCUS</div></div>
        <button class="icon-button sidebar-close" aria-label="Close navigation" @click="mobileMenuOpen = false"><X :size="18" /></button>
      </div>

      <div class="workspace-switcher">
        <div class="workspace-avatar">{{ finance.workspace?.name.slice(0, 1).toUpperCase() ?? 'M' }}</div>
        <div class="workspace-meta"><strong>{{ finance.workspace?.name ?? 'My finances' }}</strong><span>Personal workspace</span></div>
        <span class="tiny-chevron">⌄</span>
      </div>

      <div class="nav-label">WORKSPACE</div>
      <nav class="primary-nav" aria-label="Main navigation">
        <RouterLink v-for="item in links" :key="item.to" :to="item.to" class="nav-link" :class="{ active: route.path === item.to }" @click="mobileMenuOpen = false">
          <component :is="item.icon" :size="19" :stroke-width="1.8" /><span>{{ item.label }}</span>
          <span v-if="item.to === '/transactions' && finance.transactions.length" class="nav-count">{{ finance.transactions.length }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-spacer"></div>
      <div class="sidebar-tip">
        <div class="tip-icon"><span>✦</span></div>
        <strong>A clearer view of money.</strong>
        <p>Your finances stay on this device. Cloud sync can be connected when you're ready.</p>
      </div>
      <RouterLink to="/settings" class="nav-link settings-link" :class="{ active: route.path === '/settings' }"><Settings :size="19" /><span>Settings</span></RouterLink>
      <div class="sidebar-footer"><span class="status-dot"></span><span>Local workspace</span><span class="version-label">v0.2.0</span></div>
    </aside>

    <div v-if="mobileMenuOpen" class="sidebar-backdrop" @click="mobileMenuOpen = false"></div>

    <main class="main-area">
      <header class="topbar">
        <div class="topbar-left">
          <button class="icon-button mobile-menu-button" aria-label="Open navigation" @click="mobileMenuOpen = true"><Menu :size="20" /></button>
          <div class="breadcrumb"><span>Workspace</span><span class="breadcrumb-separator">/</span><strong>{{ title }}</strong></div>
        </div>
        <div class="topbar-actions">
          <div class="connection-pill" :class="online ? 'is-local' : 'is-offline'">
            <CheckCircle v-if="online" :size="14" /><CloudOff v-else :size="14" />
            <span>{{ online ? 'Saved locally' : 'Offline mode' }}</span>
          </div>
          <button class="icon-button search-shortcut" aria-label="Search transactions" @click="$router.push('/transactions')"><Search :size="18" /></button>
          <button class="button button-primary top-add" @click="quickAdd"><Plus :size="17" /><span>Add transaction</span></button>
        </div>
      </header>

      <div class="page-content"><RouterView v-slot="{ Component }"><component :is="Component" @add-transaction="quickAdd" /></RouterView></div>
      <button class="mobile-fab" aria-label="Add transaction" @click="quickAdd"><Plus :size="23" /></button>
      <nav class="mobile-tabbar" aria-label="Mobile navigation">
        <RouterLink v-for="item in [links[0], links[1], links[3], links[2]]" :key="item.to" :to="item.to" class="mobile-tab" :class="{ active: route.path === item.to }">
          <component :is="item.icon" :size="20" /><span>{{ item.label === 'Overview' ? 'Home' : item.label }}</span>
        </RouterLink>
      </nav>
      <footer class="app-footer"><span>Coin Keeper · Local-first by design</span><span>{{ dateLabel }}</span></footer>
    </main>
  </div>
</template>

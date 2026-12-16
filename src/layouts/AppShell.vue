<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, RouterLink, RouterView } from 'vue-router'
import { LayoutDashboard, Receipt, Wallet, BarChart3, PiggyBank, Settings, Plus, Search, Menu, X, CloudOff, CheckCircle, Moon, Sun, Languages } from '@lucide/vue'
import { useFinanceStore } from '@/stores/finance'
import BrandMark from '@/components/BrandMark.vue'
import { useI18n } from '@/i18n'
import { applyTheme, getStoredTheme, toggleTheme, type ThemePreference } from '@/lib/theme'

const emit = defineEmits<{ addTransaction: [] }>()
const route = useRoute()
const finance = useFinanceStore()
const { t, toggleLocale, locale } = useI18n()
const mobileMenuOpen = ref(false)
const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
const theme = ref<ThemePreference>(getStoredTheme())
const isDark = computed(() => theme.value === 'dark' || (theme.value === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches))
const links = computed(() => [
  { label: t('nav.overview'), to: '/', icon: LayoutDashboard },
  { label: t('nav.transactions'), to: '/transactions', icon: Receipt },
  { label: t('nav.accounts'), to: '/accounts', icon: Wallet },
  { label: t('nav.budgets'), to: '/budgets', icon: PiggyBank },
  { label: t('nav.analytics'), to: '/analytics', icon: BarChart3 }
])
const title = computed(() => {
  const key = String(route.meta.titleKey ?? '')
  return key ? t(key) : String(route.meta.title ?? t('nav.overview'))
})
function quickAdd() { emit('addTransaction'); mobileMenuOpen.value = false }
function handleOnline() {
  online.value = true
  void finance.refresh()
}
function handleOffline() { online.value = false }
function onThemeToggle() { theme.value = toggleTheme() }
function syncLabel() {
  if (finance.saving) return t('app.syncing')
  if (finance.pendingSyncCount > 0) return `${finance.pendingSyncCount} ${t('app.pending')}`
  return t('app.upToDate')
}
function syncTheme() { theme.value = getStoredTheme() }
onMounted(() => {
  applyTheme(theme.value)
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  window.addEventListener('themechange', syncTheme)
})
onUnmounted(() => {
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
  window.removeEventListener('themechange', syncTheme)
})
</script>

<template>
  <div class="app-frame">
    <div v-if="mobileMenuOpen" class="sidebar-backdrop" @click="mobileMenuOpen = false"></div>
    <aside class="sidebar" :class="{ 'sidebar-open': mobileMenuOpen }">
      <div class="sidebar-brand">
        <BrandMark class="brand-mark" />
        <div>
          <div class="brand-name">Coin Keeper</div>
          <div class="brand-caption">{{ t('app.caption') }}</div>
        </div>
        <button class="icon-button sidebar-close" :aria-label="t('app.closeMenu')" @click="mobileMenuOpen = false"><X :size="18" /></button>
      </div>

      <div class="workspace-switcher">
        <div class="workspace-avatar">{{ finance.workspace?.name?.slice(0, 1) ?? 'M' }}</div>
        <div class="workspace-meta">
          <strong>{{ finance.workspace?.name ?? t('app.localWorkspace') }}</strong>
          <span>{{ t('app.onThisDevice') }}</span>
        </div>
        <span class="tiny-chevron">›</span>
      </div>

      <div class="nav-label">{{ t('app.caption') }}</div>
      <nav class="primary-nav" :aria-label="t('app.caption')">
        <RouterLink v-for="item in links" :key="item.to" :to="item.to" class="nav-link" :class="{ active: route.path === item.to }" @click="mobileMenuOpen = false">
          <component :is="item.icon" :size="19" />
          <span>{{ item.label }}</span>
          <span v-if="item.to === '/transactions' && finance.transactions.length" class="nav-count">{{ finance.transactions.length }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-spacer"></div>

      <div class="sidebar-tip">
        <div class="tip-icon"><CheckCircle :size="15" /></div>
        <strong>{{ t('app.localOnly') }}</strong>
        <p>{{ t('dashboard.localMode') }}</p>
      </div>

      <RouterLink to="/settings" class="nav-link settings-link" :class="{ active: route.path === '/settings' }" @click="mobileMenuOpen = false">
        <Settings :size="19" />
        <span>{{ t('nav.settings') }}</span>
      </RouterLink>

      <div class="sidebar-footer">
        <span class="status-dot"></span>
        <span>{{ t('app.localOnly') }}</span>
        <span class="version-label">{{ t('app.version') }}</span>
      </div>
    </aside>

    <main class="main-area">
      <header class="topbar">
        <div class="topbar-left">
          <button class="icon-button mobile-menu-button" :aria-label="t('app.toggleMenu')" @click="mobileMenuOpen = !mobileMenuOpen"><Menu :size="20" /></button>
          <div class="breadcrumb">
            <span>{{ t('app.name') }}</span>
            <span class="breadcrumb-separator">/</span>
            <strong>{{ title }}</strong>
          </div>
        </div>
        <div class="topbar-actions">
          <div class="connection-pill" :class="{ 'is-offline': !online }" :title="online ? t('app.localDataSafe') : t('app.offline')">
            <CloudOff v-if="!online" :size="15" />
            <CheckCircle v-else :size="15" />
            <span>{{ online ? syncLabel() : t('app.offline') }}</span>
          </div>
          <button class="icon-button quick-toggle" type="button" :aria-label="t('settings.language')" :title="locale === 'ru' ? 'Русский / English' : 'English / Русский'" @click="toggleLocale()">
            <Languages :size="18" />
            <span class="quick-toggle-label">{{ locale.toUpperCase() }}</span>
          </button>
          <button class="icon-button quick-toggle" type="button" :aria-label="t('settings.appearance')" :title="isDark ? t('settings.dark') : t('settings.light')" @click="onThemeToggle">
            <Sun v-if="isDark" :size="18" />
            <Moon v-else :size="18" />
          </button>
          <div class="search-shortcut" :title="t('app.search')">
            <Search :size="17" />
            <span>{{ t('app.search') }}</span>
            <kbd>⌘K</kbd>
          </div>
          <button class="button button-primary top-add" @click="quickAdd"><Plus :size="18" /><span>{{ t('app.addTransaction') }}</span></button>
        </div>
      </header>

      <div class="page-content">
        <RouterView @add-transaction="quickAdd" />
      </div>

      <footer class="app-footer">
        <span>© 2026 Coin Keeper · {{ t('app.localOnly') }}</span>
        <span>{{ t('app.localOnly') }} · {{ t('app.safeToClose') }}</span>
      </footer>
    </main>

    <button class="mobile-fab" :aria-label="t('app.addTransaction')" @click="quickAdd"><Plus :size="23" /></button>
    <nav class="mobile-tabbar" :aria-label="t('app.openNavigation')">
      <RouterLink v-for="item in links.slice(0, 4)" :key="item.to" :to="item.to" class="mobile-tab" :class="{ active: route.path === item.to }">
        <component :is="item.icon" :size="20" />
        <span>{{ item.label }}</span>
      </RouterLink>
      <RouterLink to="/settings" class="mobile-tab" :class="{ active: route.path === '/settings' }">
        <Settings :size="20" />
        <span>{{ t('nav.settings') }}</span>
      </RouterLink>
    </nav>
  </div>
</template>


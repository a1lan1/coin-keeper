<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useFinanceStore } from '@/stores/finance'
import AppShell from '@/layouts/AppShell.vue'
import AddTransactionDialog from '@/components/AddTransactionDialog.vue'
import { useI18n } from '@/i18n'
import { applyTheme, getStoredTheme } from '@/lib/theme'

const finance = useFinanceStore()
const { t } = useI18n()
const showAdd = ref(false)
const ready = computed(() => finance.initialized || !!finance.error)

onMounted(() => {
  applyTheme(getStoredTheme())
  window.addEventListener('keydown', handleKeydown)
})
onUnmounted(() => window.removeEventListener('keydown', handleKeydown))
function handleKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n') {
    event.preventDefault()
    showAdd.value = true
  }
}
</script>

<template>
  <div v-if="!ready" class="boot-screen">
    <div class="boot-card">
      <div class="brand-mark large boot-mark"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg></div>
      <div class="brand-name boot-title">{{ t('app.name') }}</div>
      <div class="boot-copy">{{ finance.error ? finance.error : t('app.loadingWorkspace') }}</div>
      <div v-if="!finance.error" class="boot-subtle">{{ t('app.preparingWorkspace') }}</div>
    </div>
  </div>
  <template v-else>
    <AppShell @add-transaction="showAdd = true" />
    <AddTransactionDialog v-model="showAdd" />
  </template>
</template>

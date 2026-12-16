<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useFinanceStore } from '@/stores/finance'
import AppShell from '@/layouts/AppShell.vue'
import AddTransactionDialog from '@/components/AddTransactionDialog.vue'
import BrandMark from '@/components/BrandMark.vue'

const finance = useFinanceStore()
const transactionDialogOpen = ref(false)
const ready = computed(() => finance.initialized && !!finance.snapshot)
const openQuickAdd = () => { transactionDialogOpen.value = true }

onMounted(() => window.addEventListener('finance:quick-add', openQuickAdd))
onUnmounted(() => window.removeEventListener('finance:quick-add', openQuickAdd))
</script>

<template>
  <div v-if="!ready" class="boot-screen">
    <BrandMark class="brand-mark large" />
    <div class="boot-title">Coin Keeper</div>
    <div class="boot-copy">Preparing your private workspace…</div>
    <div v-if="finance.error" class="boot-error" role="alert">{{ finance.error }}</div>
    <button v-if="finance.error" class="button button-primary" :disabled="finance.loading" @click="finance.initialize()">
      {{ finance.loading ? 'Opening local data…' : 'Try again' }}
    </button>
  </div>
  <AppShell v-else @add-transaction="transactionDialogOpen = true" />
  <AddTransactionDialog v-if="ready" v-model="transactionDialogOpen" />
</template>

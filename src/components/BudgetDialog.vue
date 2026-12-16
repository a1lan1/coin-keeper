<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CURRENCY_EXPONENT } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import Modal from './Modal.vue'
import { useI18n } from '@/i18n'

const props = defineProps<{ modelValue: boolean; month: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const finance = useFinanceStore()
const { t, locale } = useI18n()
const error = ref('')
const expenseCategories = computed(() => finance.categories.filter((item) => item.kind === 'expense' && !item.isArchived))
const form = reactive<{ allocations: Record<string, string> }>({ allocations: {} })
watch(() => [props.modelValue, props.month] as const, ([open, month]) => {
  if (!open) return
  const existing = finance.budgets.find((budget) => budget.month === month)
  form.allocations = Object.fromEntries(expenseCategories.value.map((category) => {
    const allocation = existing?.allocations.find((item) => item.categoryId === category.id)
    if (!allocation) return [category.id, '']
    const exponent = CURRENCY_EXPONENT[finance.workspace?.baseCurrency ?? 'EUR']
    const whole = allocation.amountMinor / (10n ** BigInt(exponent))
    const fraction = (allocation.amountMinor % (10n ** BigInt(exponent))).toString().padStart(exponent, '0')
    return [category.id, exponent ? `${whole}.${fraction}` : whole.toString()]
  }))
  error.value = ''
}, { immediate: true })
async function save() {
  error.value = ''
  try {
    await finance.createBudget({ month: props.month, allocations: Object.entries(form.allocations).map(([categoryId, amount]) => ({ categoryId, amount })) })
    emit('update:modelValue', false)
  } catch (cause) { error.value = cause instanceof Error ? cause.message : t('errors.generic') }
}
</script>

<template>
  <Modal :open="modelValue" :title="t('budgetForm.title')" :description="t('budgetForm.copy')" @close="emit('update:modelValue', false)">
    <form class="stack-form" @submit.prevent="save">
      <div class="budget-period-label">{{ new Date(`${month}-01T12:00:00`).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-US', { month: 'long', year: 'numeric' }) }}</div>
      <div class="budget-edit-list">
        <label v-for="category in expenseCategories" :key="category.id" class="budget-edit-row"><span><i class="category-dot" :style="{ background: category.color }"></i>{{ category.name }}</span><div class="budget-edit-input"><small>{{ finance.workspace?.baseCurrency }}</small><input v-model="form.allocations[category.id]" type="number" min="0" :step="CURRENCY_EXPONENT[finance.workspace?.baseCurrency ?? 'EUR'] === 0 ? 1 : 0.01" placeholder="—" /></div></label>
      </div>
      <div v-if="error" class="form-error" role="alert">{{ error }}</div>
      <div class="modal-actions"><button type="button" class="button button-quiet" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button><button type="submit" class="button button-primary" :disabled="finance.saving">{{ t('budgetForm.save') }}</button></div>
    </form>
  </Modal>
</template>

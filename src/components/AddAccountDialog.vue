<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Landmark, Wallet, CreditCard, PiggyBank } from '@lucide/vue'
import { useFinanceStore } from '@/stores/finance'
import type { AccountType, CurrencyCode } from '@domain'
import Modal from './Modal.vue'
import { useI18n } from '@/i18n'

defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const finance = useFinanceStore()
const { t } = useI18n()
const error = ref('')
const colors = ['#6257e8', '#34a878', '#5d91e8', '#efa65a', '#d887ba', '#e47f83']
const form = reactive({ name: '', type: 'bank' as AccountType, currency: (finance.workspace?.baseCurrency ?? 'EUR') as CurrencyCode, openingBalance: '', color: colors[0] })
const types = computed<Array<{ value: AccountType; label: string; icon: typeof Landmark }>>(() => [
  { value: 'bank', label: t('accountForm.types.bank'), icon: Landmark },
  { value: 'cash', label: t('accountForm.types.cash'), icon: Wallet },
  { value: 'savings', label: t('accountForm.types.savings'), icon: PiggyBank },
  { value: 'credit-card', label: t('accountForm.types.credit-card'), icon: CreditCard },
  { value: 'loan', label: t('accountForm.types.loan'), icon: CreditCard },
  { value: 'other', label: t('accountForm.types.other'), icon: Wallet }
])
async function save() {
  error.value = ''
  try {
    await finance.createAccount({ ...form })
    form.name = ''; form.openingBalance = ''; emit('update:modelValue', false)
  } catch (cause) { error.value = cause instanceof Error ? cause.message : t('errors.createAccount') }
}
</script>

<template>
  <Modal :open="modelValue" :title="t('accountForm.addTitle')" :description="t('accountForm.addCopy')" @close="emit('update:modelValue', false)">
    <form class="stack-form" @submit.prevent="save">
      <label class="field"><span>{{ t('accountForm.name') }}</span><input v-model="form.name" :placeholder="t('accountForm.namePlaceholder')" maxlength="50" required autofocus /></label>
      <div class="field"><span>{{ t('accountForm.type') }}</span><div class="account-type-grid"><button v-for="item in types" :key="item.value" type="button" class="account-type-option" :class="{ selected: form.type === item.value }" @click="form.type = item.value"><component :is="item.icon" :size="18" /><span>{{ item.label }}</span></button></div></div>
      <div class="form-grid">
        <label class="field"><span>{{ t('accountForm.currency') }}</span><select v-model="form.currency"><option v-for="code in ['EUR','USD','RUB']" :key="code" :value="code">{{ code }}</option></select></label>
        <label class="field"><span>{{ t('accountForm.openingBalance') }} <em>{{ t('accountForm.openingBalanceHint') }}</em></span><input v-model="form.openingBalance" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" /></label>
      </div>
      <p v-if="form.type === 'credit-card' || form.type === 'loan'" class="muted-note">{{ t('accountForm.debtHint') }}</p>
      <div class="field"><span>{{ t('accountForm.color') }}</span><div class="color-options"><button v-for="color in colors" :key="color" type="button" class="color-choice" :class="{ selected: form.color === color }" :style="{ '--swatch': color }" :aria-label="`Choose ${color}`" @click="form.color = color"><span></span></button></div></div>
      <div v-if="error" class="form-error" role="alert">{{ error }}</div>
      <div class="modal-actions"><button type="button" class="button button-quiet" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button><button type="submit" class="button button-primary" :disabled="finance.saving">{{ t('accountForm.create') }}</button></div>
    </form>
  </Modal>
</template>

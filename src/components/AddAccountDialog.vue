<script setup lang="ts">
import { reactive, ref } from 'vue'
import { Landmark, Wallet, CreditCard, PiggyBank } from '@lucide/vue'
import { useFinanceStore } from '@/stores/finance'
import type { AccountType, CurrencyCode } from '@domain'
import Modal from './Modal.vue'

defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const finance = useFinanceStore()
const error = ref('')
const colors = ['#6257e8', '#34a878', '#5d91e8', '#efa65a', '#d887ba', '#e47f83']
const form = reactive({ name: '', type: 'bank' as AccountType, currency: (finance.workspace?.baseCurrency ?? 'EUR') as CurrencyCode, openingBalance: '', color: colors[0] })
const types: Array<{ value: AccountType; label: string; icon: typeof Landmark }> = [
  { value: 'bank', label: 'Bank account', icon: Landmark },
  { value: 'cash', label: 'Cash', icon: Wallet },
  { value: 'savings', label: 'Savings', icon: PiggyBank },
  { value: 'credit-card', label: 'Credit card', icon: CreditCard },
  { value: 'loan', label: 'Loan', icon: CreditCard },
  { value: 'other', label: 'Other', icon: Wallet }
]
async function save() {
  error.value = ''
  try {
    await finance.createAccount({ ...form })
    form.name = ''; form.openingBalance = ''; emit('update:modelValue', false)
  } catch (cause) { error.value = cause instanceof Error ? cause.message : 'Could not create account.' }
}
</script>

<template>
  <Modal :open="modelValue" title="Add account" description="Add a bank account, wallet or savings account." @close="emit('update:modelValue', false)">
    <form class="stack-form" @submit.prevent="save">
      <label class="field"><span>Account name</span><input v-model="form.name" placeholder="e.g. Everyday account" maxlength="50" required autofocus /></label>
      <div class="field"><span>Account type</span><div class="account-type-grid"><button v-for="item in types" :key="item.value" type="button" class="account-type-option" :class="{ selected: form.type === item.value }" @click="form.type = item.value"><component :is="item.icon" :size="18" /><span>{{ item.label }}</span></button></div></div>
      <div class="form-grid">
        <label class="field"><span>Currency</span><select v-model="form.currency"><option v-for="code in finance.currencyCodes" :key="code" :value="code">{{ code }}</option></select></label>
        <label class="field"><span>Opening balance <em>Optional</em></span><input v-model="form.openingBalance" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" /></label>
      </div>
      <p v-if="form.type === 'credit-card' || form.type === 'loan'" class="muted-note">Enter an outstanding debt as a negative opening balance (for example, -250.00). Payments to this account reduce the debt.</p>
      <div class="field"><span>Account color</span><div class="color-options"><button v-for="color in colors" :key="color" type="button" class="color-choice" :class="{ selected: form.color === color }" :style="{ '--swatch': color }" :aria-label="`Choose ${color}`" @click="form.color = color"><span></span></button></div></div>
      <div v-if="error" class="form-error" role="alert">{{ error }}</div>
      <div class="modal-actions"><button type="button" class="button button-quiet" @click="emit('update:modelValue', false)">Cancel</button><button type="submit" class="button button-primary" :disabled="finance.saving">Create account</button></div>
    </form>
  </Modal>
</template>

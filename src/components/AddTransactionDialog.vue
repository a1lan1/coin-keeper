<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { Plus, Trash2, ArrowLeftRight, Calendar, ChevronDown, Layers } from '@lucide/vue'
import { parseAmount, type CurrencyCode, type TransactionType } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import Modal from './Modal.vue'
import { useI18n } from '@/i18n'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const finance = useFinanceStore()
const { t } = useI18n()
const error = ref('')
const splitMode = ref(false)
const form = reactive({
  type: 'expense' as TransactionType, amount: '', accountId: '', destinationAccountId: '', categoryId: '',
  description: '', merchant: '', date: new Date().toISOString().slice(0, 10),
  splits: [{ categoryId: '', amount: '' }, { categoryId: '', amount: '' }]
})
const categories = computed(() => finance.categories.filter((item) => item.kind === (form.type === 'income' ? 'income' : 'expense') && !item.isArchived))
const selectedAccount = computed(() => finance.activeAccounts.find((item) => item.id === form.accountId))
const currency = computed<CurrencyCode>(() => selectedAccount.value?.currency ?? finance.workspace?.baseCurrency ?? 'EUR')
const amountStep = computed(() => 0.01)
const destinationAccounts = computed(() => finance.activeAccounts.filter((item) => item.id !== form.accountId && item.currency === currency.value))

watch(() => props.modelValue, (open) => { if (open) reset() })
watch(() => form.type, () => { form.categoryId = categories.value[0]?.id ?? ''; splitMode.value = false; form.splits = [{ categoryId: categories.value[0]?.id ?? '', amount: '' }, { categoryId: '', amount: '' }] })
watch(() => form.accountId, () => { if (form.destinationAccountId === form.accountId || !destinationAccounts.value.some((item) => item.id === form.destinationAccountId)) form.destinationAccountId = destinationAccounts.value[0]?.id ?? '' })
watch(() => categories.value, (items) => { if (!items.some((item) => item.id === form.categoryId)) form.categoryId = items[0]?.id ?? '' }, { immediate: true })

function reset() {
  error.value = ''
  form.type = 'expense'; form.amount = ''; form.accountId = finance.activeAccounts[0]?.id ?? ''
  form.destinationAccountId = finance.activeAccounts.find((item) => item.id !== form.accountId && item.currency === currency.value)?.id ?? ''
  form.categoryId = categories.value[0]?.id ?? ''; form.description = ''; form.merchant = ''; form.date = new Date().toISOString().slice(0, 10)
  splitMode.value = false
  form.splits = [{ categoryId: categories.value[0]?.id ?? '', amount: '' }, { categoryId: '', amount: '' }]
}
function addSplit() { form.splits.push({ categoryId: categories.value.find((cat) => !form.splits.some((item) => item.categoryId === cat.id))?.id ?? '', amount: '' }) }
function removeSplit(index: number) { if (form.splits.length > 2) form.splits.splice(index, 1) }
async function save() {
  error.value = ''
  try {
    const amountMinor = parseAmount(form.amount, currency.value)
    const splits = form.type === 'transfer' ? [] : splitMode.value
      ? form.splits.filter((item) => item.categoryId && item.amount.trim()).map((item) => ({ categoryId: item.categoryId, amountMinor: parseAmount(item.amount, currency.value) }))
      : [{ categoryId: form.categoryId, amountMinor }]
    await finance.createTransaction({
      type: form.type, amountMinor, currency: currency.value,
      occurredAt: new Date(`${form.date}T12:00:00`).toISOString(),
      description: form.description || undefined, merchant: form.merchant || undefined,
      accountId: form.accountId, destinationAccountId: form.destinationAccountId,
      splits
    })
    emit('update:modelValue', false)
  } catch (cause) { error.value = cause instanceof Error ? cause.message : t('errors.generic') }
}
</script>

<template>
  <Modal :open="modelValue"  :title="t('txForm.addTitle')" :description="t('txForm.addCopy')" width="wide" @close="emit('update:modelValue', false)">
    <form class="transaction-form" @submit.prevent="save">
      <div class="transaction-type-switch">
        <button type="button" :class="{ selected: form.type === 'expense' }" @click="form.type = 'expense'">{{ t('txForm.expense') }}</button>
        <button type="button" :class="{ selected: form.type === 'income' }" @click="form.type = 'income'">{{ t('txForm.income') }}</button>
        <button type="button" :class="{ selected: form.type === 'transfer' }" @click="form.type = 'transfer'"><ArrowLeftRight :size="15" /> {{ t('txForm.transfer') }}</button>
      </div>
      <div class="amount-entry">
        <label for="transaction-amount">{{ t('txForm.amount') }}</label>
        <div class="amount-input-wrap"><span>{{ currency }}</span><input id="transaction-amount" v-model="form.amount" type="number" min="0" :step="amountStep" inputmode="decimal" placeholder="0.00" required autofocus /></div>
        <small>{{ t('txForm.amountHint', { currency }) }}</small>
      </div>
      <div class="form-grid">
        <label class="field"><span>{{ form.type === 'transfer' ? t('txForm.fromAccount') : t('txForm.account') }}</span>
          <select v-model="form.accountId" required><option v-for="account in finance.activeAccounts" :key="account.id" :value="account.id">{{ account.name }} · {{ account.currency }}</option></select>
        </label>
        <label v-if="form.type === 'transfer'" class="field"><span>{{ t('txForm.toAccount') }}</span>
          <select v-model="form.destinationAccountId" required><option value="" disabled>{{ t('txForm.selectAccount') }}</option><option v-for="account in destinationAccounts" :key="account.id" :value="account.id">{{ account.name }}</option></select>
        </label>
        <label v-else class="field"><span>{{ t('txForm.category') }}</span>
          <select v-model="form.categoryId" required><option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option></select>
        </label>
        <label class="field"><span>{{ t('txForm.date') }}</span><div class="input-with-icon"><Calendar :size="16" /><input v-model="form.date" type="date" required /></div></label>
        <label class="field"><span>{{ t('txForm.description') }} <em>{{ t('common.optional') }}</em></span><input v-model="form.description" type="text" :placeholder="t('txForm.descriptionPlaceholder')" maxlength="120" /></label>
        <label class="field"><span>{{ t('txForm.merchant') }} <em>{{ t('common.optional') }}</em></span><input v-model="form.merchant" type="text" :placeholder="t('txForm.merchantPlaceholder')" maxlength="80" /></label>
      </div>
      <div v-if="form.type !== 'transfer'" class="split-area">
        <button type="button" class="split-toggle" @click="splitMode = !splitMode"><Layers :size="16" /><span>{{ splitMode ? t('txForm.oneCategory') : t('txForm.split') }}</span><ChevronDown :size="15" :class="{ rotated: splitMode }" /></button>
        <div v-if="splitMode" class="split-editor">
          <div v-for="(item, index) in form.splits" :key="index" class="split-row">
            <select v-model="item.categoryId" :aria-label="t('txForm.category')"><option value="">{{ t('txForm.chooseCategory') }}</option><option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option></select>
            <input v-model="item.amount" type="number" min="0" :step="amountStep" inputmode="decimal" placeholder="0.00" :aria-label="t('txForm.splitAmount')" />
            <button v-if="form.splits.length > 2" type="button" class="icon-button small-icon" :aria-label="t('txForm.removeSplit')" @click="removeSplit(index)"><Trash2 :size="15" /></button>
          </div>
          <div class="split-footer"><button type="button" class="text-button" @click="addSplit"><Plus :size="14" /> {{ t('txForm.addCategory') }}</button><span>{{ t('txForm.splitHint') }}</span></div>
        </div>
      </div>
      <div v-if="error" class="form-error" role="alert">{{ error }}</div>
      <div class="modal-actions"><button type="button" class="button button-quiet" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button><button type="submit" class="button button-primary" :disabled="finance.saving"><Plus :size="16" />{{ finance.saving ? t('txForm.saving') : t('txForm.save') }}</button></div>
    </form>
  </Modal>
</template>

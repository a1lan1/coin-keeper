<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus, Wallet, Landmark, CreditCard, PiggyBank, MoreHorizontal, Archive } from '@lucide/vue'
import { formatMoney } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'
import AddAccountDialog from '@/components/AddAccountDialog.vue'
import Modal from '@/components/Modal.vue'
import type { Account, CurrencyCode } from '@domain'

const finance = useFinanceStore()
const { t, intlLocale, locale } = useI18n()
const addOpen = ref(false)
const actionAccount = ref<Account | null>(null)
const accountIcons = { bank: Landmark, cash: Wallet, savings: PiggyBank, 'credit-card': CreditCard, loan: CreditCard, other: Wallet }
const groups = computed(() => {
  const result = new Map<string, Account[]>()
  finance.accounts.forEach((item) => { if (!result.has(item.currency)) result.set(item.currency, []); result.get(item.currency)!.push(item) })
  return [...result.entries()]
})
function balance(account: Account) { return finance.balanceForAccount(account) }
function amount(account: Account) {
  const value = balance(account)
  const formatted = formatMoney(value < 0n && (account.type === 'credit-card' || account.type === 'loan') ? -value : value, account.currency, intlLocale.value)
  if (account.type === 'credit-card' || account.type === 'loan') return value < 0n ? `${formatted} {{ locale.value==='ru' ? 'долг' : 'owed' }}` : `${formatted} {{ locale.value==='ru' ? 'кредит' : 'credit' }}`
  return formatted
}
function totalFor(accounts: Account[]) {
  return accounts.filter((item) => !item.isArchived && item.includeInNetWorth).reduce((sum, item) => sum + balance(item), 0n)
}
async function toggleArchive(account: Account) { await finance.updateAccount({ ...account, isArchived: !account.isArchived }); actionAccount.value = null }
async function toggleNetWorth(account: Account) { await finance.updateAccount({ ...account, includeInNetWorth: !account.includeInNetWorth }); actionAccount.value = null }
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">{{ t('accounts.title').toUpperCase() }}</div><h1>{{ t('accounts.title') }}</h1><p>{{ t('accounts.subtitle') }}</p></div><button class="button button-primary" @click="addOpen = true"><Plus :size="17" /> {{ t('accounts.addAccount') }}</button></div>
  <div class="account-summary-strip"><div><span>{{ t('accounts.activeAccounts') }}</span><strong>{{ finance.activeAccounts.length }}</strong></div><div><span>{{ t('common.currency') }}</span><strong>{{ new Set(finance.activeAccounts.map((item) => item.currency)).size }}</strong></div><div><span>{{ t('settings.currency') }}</span><strong>{{ finance.workspace?.baseCurrency }}</strong></div></div>
  <section v-for="group in groups" :key="group[0]" class="account-currency-section"><div class="section-title-row"><div><h2>{{ group[0] }} {{ t('accounts.title').toLowerCase() }}</h2><p>{{ group[1].filter((item) => !item.isArchived).length }} {{ locale==='ru' ? 'активных · ' : 'active · ' }}{{ group[1].filter((item) => item.isArchived).length }} {{ locale==='ru' ? 'в архиве' : 'archived' }}</p></div><div class="currency-total"><span>{{ t('accounts.totalBalance') }}</span><strong>{{ formatMoney(totalFor(group[1]), group[0] as CurrencyCode, intlLocale) }}</strong></div></div>
    <div class="account-grid"><article v-for="account in group[1]" :key="account.id" class="card account-card" :class="{ 'account-archived': account.isArchived }"><div class="account-card-top"><div class="account-icon" :style="{ '--account-color': account.color }"><component :is="accountIcons[account.type]" :size="20" /></div><button class="icon-button more-button" :aria-label="t('accounts.accountActions')" @click="actionAccount = account"><MoreHorizontal :size="19" /></button></div><div class="account-name-row"><strong>{{ account.name }}</strong><span v-if="account.isArchived" class="archived-tag">{{ t('common.archived') }}</span><span v-else-if="!account.includeInNetWorth" class="archived-tag">{{ t('accounts.excludedFromNetWorth') }}</span></div><span class="account-type-label">{{ ({bank:t('accountForm.types.bank'),cash:t('accountForm.types.cash'),savings:t('accountForm.types.savings'),'credit-card':t('accountForm.types.credit-card'),loan:t('accountForm.types.loan'),other:t('accountForm.types.other')} as any)[account.type] || account.type }}</span><div class="account-balance">{{ amount(account) }}</div><div class="account-card-footer"><span>{{ account.currency }} · {{ new Date(account.openingDate).toLocaleDateString(intlLocale, { month: 'short', year: 'numeric' }) }}</span><span class="account-status"><i></i>{{ account.isArchived ? t('common.archived') : (locale==='ru' ? 'Активен' : 'Active') }}</span></div></article>
      <button class="add-account-card" @click="addOpen = true"><span><Plus :size="21" /></span><strong>{{ t('accounts.addAnother') }}</strong><small>{{ t('accounts.addAnotherCopy') }}</small></button>
    </div>
  </section>
  <div v-if="!finance.accounts.length" class="empty-state"><div class="empty-icon"><Wallet :size="22" /></div><h3>{{ t('accounts.title') }}</h3><p>{{ t('accounts.subtitle') }}</p><button class="button button-primary" @click="addOpen = true"><Plus :size="16" /> {{ t('accounts.addAccount') }}</button></div>
  <AddAccountDialog v-model="addOpen" />
  <Modal :open="!!actionAccount" :title="t('accounts.accountActions')" :description="actionAccount?.name" @close="actionAccount = null"><div class="account-action-menu"><button class="account-action-item" @click="actionAccount && toggleNetWorth(actionAccount)"><Wallet :size="17" />{{ actionAccount?.includeInNetWorth ? t('accounts.excludeNetWorth') : t('accounts.includeNetWorth') }}</button><button class="account-action-item" @click="actionAccount && toggleArchive(actionAccount)"><Archive :size="17" />{{ actionAccount?.isArchived ? t('accounts.restoreAccount') : t('accounts.archiveAccount') }}</button><p>{{ t('accounts.accountActionsCopy') }}</p></div></Modal>
</template>

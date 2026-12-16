<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus, Wallet, Landmark, CreditCard, PiggyBank, MoreHorizontal, Archive } from '@lucide/vue'
import { formatMoney } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import AddAccountDialog from '@/components/AddAccountDialog.vue'
import Modal from '@/components/Modal.vue'
import type { Account, CurrencyCode } from '@domain'

const finance = useFinanceStore()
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
  const formatted = formatMoney(value < 0n && (account.type === 'credit-card' || account.type === 'loan') ? -value : value, account.currency, finance.workspace?.locale ?? 'en-IE')
  if (account.type === 'credit-card' || account.type === 'loan') return value < 0n ? `${formatted} owed` : `${formatted} credit`
  return formatted
}
function totalFor(accounts: Account[]) {
  return accounts.filter((item) => !item.isArchived && item.includeInNetWorth).reduce((sum, item) => sum + balance(item), 0n)
}
async function toggleArchive(account: Account) { await finance.updateAccount({ ...account, isArchived: !account.isArchived }); actionAccount.value = null }
async function toggleNetWorth(account: Account) { await finance.updateAccount({ ...account, includeInNetWorth: !account.includeInNetWorth }); actionAccount.value = null }
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">WHERE YOUR MONEY LIVES</div><h1>Accounts</h1><p>All your cash, cards and savings in one calm overview.</p></div><button class="button button-primary" @click="addOpen = true"><Plus :size="17" /> Add account</button></div>
  <div class="account-summary-strip"><div><span>Active accounts</span><strong>{{ finance.activeAccounts.length }}</strong></div><div><span>Account currencies</span><strong>{{ new Set(finance.activeAccounts.map((item) => item.currency)).size }}</strong></div><div><span>Workspace currency</span><strong>{{ finance.workspace?.baseCurrency }}</strong></div></div>
  <section v-for="group in groups" :key="group[0]" class="account-currency-section"><div class="section-title-row"><div><h2>{{ group[0] }} accounts</h2><p>{{ group[1].filter((item) => !item.isArchived).length }} active · {{ group[1].filter((item) => item.isArchived).length }} archived</p></div><div class="currency-total"><span>Included net position</span><strong>{{ formatMoney(totalFor(group[1]), group[0] as CurrencyCode, finance.workspace?.locale ?? 'en-IE') }}</strong></div></div>
    <div class="account-grid"><article v-for="account in group[1]" :key="account.id" class="card account-card" :class="{ 'account-archived': account.isArchived }"><div class="account-card-top"><div class="account-icon" :style="{ '--account-color': account.color }"><component :is="accountIcons[account.type]" :size="20" /></div><button class="icon-button more-button" aria-label="Account actions" @click="actionAccount = account"><MoreHorizontal :size="19" /></button></div><div class="account-name-row"><strong>{{ account.name }}</strong><span v-if="account.isArchived" class="archived-tag">Archived</span><span v-else-if="!account.includeInNetWorth" class="archived-tag">Excluded</span></div><span class="account-type-label">{{ account.type.replace('-', ' ') }}</span><div class="account-balance">{{ amount(account) }}</div><div class="account-card-footer"><span>{{ account.currency }} · Opened {{ new Date(account.openingDate).toLocaleDateString('en-IE', { month: 'short', year: 'numeric' }) }}</span><span class="account-status"><i></i>{{ account.isArchived ? 'Inactive' : 'Active' }}</span></div></article>
      <button class="add-account-card" @click="addOpen = true"><span><Plus :size="21" /></span><strong>Add another account</strong><small>Cash, bank, savings or card</small></button>
    </div>
  </section>
  <div v-if="!finance.accounts.length" class="empty-state"><div class="empty-icon"><Wallet :size="22" /></div><h3>Your accounts live here</h3><p>Add an account to start tracking balances.</p><button class="button button-primary" @click="addOpen = true"><Plus :size="16" /> Add account</button></div>
  <AddAccountDialog v-model="addOpen" />
  <Modal :open="!!actionAccount" title="Account options" :description="actionAccount?.name" @close="actionAccount = null"><div class="account-action-menu"><button class="account-action-item" @click="actionAccount && toggleNetWorth(actionAccount)"><Wallet :size="17" />{{ actionAccount?.includeInNetWorth ? 'Exclude from net position' : 'Include in net position' }}</button><button class="account-action-item" @click="actionAccount && toggleArchive(actionAccount)"><Archive :size="17" />{{ actionAccount?.isArchived ? 'Restore account' : 'Archive account' }}</button><p>Excluded accounts remain available but are omitted from the Dashboard net position. Archived accounts stay in history and cannot receive new transactions.</p></div></Modal>
</template>

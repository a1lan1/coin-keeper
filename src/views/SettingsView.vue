<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Download, Upload, ShieldCheck, Database, Moon, Sun, Monitor, Trash2, CheckCircle, FileJson, FileSpreadsheet, LockKeyhole, Info } from '@lucide/vue'
import CloudSyncPanel from '@/components/CloudSyncPanel.vue'
import BrandMark from '@/components/BrandMark.vue'
import { minorToDecimalString } from '@domain'
import { useFinanceStore } from '@/stores/finance'

const finance = useFinanceStore()
const fileInput = ref<HTMLInputElement | null>(null)
const importMessage = ref('')
const importError = ref('')
const theme = ref<'light' | 'dark' | 'system'>('light')
const storageName = computed(() => window.financeDesktop ? 'SQLite · On this Mac' : 'IndexedDB · This browser')
const THEME_KEY = 'coin-keeper-theme'
const LEGACY_THEME_KEY = 'pf-theme'
function applyTheme(value: 'light' | 'dark' | 'system') {
  theme.value = value
  const dark = value === 'dark' || (value === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem(THEME_KEY, value)
}
onMounted(() => {
  const saved = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY)
  if (saved === 'dark' || saved === 'system' || saved === 'light') applyTheme(saved)
})
function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob)
  const link = document.createElement('a'); link.href = url; link.download = name; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function exportJson() { download(`coin-keeper-backup-${new Date().toISOString().slice(0, 10)}.json`, finance.exportJson(), 'application/json') }
function exportCsv() {
  const rows = [['Date', 'Type', 'Description', 'Merchant', 'Currency', 'Amount', 'Account IDs', 'Category splits']]
  finance.transactions.forEach((item) => rows.push([item.occurredAt, item.type, item.description, item.merchant ?? '', item.currency, minorToDecimalString(item.amountMinor, item.currency), item.legs.map((leg) => leg.accountId).join(';'), item.splits.map((split) => `${finance.categoryById(split.categoryId)?.name ?? split.categoryId}:${minorToDecimalString(split.amountMinor, item.currency)}`).join(';')]))
  const encodeCell = (field: string) => {
    // eslint-disable-next-line no-control-regex
    const value = String(field).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value
    return `"${safe.replace(/"/g, '""')}"`
  }
  const csv = rows.map((row) => row.map(encodeCell).join(',')).join('\r\n')
  download('coin-keeper-transactions.csv', csv, 'text/csv;charset=utf-8')
}
function chooseImport() { importMessage.value = ''; importError.value = ''; fileInput.value?.click() }
async function importFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('Backup file is too large (maximum 25 MB).')
    const content = await file.text()
    if (!window.confirm('Importing this backup replaces the current local workspace. Export your current data first. Continue?')) return
    await finance.importJson(content)
    importMessage.value = 'Backup restored. Cloud sync was unlinked to protect the existing cloud workspace.'
  } catch (error) { importError.value = error instanceof Error ? error.message : 'Could not import this file.' }
  finally { if (fileInput.value) fileInput.value.value = '' }
}
async function clearData() {
  const confirmed = window.confirm('This will clear the local workspace and restore an empty starter workspace. Export a backup first. Continue?')
  if (confirmed) await finance.clearLocalData()
}
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">MAKE IT YOURS</div><h1>Settings</h1><p>Your preferences, privacy and data controls.</p></div></div>
  <div class="settings-layout">
    <div class="settings-main-column">
      <section class="card settings-card"><div class="settings-section-heading"><div class="settings-section-icon"><Sun :size="19" /></div><div><h2>Appearance</h2><p>Choose the look that feels right for you.</p></div></div><div class="theme-options"><button class="theme-option" :class="{ selected: theme === 'light' }" @click="applyTheme('light')"><span class="theme-preview light-preview"><i></i><i></i><i></i></span><strong><Sun :size="15" /> Light</strong></button><button class="theme-option" :class="{ selected: theme === 'dark' }" @click="applyTheme('dark')"><span class="theme-preview dark-preview"><i></i><i></i><i></i></span><strong><Moon :size="15" /> Dark</strong></button><button class="theme-option" :class="{ selected: theme === 'system' }" @click="applyTheme('system')"><span class="theme-preview system-preview"><i></i><i></i><i></i></span><strong><Monitor :size="15" /> System</strong></button></div></section>

      <section class="card settings-card"><div class="settings-section-heading"><div class="settings-section-icon"><Database :size="19" /></div><div><h2>Data & backup</h2><p>Your financial data belongs to you. Take it with you anytime.</p></div></div><div class="data-location"><div class="data-location-icon"><LockKeyhole :size="18" /></div><div><strong>{{ storageName }}</strong><span>Private local storage · {{ finance.transactions.length }} transactions · {{ finance.accounts.length }} accounts</span></div><span class="local-badge"><i></i>Local</span></div><div class="settings-actions-list"><button class="settings-action" @click="exportJson"><span class="settings-action-icon json-icon"><FileJson :size="18" /></span><span><strong>Export full backup</strong><small>Workspace, accounts, categories, transactions and budgets</small></span><Download :size="17" /></button><button class="settings-action" @click="exportCsv"><span class="settings-action-icon csv-icon"><FileSpreadsheet :size="18" /></span><span><strong>Export transactions as CSV</strong><small>Compatible with spreadsheet applications</small></span><Download :size="17" /></button><button class="settings-action" @click="chooseImport"><span class="settings-action-icon import-icon"><Upload :size="18" /></span><span><strong>Restore from backup</strong><small>Replace this workspace using a version 1 JSON backup</small></span><Upload :size="17" /></button><input ref="fileInput" class="visually-hidden" type="file" accept="application/json,.json" @change="importFile" /></div><p v-if="importMessage" class="success-message"><CheckCircle :size="15" /> {{ importMessage }}</p><p v-if="importError" class="form-error">{{ importError }}</p></section>

      <section class="card settings-card danger-zone"><div class="settings-section-heading"><div class="settings-section-icon danger-icon"><Trash2 :size="18" /></div><div><h2>Clear local workspace</h2><p>Remove locally stored finance data from this device.</p></div></div><div class="danger-action-row"><div><strong>Reset this workspace</strong><span>This cannot be undone. Export a backup before continuing.</span></div><button class="button button-danger-outline" @click="clearData">Clear local data</button></div></section>
    </div>

    <aside class="settings-side-column"><CloudSyncPanel />
      <section class="card settings-card"><div class="settings-section-heading"><div class="settings-section-icon"><ShieldCheck :size="19" /></div><div><h2>Privacy</h2><p>Designed to keep your data close.</p></div></div><div class="privacy-list"><div><CheckCircle :size="16" /><span>No bank connection or payment access</span></div><div><CheckCircle :size="16" /><span>No financial data sent to analytics</span></div><div><CheckCircle :size="16" /><span>Cloud sync is opt-in and requires your own Supabase project configuration</span></div><div><CheckCircle :size="16" /><span>Export your data in an open format</span></div></div></section>
      <section class="settings-about"><BrandMark class="brand-mark" /><div><strong>Coin Keeper</strong><span>Version 0.2.0 · Preview</span></div><Info :size="17" /></section>
    </aside>
  </div>
</template>

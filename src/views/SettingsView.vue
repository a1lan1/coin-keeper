<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Download, Upload, ShieldCheck, Database, Moon, Sun, Monitor, Trash2, CheckCircle, FileJson, FileSpreadsheet, LockKeyhole, Info, Languages, Coins, Sparkles } from '@lucide/vue'
import CloudSyncPanel from '@/components/CloudSyncPanel.vue'
import BrandMark from '@/components/BrandMark.vue'
import { minorToDecimalString, type CurrencyCode } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'
import { applyTheme, getStoredTheme, type ThemePreference } from '@/lib/theme'

const finance = useFinanceStore()
const { t, locale, setLocale, tm } = useI18n()
const fileInput = ref<HTMLInputElement | null>(null)
const importMessage = ref('')
const importError = ref('')
const theme = ref<ThemePreference>(getStoredTheme())
const selectedCurrency = ref<CurrencyCode>('EUR')
const storageName = computed(() => window.financeDesktop ? 'SQLite · On this Mac' : 'IndexedDB · This browser')

function setTheme(value: ThemePreference) {
  theme.value = value
  applyTheme(value)
}
onMounted(() => {
  theme.value = getStoredTheme()
  selectedCurrency.value = (finance.workspace?.baseCurrency as CurrencyCode) ?? 'EUR'
})

function download(content: string, name: string, type: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
  URL.revokeObjectURL(link.href)
}

async function exportJson() {
  importMessage.value = ''
  importError.value = ''
  download(finance.exportJson(), `coin-keeper-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json')
  importMessage.value = t('settings.exportSuccess')
}

async function exportCsv() {
  const snapshot = finance.snapshot
  if (!snapshot) return
  const header = ['date', 'type', 'description', 'merchant', 'amount', 'currency', 'account', 'category']
  const rows = snapshot.transactions.map((transaction) => {
    const account = snapshot.accounts.find((item) => item.id === transaction.legs[0]?.accountId)
    const category = snapshot.categories.find((item) => item.id === transaction.splits[0]?.categoryId)
    return [transaction.occurredAt.slice(0, 10), transaction.type, transaction.description, transaction.merchant ?? '', minorToDecimalString(transaction.amountMinor, transaction.currency), transaction.currency, account?.name ?? '', category?.name ?? '']
  })
  const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n')
  download(csv, `coin-keeper-transactions-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;')
}

async function importJson(event: Event) {
  importError.value = ''
  importMessage.value = ''
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    await finance.importJson(await file.text())
    importMessage.value = t('settings.importSuccess')
  } catch (cause) {
    importError.value = cause instanceof Error ? cause.message : t('settings.importFailed')
  } finally {
    (event.target as HTMLInputElement).value = ''
  }
}

async function clearLocalData() {
  if (!confirm(t('settings.clearDataCopy'))) return
  await finance.clearLocalData()
  importMessage.value = t('settings.cleared')
}

async function loadDemoData() {
  importError.value = ''
  importMessage.value = ''
  try {
    await finance.seedDemoData()
    importMessage.value = t('settings.demoLoaded')
  } catch (cause) {
    importError.value = cause instanceof Error ? cause.message : t('settings.demoLoadFailed')
  }
}

async function saveCurrency() {
  importError.value = ''
  importMessage.value = ''
  try {
    await finance.updateBaseCurrency(selectedCurrency.value)
    importMessage.value = t('settings.currencySaved')
  } catch (cause) {
    importError.value = cause instanceof Error ? cause.message : t('settings.invalidCurrency')
  }
}
</script>

<template>
  <section class="page-heading">
    <div>
      <div class="eyebrow"><span>{{ t('settings.title').toUpperCase() }}</span></div>
      <h1>{{ t('settings.title') }}</h1>
      <p>{{ t('settings.subtitle') }}</p>
    </div>
  </section>

  <div class="settings-layout">
    <div class="settings-main-column">
      <section class="card settings-card">
        <div class="settings-section-heading">
          <div class="settings-section-icon"><Sun :size="19" /></div>
          <div><h2>{{ t('settings.appearance') }}</h2><p>{{ t('settings.appearanceCopy') }}</p></div>
        </div>
        <div class="theme-options">
          <button class="theme-option" :class="{ selected: theme === 'light' }" @click="setTheme('light')">
            <div class="theme-preview light-preview"><i></i><i></i><i></i></div>
            <strong><Sun :size="14" /> {{ t('settings.light') }}</strong>
          </button>
          <button class="theme-option" :class="{ selected: theme === 'dark' }" @click="setTheme('dark')">
            <div class="theme-preview dark-preview"><i></i><i></i><i></i></div>
            <strong><Moon :size="14" /> {{ t('settings.dark') }}</strong>
          </button>
          <button class="theme-option" :class="{ selected: theme === 'system' }" @click="setTheme('system')">
            <div class="theme-preview system-preview"><i></i><i></i><i></i></div>
            <strong><Monitor :size="14" /> {{ t('settings.system') }}</strong>
          </button>
        </div>
      </section>

      <section class="card settings-card">
        <div class="settings-section-heading">
          <div class="settings-section-icon"><Languages :size="19" /></div>
          <div><h2>{{ t('settings.language') }}</h2><p>{{ t('settings.languageCopy') }}</p></div>
        </div>
        <div class="theme-options">
          <button class="theme-option" :class="{ selected: locale === 'en' }" @click="setLocale('en')">
            <div class="locale-preview">EN</div>
            <strong>English</strong>
          </button>
          <button class="theme-option" :class="{ selected: locale === 'ru' }" @click="setLocale('ru')">
            <div class="locale-preview">RU</div>
            <strong>Русский</strong>
          </button>
        </div>
      </section>

      <section class="card settings-card">
        <div class="settings-section-heading">
          <div class="settings-section-icon"><Coins :size="19" /></div>
          <div><h2>{{ t('settings.currency') }}</h2><p>{{ t('settings.currencyCopy') }}</p></div>
        </div>
        <div class="currency-settings-row">
          <select v-model="selectedCurrency" class="settings-select">
            <option value="EUR">EUR — Euro</option>
            <option value="USD">USD — US Dollar</option>
            <option value="RUB">RUB — Russian Ruble</option>
          </select>
          <button class="button button-primary" type="button" @click="saveCurrency">{{ t('common.save') }}</button>
        </div>
      </section>

      <section class="card settings-card">
        <div class="settings-section-heading">
          <div class="settings-section-icon"><Database :size="19" /></div>
          <div><h2>{{ t('settings.data') }}</h2><p>{{ t('settings.dataCopy') }}</p></div>
        </div>

        <div class="data-location">
          <div class="data-location-icon"><LockKeyhole :size="16" /></div>
          <div><strong>{{ t('settings.localDatabase') }}</strong><span>{{ storageName }}</span></div>
          <div class="local-badge"><i></i>{{ t('settings.localOnlyMode') }}</div>
        </div>

        <div class="settings-actions-list">
          <button class="settings-action" @click="exportJson">
            <span class="settings-action-icon json-icon"><FileJson :size="18" /></span>
            <span><strong>{{ t('settings.exportJson') }}</strong><small>{{ t('settings.exportJsonCopy') }}</small></span>
            <Download :size="17" />
          </button>
          <button class="settings-action" @click="exportCsv">
            <span class="settings-action-icon csv-icon"><FileSpreadsheet :size="18" /></span>
            <span><strong>{{ t('settings.exportCsv') }}</strong><small>{{ t('settings.exportCsvCopy') }}</small></span>
            <Download :size="17" />
          </button>
          <button class="settings-action" @click="fileInput?.click()">
            <span class="settings-action-icon import-icon"><Upload :size="18" /></span>
            <span><strong>{{ t('settings.importJson') }}</strong><small>{{ t('settings.importJsonCopy') }}</small></span>
            <Upload :size="17" />
          </button>
          <button class="settings-action" @click="loadDemoData">
            <span class="settings-action-icon json-icon"><Sparkles :size="18" /></span>
            <span><strong>{{ t('settings.demoData') }}</strong><small>{{ t('settings.demoDataCopy') }}</small></span>
            <Sparkles :size="17" />
          </button>
          <input ref="fileInput" type="file" accept="application/json,.json" class="visually-hidden" @change="importJson" />
        </div>
        <p v-if="importMessage" class="success-message"><CheckCircle :size="15" /> {{ importMessage }}</p>
        <p v-if="importError" class="form-error" role="alert">{{ importError }}</p>
      </section>

      <section class="card settings-card danger-zone">
        <div class="settings-section-heading">
          <div class="settings-section-icon danger-icon"><ShieldCheck :size="19" /></div>
          <div><h2>{{ t('settings.dangerZone') }}</h2><p>{{ t('settings.dangerZoneCopy') }}</p></div>
        </div>
        <div class="danger-action-row">
          <div><strong>{{ t('settings.clearData') }}</strong><span>{{ t('settings.clearDataCopy') }}</span></div>
          <button class="button button-danger-outline" @click="clearLocalData"><Trash2 :size="15" /> {{ t('settings.clearEverything') }}</button>
        </div>
      </section>
    </div>

    <div class="settings-side-column">
      <CloudSyncPanel />

      <section class="card settings-card">
        <div class="settings-section-heading">
          <div class="settings-section-icon"><ShieldCheck :size="19" /></div>
          <div><h2>{{ t('settings.privacy') }}</h2><p>{{ t('settings.privacyCopy') }}</p></div>
        </div>
        <div class="privacy-list">
          <div v-for="point in tm('settings.privacyPoints')" :key="point"><CheckCircle :size="16" /><span>{{ point }}</span></div>
        </div>
      </section>

      <section class="settings-about">
        <BrandMark class="brand-mark" />
        <div><strong>Coin Keeper</strong><span>{{ t('settings.aboutVersion') }}</span></div>
        <Info :size="15" />
      </section>
    </div>
  </div>
</template>

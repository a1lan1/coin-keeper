<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RefreshCw, ArrowRightLeft, Clock, TrendingUp, ShieldCheck, Calculator } from '@lucide/vue'
import type { CurrencyCode } from '@domain'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'
import {
  convertAmount,
  fetchExchangeRates,
  formatRate,
  getRate,
  isStale,
  loadCachedRates,
  loadCachedRatesLocal,
  loadFreeCurrencyApiKey,
  saveFreeCurrencyApiKey,
  supportedCurrencies,
  type ExchangeRateSnapshot,
} from '@/lib/exchange-rates'
import { getFinanceStorage } from '@/lib/storage'

const finance = useFinanceStore()
const { t, intlLocale, locale } = useI18n()
const storage = getFinanceStorage()

const rates = ref<ExchangeRateSnapshot | null>(loadCachedRatesLocal())
const loading = ref(false)
const error = ref('')
const amount = ref('100')
const from = ref<CurrencyCode>('EUR')
const to = ref<CurrencyCode>('USD')
const freeCurrencyApiKey = ref(loadFreeCurrencyApiKey())

const baseCurrency = computed<CurrencyCode>(() => finance.workspace?.baseCurrency ?? 'EUR')
const currencies = computed(() => supportedCurrencies())
const stale = computed(() => isStale(rates.value))

const lastUpdatedLabel = computed(() => {
  if (!rates.value) return locale.value === 'ru' ? 'Нет данных' : 'No data yet'
  const date = new Date(rates.value.fetchedAt)
  if (Number.isNaN(date.getTime())) return rates.value.fetchedAt
  return new Intl.DateTimeFormat(intlLocale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
})

const statusLabel = computed(() => {
  if (!rates.value) return locale.value === 'ru' ? 'Нет кэша' : 'No cache'
  return stale.value ? (locale.value === 'ru' ? 'Нужно обновить' : 'Needs refresh') : (locale.value === 'ru' ? 'Актуально' : 'Fresh')
})

const numericAmount = computed(() => {
  const normalized = amount.value.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
})

const converted = computed(() => {
  if (numericAmount.value === null) return null
  return convertAmount(numericAmount.value, from.value, to.value, rates.value)
})


const cards = computed(() => {
  const snapshot = rates.value
  const base = baseCurrency.value
  return currencies.value
    .filter((code) => code !== base)
    .map((code) => {
      const direct = snapshot ? getRate(snapshot, base, code) : null
      const inverse = snapshot ? getRate(snapshot, code, base) : null
      return { code, direct, inverse }
    })
})

const matrix = computed(() => {
  const snapshot = rates.value
  return currencies.value.map((fromCode) => ({
    from: fromCode,
    values: currencies.value.map((toCode) => ({
      to: toCode,
      rate: snapshot ? getRate(snapshot, fromCode, toCode) : null,
    })),
  }))
})

async function refresh(): Promise<void> {
  loading.value = true
  error.value = ''
  saveFreeCurrencyApiKey(freeCurrencyApiKey.value)
  try {
    rates.value = await fetchExchangeRates(baseCurrency.value, storage, { freeCurrencyApiKey: freeCurrencyApiKey.value })
  } catch (e) {
    const raw = e instanceof Error ? e.message : ''
    error.value = raw || (locale.value === 'ru' ? 'Не удалось загрузить курсы.' : 'Could not load rates.')
    if (!rates.value) {
      rates.value = await loadCachedRates(storage, baseCurrency.value)
    }
  } finally {
    loading.value = false
  }
}

function swapCurrencies(): void {
  const prev = from.value
  from.value = to.value
  to.value = prev
}

async function init(): Promise<void> {
  const cached = await loadCachedRates(storage, baseCurrency.value)
  if (cached) {
    rates.value = cached
    // Prefer showing the cached snapshot immediately; refresh when stale or base differs.
    if (cached.base !== baseCurrency.value || isStale(cached)) {
      void refresh()
    }
    return
  }
  void refresh()
}

watch(baseCurrency, (next, prev) => {
  if (next !== prev) {
    from.value = next
    if (to.value === next) to.value = next === 'EUR' ? 'USD' : 'EUR'
    void refresh()
  }
})

onMounted(() => {
  from.value = baseCurrency.value
  to.value = baseCurrency.value === 'USD' ? 'EUR' : 'USD'
  void init()
})
</script>

<template>
  <section class="page-heading">
    <div>
      <div class="eyebrow"><span>{{ (locale === 'ru' ? 'Валюты' : 'Currencies').toUpperCase() }}</span></div>
      <h1>{{ locale === 'ru' ? 'Курсы валют' : 'Exchange rates' }}</h1>
      <p>{{ locale === 'ru' ? 'Актуальные курсы для EUR, USD и RUB. Данные кэшируются локально и доступны офлайн.' : 'Live rates for EUR, USD, and RUB. Data is cached locally and stays available offline.' }}</p>
    </div>
    <button class="button button-primary" :disabled="loading" @click="refresh()">
      <RefreshCw :size="16" :class="{ spin: loading }" />
      <span>{{ loading ? (locale === 'ru' ? 'Обновление…' : 'Updating…') : (locale === 'ru' ? 'Обновить курсы' : 'Refresh rates') }}</span>
    </button>
  </section>

  <div class="rates-grid">
    <section class="card settings-card rates-status-card">
      <div class="settings-section-heading">
        <div class="settings-section-icon"><Clock :size="19" /></div>
        <div>
          <h2>{{ locale === 'ru' ? 'Статус данных' : 'Data status' }}</h2>
          <p>{{ locale === 'ru' ? 'Источники: freecurrencyapi.com (если указан ключ), затем open.er-api.com и frankfurter.app. Курсы сохраняются локально.' : 'Sources: freecurrencyapi.com (if key provided), then open.er-api.com and frankfurter.app. Rates are cached locally.' }}</p>
        </div>
      </div>

      <div class="rates-provider-row">
        <label class="field rates-api-key-field">
          <span>{{ locale === 'ru' ? 'Ключ FreeCurrencyAPI (необязательно)' : 'FreeCurrencyAPI key (optional)' }}</span>
          <input v-model.trim="freeCurrencyApiKey" type="password" autocomplete="off" :placeholder="locale === 'ru' ? 'Вставьте API key' : 'Paste API key'" />
        </label>
        <p class="muted-note rates-api-key-note">{{ locale === 'ru' ? 'Без ключа приложение использует бесплатные публичные источники. Ключ хранится только локально на этом устройстве.' : 'Without a key, the app uses free public providers. The key is stored only on this device.' }}</p>
      </div>

      <div class="rates-status-strip">
        <div class="rates-status-item">
          <span>{{ locale === 'ru' ? 'Последнее обновление' : 'Last updated' }}</span>
          <strong>{{ lastUpdatedLabel }}</strong>
        </div>
        <div class="rates-status-item">
          <span>{{ locale === 'ru' ? 'Статус' : 'Status' }}</span>
          <strong :class="stale ? 'negative-value' : 'positive-value'">{{ statusLabel }}</strong>
        </div>
        <div class="rates-status-item">
          <span>{{ locale === 'ru' ? 'Базовая валюта' : 'Base currency' }}</span>
          <strong>{{ baseCurrency }}</strong>
        </div>
        <div class="rates-status-item">
          <span>{{ locale === 'ru' ? 'Источник' : 'Source' }}</span>
          <strong>{{ rates?.source ?? '—' }}</strong>
        </div>
      </div>

      <div v-if="error" class="form-error rates-error" role="alert">
        <strong>{{ locale === 'ru' ? 'Не удалось обновить курсы' : 'Could not refresh rates' }}</strong>
        <span>{{ error }}</span>
      </div>
      <p v-else class="muted-note">
        <ShieldCheck :size="14" />
        <span>{{ locale === 'ru' ? 'При отсутствии сети приложение покажет последний сохранённый снимок курсов.' : 'When offline, the app shows the last cached rates snapshot.' }}</span>
      </p>
    </section>

    <section class="card settings-card">
      <div class="settings-section-heading">
        <div class="settings-section-icon"><Calculator :size="19" /></div>
        <div>
          <h2>{{ locale === 'ru' ? 'Конвертер' : 'Converter' }}</h2>
          <p>{{ locale === 'ru' ? 'Быстрый пересчёт по текущему сохранённому курсу.' : 'Quick conversion using the current cached rates.' }}</p>
        </div>
      </div>

      <div class="converter-grid">
        <label class="field">
          <span>{{ t('common.amount') }}</span>
          <input v-model="amount" type="text" inputmode="decimal" placeholder="100" />
        </label>
        <label class="field">
          <span>{{ locale === 'ru' ? 'Из' : 'From' }}</span>
          <select v-model="from">
            <option v-for="code in currencies" :key="`from-${code}`" :value="code">{{ code }}</option>
          </select>
        </label>
        <button class="button button-quiet converter-swap" type="button" :aria-label="locale === 'ru' ? 'Поменять валюты местами' : 'Swap currencies'" @click="swapCurrencies">
          <ArrowRightLeft :size="16" />
        </button>
        <label class="field">
          <span>{{ locale === 'ru' ? 'В' : 'To' }}</span>
          <select v-model="to">
            <option v-for="code in currencies" :key="`to-${code}`" :value="code">{{ code }}</option>
          </select>
        </label>
      </div>

      <div class="converter-result">
        <div class="converter-result-main">
          <span>{{ amount || '0' }} {{ from }} =</span>
          <strong>{{ converted === null ? '—' : `${formatRate(converted)} ${to}` }}</strong>
        </div>
        <div class="converter-result-meta">
          <span v-if="rates && numericAmount !== null">1 {{ from }} = {{ formatRate(getRate(rates, from, to) ?? 0) }} {{ to }}</span>
          <span v-if="rates && numericAmount !== null">1 {{ to }} = {{ formatRate(getRate(rates, to, from) ?? 0) }} {{ from }}</span>
        </div>
      </div>
    </section>

    <section class="card settings-card rates-cards-section">
      <div class="settings-section-heading">
        <div class="settings-section-icon"><TrendingUp :size="19" /></div>
        <div>
          <h2>{{ locale === 'ru' ? 'Курсы относительно базовой валюты' : 'Rates vs base currency' }}</h2>
          <p>{{ locale === 'ru' ? `Сколько получаете за 1 ${baseCurrency}, и обратный курс.` : `How much you get for 1 ${baseCurrency}, and the inverse rate.` }}</p>
        </div>
      </div>

      <div class="rate-cards">
        <article v-for="card in cards" :key="card.code" class="rate-card">
          <div class="rate-card-top">
            <span class="rate-pair">{{ baseCurrency }} / {{ card.code }}</span>
            <span class="rate-pill">{{ card.code }}</span>
          </div>
          <strong class="rate-value">{{ card.direct === null ? '—' : formatRate(card.direct) }}</strong>
          <p class="rate-caption">{{ locale === 'ru' ? `1 ${baseCurrency} = ${card.direct === null ? '—' : formatRate(card.direct)} ${card.code}` : `1 ${baseCurrency} = ${card.direct === null ? '—' : formatRate(card.direct)} ${card.code}` }}</p>
          <p class="rate-caption muted">{{ locale === 'ru' ? `Обратный: 1 ${card.code} = ${card.inverse === null ? '—' : formatRate(card.inverse)} ${baseCurrency}` : `Inverse: 1 ${card.code} = ${card.inverse === null ? '—' : formatRate(card.inverse)} ${baseCurrency}` }}</p>
        </article>
      </div>
    </section>

    <section class="card settings-card rates-matrix-card">
      <div class="settings-section-heading">
        <div class="settings-section-icon"><ArrowRightLeft :size="19" /></div>
        <div>
          <h2>{{ locale === 'ru' ? 'Матрица курсов' : 'Rate matrix' }}</h2>
          <p>{{ locale === 'ru' ? 'Кросс-курсы для всех поддерживаемых валют.' : 'Cross rates for all supported currencies.' }}</p>
        </div>
      </div>

      <div class="rates-table-wrap">
        <table class="rates-table">
          <thead>
            <tr>
              <th>{{ locale === 'ru' ? 'Из / В' : 'From / To' }}</th>
              <th v-for="code in currencies" :key="`head-${code}`">{{ code }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in matrix" :key="row.from">
              <th>{{ row.from }}</th>
              <td v-for="cell in row.values" :key="`${row.from}-${cell.to}`" :class="{ 'is-base': row.from === cell.to }">
                {{ cell.rate === null ? '—' : formatRate(cell.rate) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

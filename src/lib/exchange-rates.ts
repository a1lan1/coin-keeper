import type { CurrencyCode } from '@domain'
import type { FinanceStorage } from '@coin-keeper/storage-contracts'

export interface ExchangeRateSnapshot {
  base: CurrencyCode
  rates: Record<CurrencyCode, number>
  fetchedAt: string
  source: string
}

const STORAGE_KEY = 'coin-keeper-exchange-rates'
const SUPPORTED: CurrencyCode[] = ['EUR', 'USD', 'RUB']

function isCurrencyCode(value: unknown): value is CurrencyCode {
  return value === 'EUR' || value === 'USD' || value === 'RUB'
}

function isValidSnapshot(value: unknown): value is ExchangeRateSnapshot {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  if (!isCurrencyCode(v.base) || typeof v.fetchedAt !== 'string' || typeof v.source !== 'string') return false
  if (!v.rates || typeof v.rates !== 'object') return false
  const rates = v.rates as Record<string, unknown>
  return SUPPORTED.every((code) => typeof rates[code] === 'number' && Number.isFinite(rates[code]) && (rates[code] as number) > 0)
}

export function loadCachedRatesLocal(): ExchangeRateSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    return isValidSnapshot(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveCachedRatesLocal(snapshot: ExchangeRateSnapshot): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
}

export async function loadCachedRates(storage?: FinanceStorage | null, base: CurrencyCode = 'EUR'): Promise<ExchangeRateSnapshot | null> {
  if (storage?.getExchangeRateSnapshot) {
    try {
      const fromDb = await storage.getExchangeRateSnapshot(base)
      if (isValidSnapshot(fromDb)) {
        saveCachedRatesLocal(fromDb)
        return fromDb
      }
    } catch {
      // fall back to local cache
    }
  }
  return loadCachedRatesLocal()
}

export async function persistRates(storage: FinanceStorage | null | undefined, snapshot: ExchangeRateSnapshot): Promise<void> {
  saveCachedRatesLocal(snapshot)
  if (storage?.saveExchangeRateSnapshot) {
    try {
      await storage.saveExchangeRateSnapshot(snapshot)
    } catch {
      // local cache still available
    }
  }
}

export function getRate(snapshot: ExchangeRateSnapshot, from: CurrencyCode, to: CurrencyCode): number | null {
  if (from === to) return 1
  const fromRate = snapshot.rates[from] // 1 base = rates[currency]
  const toRate = snapshot.rates[to]
  if (!fromRate || !toRate) return null
  return toRate / fromRate
}

export function convertAmount(amount: number, from: CurrencyCode, to: CurrencyCode, snapshot: ExchangeRateSnapshot | null): number | null {
  if (from === to) return amount
  if (!snapshot) return null
  const rate = getRate(snapshot, from, to)
  if (rate === null) return null
  return amount * rate
}

export async function fetchExchangeRates(base: CurrencyCode = 'EUR', storage?: FinanceStorage | null): Promise<ExchangeRateSnapshot> {
  // Public API, no key, CORS-friendly. Returns rates as 1 base = X currency.
  const url = `https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`Rate request failed (${response.status})`)
  const data = (await response.json()) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string; provider?: string }
  if (data.result !== 'success' || !data.rates) throw new Error('Rate provider returned an invalid response.')

  const rates = { EUR: 0, USD: 0, RUB: 0 } as Record<CurrencyCode, number>
  for (const code of SUPPORTED) {
    const value = code === base ? 1 : data.rates[code]
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new Error(`Missing rate for ${code}.`)
    }
    rates[code] = value
  }

  const snapshot: ExchangeRateSnapshot = {
    base,
    rates,
    fetchedAt: new Date().toISOString(),
    source: 'open.er-api.com',
  }
  await persistRates(storage, snapshot)
  return snapshot
}

export function formatRate(value: number): string {
  if (value >= 100) return value.toFixed(2)
  if (value >= 10) return value.toFixed(3)
  if (value >= 1) return value.toFixed(4)
  return value.toFixed(6)
}

export function isStale(snapshot: ExchangeRateSnapshot | null, maxAgeMs = 12 * 60 * 60 * 1000): boolean {
  if (!snapshot) return true
  const ts = Date.parse(snapshot.fetchedAt)
  if (Number.isNaN(ts)) return true
  return Date.now() - ts > maxAgeMs
}

export function supportedCurrencies(): CurrencyCode[] {
  return [...SUPPORTED]
}

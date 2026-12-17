import type { CurrencyCode } from '@domain'
import type { FinanceStorage } from '@coin-keeper/storage-contracts'

export interface ExchangeRateSnapshot {
  base: CurrencyCode
  rates: Record<CurrencyCode, number>
  fetchedAt: string
  source: string
}

const STORAGE_KEY = 'coin-keeper-exchange-rates'
const FREECURRENCY_API_KEY_KEY = 'coin-keeper-freecurrencyapi-key'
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

function normalizeRates(base: CurrencyCode, raw: Record<string, unknown>, source: string): ExchangeRateSnapshot {
  const rates = { EUR: 0, USD: 0, RUB: 0 } as Record<CurrencyCode, number>
  for (const code of SUPPORTED) {
    const value = code === base ? 1 : raw[code]
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new Error(`Missing rate for ${code}.`)
    }
    rates[code] = value
  }
  return { base, rates, fetchedAt: new Date().toISOString(), source }
}

async function fetchFromOpenErApi(base: CurrencyCode): Promise<ExchangeRateSnapshot> {
  const url = `https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`open.er-api.com: HTTP ${response.status}`)
  const data = (await response.json()) as { result?: string; rates?: Record<string, unknown> }
  if (data.result !== 'success' || !data.rates) throw new Error('open.er-api.com: invalid response')
  return normalizeRates(base, data.rates, 'open.er-api.com')
}

async function fetchFromFrankfurter(base: CurrencyCode): Promise<ExchangeRateSnapshot> {
  const symbols = SUPPORTED.filter((code) => code !== base).join(',')
  const url = `https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}&to=${encodeURIComponent(symbols)}`
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`frankfurter.app: HTTP ${response.status}`)
  const data = (await response.json()) as { rates?: Record<string, unknown> }
  if (!data.rates) throw new Error('frankfurter.app: invalid response')
  return normalizeRates(base, data.rates, 'frankfurter.app')
}

async function fetchFromFreeCurrencyApi(base: CurrencyCode, apiKey: string): Promise<ExchangeRateSnapshot> {
  const symbols = SUPPORTED.filter((code) => code !== base).join(',')
  const url = `https://api.freecurrencyapi.com/v1/latest?apikey=${encodeURIComponent(apiKey)}&base_currency=${encodeURIComponent(base)}&currencies=${encodeURIComponent(symbols)}`
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!response.ok) {
    let message = `freecurrencyapi.com: HTTP ${response.status}`
    try {
      const body = await response.json() as { message?: string; errors?: Record<string, unknown> }
      if (typeof body?.message === 'string' && body.message) message = `freecurrencyapi.com: ${body.message}`
    } catch { /* ignore */ }
    throw new Error(message)
  }
  const data = (await response.json()) as { data?: Record<string, unknown> }
  if (!data.data) throw new Error('freecurrencyapi.com: invalid response')
  return normalizeRates(base, data.data, 'freecurrencyapi.com')
}

function formatFetchError(cause: unknown): string {
  const parts: string[] = []
  if (cause instanceof AggregateError) {
    for (const inner of cause.errors) parts.push(inner instanceof Error ? inner.message : String(inner))
  } else if (cause instanceof Error) {
    parts.push(cause.message)
  } else {
    parts.push(String(cause))
  }
  const detail = parts.filter(Boolean).join('; ')
  if (/Failed to fetch|NetworkError|Load failed|Network error/i.test(detail)) {
    return 'Network error: could not reach rate providers. Check internet connection, VPN/firewall, or regional blocking.'
  }
  return detail || 'Could not load exchange rates.'
}

export async function fetchExchangeRates(
  base: CurrencyCode = 'EUR',
  storage?: FinanceStorage | null,
  options?: { freeCurrencyApiKey?: string | null },
): Promise<ExchangeRateSnapshot> {
  const key = options?.freeCurrencyApiKey?.trim()
  const providers: Array<() => Promise<ExchangeRateSnapshot>> = []
  if (key) providers.push(() => fetchFromFreeCurrencyApi(base, key))
  providers.push(() => fetchFromOpenErApi(base), () => fetchFromFrankfurter(base))

  const errors: Error[] = []
  for (const provider of providers) {
    try {
      const snapshot = await provider()
      await persistRates(storage, snapshot)
      return snapshot
    } catch (error) {
      errors.push(error instanceof Error ? error : new Error(String(error)))
    }
  }
  throw new Error(formatFetchError(new AggregateError(errors)))
}

export function loadFreeCurrencyApiKey(): string {
  try {
    return localStorage.getItem(FREECURRENCY_API_KEY_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function saveFreeCurrencyApiKey(value: string): void {
  const normalized = value.trim()
  if (!normalized) localStorage.removeItem(FREECURRENCY_API_KEY_KEY)
  else localStorage.setItem(FREECURRENCY_API_KEY_KEY, normalized)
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

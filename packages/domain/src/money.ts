import type { CurrencyCode, Money } from './types'

export const CURRENCY_EXPONENT: Record<CurrencyCode, number> = {
  EUR: 2, USD: 2, GBP: 2, JPY: 0, CHF: 2, CAD: 2, AUD: 2
}

/** PostgreSQL BIGINT limits; all persisted minor-unit values must fit this range. */
export const MAX_POSTGRES_BIGINT = 9_223_372_036_854_775_807n
export const MIN_POSTGRES_BIGINT = -9_223_372_036_854_775_808n

export function assertMinorUnitRange(value: bigint, field = 'Money amount'): void {
  if (value < MIN_POSTGRES_BIGINT || value > MAX_POSTGRES_BIGINT) {
    throw new Error(`${field} exceeds the supported storage range.`)
  }
}

function getCurrencyExponent(currency: CurrencyCode): number {
  if (!Object.hasOwn(CURRENCY_EXPONENT, currency)) throw new Error('Unsupported currency.')
  return CURRENCY_EXPONENT[currency]
}

export function parseSignedAmount(value: string, currency: CurrencyCode): bigint {
  if (value.length > 64) throw new Error('Amount is too long.')
  const normalized = value.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) throw new Error('Enter a valid amount.')
  const negative = normalized.startsWith('-')
  const unsigned = negative ? normalized.slice(1) : normalized
  const [whole, fraction = ''] = unsigned.split('.')
  const exponent = getCurrencyExponent(currency)
  if (fraction.length > exponent) throw new Error(`${currency} supports ${exponent} decimal places.`)
  const minor = BigInt(whole) * (10n ** BigInt(exponent)) + BigInt((fraction + '0'.repeat(exponent)).slice(0, exponent) || '0')
  const signedMinor = negative ? -minor : minor
  assertMinorUnitRange(signedMinor)
  return signedMinor
}

export function parseAmount(value: string, currency: CurrencyCode): bigint {
  const minor = parseSignedAmount(value, currency)
  if (minor <= 0n) throw new Error('Amount must be greater than zero.')
  return minor
}

export function formatMoney(minor: bigint, currency: CurrencyCode, locale = 'en-IE'): string {
  const exponent = getCurrencyExponent(currency)
  const negative = minor < 0n
  const absolute = negative ? -minor : minor
  const divisor = 10n ** BigInt(exponent)
  const whole = absolute / divisor
  const fraction = exponent ? (absolute % divisor).toString().padStart(exponent, '0') : ''

  // Intl.NumberFormat accepts bigint, so keep the integer part exact even for
  // balances larger than Number.MAX_SAFE_INTEGER. Only the fractional digits
  // are inserted as a string; no floating-point amount is ever constructed.
  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0
  })
  const signSource = negative && whole === 0n ? -1n : (negative ? -whole : whole)
  const parts = currencyFormatter.formatToParts(signSource)
  if (negative && whole === 0n) {
    for (const part of parts) if (part.type === 'integer') part.value = '0'
  }

  if (exponent > 0) {
    const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.'
    let lastIntegerIndex = -1
    for (let index = 0; index < parts.length; index += 1) {
      if (parts[index].type === 'integer') lastIntegerIndex = index
    }
    parts.splice(lastIntegerIndex + 1, 0, { type: 'decimal', value: decimal }, { type: 'fraction', value: fraction })
  }

  return parts.map((part) => part.value).join('')
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a.currency, b.currency)
  return { minor: a.minor + b.minor, currency: a.currency }
}

export function assertSameCurrency(a: CurrencyCode, b: CurrencyCode): void {
  if (a !== b) throw new Error(`Currency mismatch: ${a} and ${b}.`)
}

export function minorToDecimalString(minor: bigint, currency: CurrencyCode): string {
  const exponent = getCurrencyExponent(currency)
  const negative = minor < 0n
  const absolute = negative ? -minor : minor
  if (exponent === 0) return `${negative ? '-' : ''}${absolute.toString()}`
  const divisor = 10n ** BigInt(exponent)
  const whole = absolute / divisor
  const fraction = (absolute % divisor).toString().padStart(exponent, '0')
  return `${negative ? '-' : ''}${whole.toString()}.${fraction}`
}

export function toMinorString(value: bigint): string { return value.toString() }

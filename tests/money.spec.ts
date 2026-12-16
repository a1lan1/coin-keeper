import { describe, expect, it } from 'vitest'
import { formatMoney, MAX_POSTGRES_BIGINT, MIN_POSTGRES_BIGINT, minorToDecimalString, parseAmount, parseSignedAmount } from '@domain'

describe('money helpers', () => {
  it('parses decimal input to exact minor units', () => {
    expect(parseAmount('19.99', 'EUR')).toBe(1999n)
    expect(parseAmount('100', 'RUB')).toBe(10000n)
  })

  it('rejects precision unsupported by a currency', () => {
    expect(() => parseAmount('1.001', 'EUR')).toThrow('supports 2 decimal places')
    expect(() => parseAmount('1.234', 'RUB')).toThrow('supports 2 decimal places')
  })

  it('supports signed opening balances without floating point arithmetic', () => {
    expect(parseSignedAmount('-120.45', 'EUR')).toBe(-12045n)
    expect(parseSignedAmount('0', 'EUR')).toBe(0n)
  })

  it('enforces the PostgreSQL BIGINT storage range at the money boundary', () => {
    expect(parseSignedAmount('92233720368547758.07', 'EUR')).toBe(MAX_POSTGRES_BIGINT)
    expect(parseSignedAmount('-92233720368547758.08', 'EUR')).toBe(MIN_POSTGRES_BIGINT)
    expect(() => parseSignedAmount('92233720368547758.08', 'EUR')).toThrow('storage range')
    expect(() => parseSignedAmount('-92233720368547758.09', 'EUR')).toThrow('storage range')
  })

  it('exports exact decimal strings without floating point conversion', () => {
    expect(minorToDecimalString(123456789012345678901n, 'EUR')).toBe('1234567890123456789.01')
    expect(minorToDecimalString(-500n, 'EUR')).toBe('-5.00')
    expect(minorToDecimalString(42n, 'RUB')).toBe('0.42')
  })

  it('formats positive and negative values without losing large integer precision', () => {
    expect(formatMoney(1250n, 'EUR', 'en-US')).toContain('12.50')
    expect(formatMoney(-1250n, 'EUR', 'en-US')).toContain('12.50')
    expect(formatMoney(123456789012345678901n, 'EUR', 'en-US')).toContain('1,234,567,890,123,456,789.01')
    expect(formatMoney(-50n, 'EUR', 'en-US')).toContain('-$0.50'.replace('$', '€'))
    expect(formatMoney(4200n, 'RUB', 'ru-RU')).toContain('42')
  })
})

import { describe, it, expect } from 'vitest'
import { getCurrencySymbol } from './currency'

describe('getCurrencySymbol', () => {
  it('returns the correct symbol for known currency codes', () => {
    expect(getCurrencySymbol('BDT')).toBe('৳')
    expect(getCurrencySymbol('USD')).toBe('$')
    expect(getCurrencySymbol('EUR')).toBe('€')
    expect(getCurrencySymbol('JPY')).toBe('¥')
  })

  it('defaults to BDT (৳) when no code is given', () => {
    expect(getCurrencySymbol()).toBe('৳')
    expect(getCurrencySymbol(undefined)).toBe('৳')
  })

  it('falls back to the raw code for an unrecognized currency', () => {
    expect(getCurrencySymbol('XYZ')).toBe('XYZ')
  })
})

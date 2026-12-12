import { describe, it, expect, beforeEach, vi } from 'vitest'

describe('exchangeRates', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('returns 1 with no network call when from and to are the same currency', async () => {
    vi.stubGlobal('fetch', vi.fn())
    const { fetchLatestRate } = await import('../src/lib/exchangeRates.js')
    const result = await fetchLatestRate('BDT', 'BDT')
    expect(result.rate).toBe(1)
    expect(fetch).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('fetches and returns the real rate for a known currency pair', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      expect(url).toBe('https://open.er-api.com/v6/latest/USD')
      return { ok: true, status: 200, json: async () => ({ result: 'success', rates: { USD: 1, BDT: 123.5, EUR: 0.92 } }) }
    }))
    const { fetchLatestRate } = await import('../src/lib/exchangeRates.js')
    const result = await fetchLatestRate('USD', 'BDT')
    expect(result.rate).toBe(123.5)
    expect(result.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    vi.unstubAllGlobals()
  })

  it('caches by base currency - a second call for a different target does not refetch', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ result: 'success', rates: { GBP: 1, USD: 1.27, BDT: 156.4 } }) }))
    vi.stubGlobal('fetch', fetchMock)
    const { fetchLatestRate } = await import('../src/lib/exchangeRates.js')
    await fetchLatestRate('GBP', 'USD')
    await fetchLatestRate('GBP', 'BDT')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })

  it('throws a clear 422 for an unknown target currency, never a fabricated rate', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ result: 'success', rates: { AAA: 1, USD: 1.1 } }) })))
    const { fetchLatestRate, ExchangeRateProviderError } = await import('../src/lib/exchangeRates.js')
    await expect(fetchLatestRate('AAA', 'ZZZ')).rejects.toThrow(ExchangeRateProviderError)
    vi.unstubAllGlobals()
  })

  it('throws a clear 422 for a base currency the provider 404s on', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    const { fetchLatestRate, ExchangeRateProviderError } = await import('../src/lib/exchangeRates.js')
    await expect(fetchLatestRate('XXX', 'USD')).rejects.toThrow(ExchangeRateProviderError)
    vi.unstubAllGlobals()
  })

  it('wraps a network failure as a 502 provider error, not an unhandled rejection', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED') }))
    const { fetchLatestRate, ExchangeRateProviderError } = await import('../src/lib/exchangeRates.js')
    await expect(fetchLatestRate('CAD', 'USD')).rejects.toBeInstanceOf(ExchangeRateProviderError)
    vi.unstubAllGlobals()
  })

  it('rejects an unexpected response shape instead of reading undefined fields', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ unexpected: true }) })))
    const { fetchLatestRate, ExchangeRateProviderError } = await import('../src/lib/exchangeRates.js')
    await expect(fetchLatestRate('AUD', 'USD')).rejects.toBeInstanceOf(ExchangeRateProviderError)
    vi.unstubAllGlobals()
  })
})

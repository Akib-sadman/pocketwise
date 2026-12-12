const RATES_BASE_URL = 'https://open.er-api.com/v6/latest'

export class ExchangeRateProviderError extends Error {
  constructor(message, status = 502, cause) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'ExchangeRateProviderError'
    this.status = status
  }
}

const CACHE_TTL_MS = 60 * 60 * 1000
const cache = new Map() 

async function fetchRatesForBase(from) {
  const cached = cache.get(from)
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.rates

  let response
  try {
    response = await fetch(`${RATES_BASE_URL}/${from}`, { signal: AbortSignal.timeout(10000) })
  } catch (err) {
    // An hour-old rate beats no rate: totals and forecasts must not fail because the provider is down.
    if (cached) return cached.rates
    throw new ExchangeRateProviderError('Exchange rates are temporarily unavailable', 502, err)
  }

  if (response.status === 404) {
    throw new ExchangeRateProviderError(`Unknown currency code: ${from}`, 422)
  }
  if (!response.ok) {
    throw new ExchangeRateProviderError('Exchange rates are temporarily unavailable', 502, new Error(`rate provider returned HTTP ${response.status}`))
  }

  const json = await response.json()
  if (json.result !== 'success' || !json.rates) {
    throw new ExchangeRateProviderError('Exchange rates are temporarily unavailable', 502, new Error('rate provider returned an unexpected response shape'))
  }

  cache.set(from, { rates: json.rates, fetchedAt: Date.now() })
  return json.rates
}

export async function fetchLatestRate(from, to) {
  if (from === to) return { rate: 1, asOf: new Date().toISOString().slice(0, 10) }
  const rates = await fetchRatesForBase(from)
  const rate = rates[to]
  if (typeof rate !== 'number') throw new ExchangeRateProviderError(`Unknown currency code: ${to}`, 422)
  return { rate, asOf: new Date().toISOString().slice(0, 10) }
}

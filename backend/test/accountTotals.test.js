import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { startTestEnv, stopTestEnv } from './setup.js'

vi.mock('../src/lib/exchangeRates.js', () => ({
  fetchLatestRate: vi.fn(async (from, to) => {
    if (from === to) return { rate: 1 }
    if (from === 'USD' && to === 'BDT') return { rate: 120 }
    if (from === 'BDT' && to === 'USD') return { rate: 1 / 120 }
    throw new Error('no rate')
  }),
}))

let sumBalanceCents
beforeAll(async () => {
  await startTestEnv()
  ;({ sumBalanceCents } = await import('../src/services/accountTotalsService.js'))
})
afterAll(async () => {
  await stopTestEnv()
})

const acct = (currency, balance, isActive = true) => ({ currency, balance, isActive })

describe('sumBalanceCents', () => {
  it('converts other currencies instead of adding them at face value', async () => {
    // 10 USD + 1000 BDT used to read as 1010
    expect(await sumBalanceCents([acct('USD', 10), acct('BDT', 1000)], 'BDT')).toBe(220000)
  })

  it('expresses the same accounts in whichever base currency is asked for', async () => {
    expect(await sumBalanceCents([acct('USD', 10), acct('BDT', 1200)], 'USD')).toBe(2000)
  })

  it('ignores inactive accounts', async () => {
    expect(await sumBalanceCents([acct('BDT', 500), acct('BDT', 9999, false)], 'BDT')).toBe(50000)
  })

  it('leaves out a currency with no available rate rather than adding it unconverted', async () => {
    expect(await sumBalanceCents([acct('BDT', 100), acct('JPY', 5000)], 'BDT')).toBe(10000)
  })

  it('keeps cents exact for single-currency totals', async () => {
    expect(await sumBalanceCents([acct('BDT', 0.1), acct('BDT', 0.2)], 'BDT')).toBe(30)
  })
})

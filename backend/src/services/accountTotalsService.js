import { fetchLatestRate } from '../lib/exchangeRates.js'
import { findProfileById } from '../repositories/profiles.js'
import { logger } from '../lib/logger.js'

const DEFAULT_CURRENCY = 'BDT'

export async function userBaseCurrency(userId) {
  const profile = await findProfileById(userId)
  return profile?.currency || DEFAULT_CURRENCY
}

// Adds up active account balances in one currency. Accounts held in another currency are converted at the latest
// rate; if no rate can be had, that account is left out and logged, because adding it at face value would mix units
// (10 USD + 1000 BDT is not 1010 of anything).
export async function sumBalanceCents(accounts, baseCurrency) {
  const rates = new Map([[baseCurrency, 1]])
  let total = 0
  for (const account of accounts) {
    if (!account.isActive) continue
    const currency = account.currency || baseCurrency
    if (!rates.has(currency)) {
      try {
        rates.set(currency, (await fetchLatestRate(currency, baseCurrency)).rate)
      } catch (err) {
        logger.warn('account_total_rate_unavailable', { from: currency, to: baseCurrency, message: err.message })
        rates.set(currency, null)
      }
    }
    const rate = rates.get(currency)
    if (rate !== null) total += Math.round(Math.round(account.balance * 100) * rate)
  }
  return total
}

export async function sumUserBalance(userId, accounts) {
  return (await sumBalanceCents(accounts, await userBaseCurrency(userId))) / 100
}

import { describe, it, expect } from 'vitest'
import {
  computeBalanceAsOf,
  signedEffectCents,
  computeDifferenceCents,
  reconciliationStatus,
  suggestMatchingTransactions,
} from '../src/lib/reconciliationCalculator.js'

const ACCOUNT_A = 'account-a'
const ACCOUNT_B = 'account-b'

describe('signedEffectCents', () => {
  it('subtracts an expense from its own account', () => {
    expect(signedEffectCents({ accountId: ACCOUNT_A, type: 'expense', amountCents: 500 }, ACCOUNT_A)).toBe(-500)
  })

  it('adds income and refunds to their own account', () => {
    expect(signedEffectCents({ accountId: ACCOUNT_A, type: 'income', amountCents: 500 }, ACCOUNT_A)).toBe(500)
    expect(signedEffectCents({ accountId: ACCOUNT_A, type: 'refund', amountCents: 200 }, ACCOUNT_A)).toBe(200)
  })

  it('subtracts a transfer from the source and adds it to the destination', () => {
    const t = { accountId: ACCOUNT_A, transferAccountId: ACCOUNT_B, type: 'transfer', amountCents: 300 }
    expect(signedEffectCents(t, ACCOUNT_A)).toBe(-300)
    expect(signedEffectCents(t, ACCOUNT_B)).toBe(300)
  })

  it('is zero for a transaction that does not touch this account', () => {
    expect(signedEffectCents({ accountId: ACCOUNT_B, type: 'expense', amountCents: 500 }, ACCOUNT_A)).toBe(0)
  })

  it('never credits a stale transfer_account_id on a non-transfer row', () => {
    const t = { accountId: ACCOUNT_A, transferAccountId: ACCOUNT_B, type: 'expense', amountCents: 300 }
    expect(signedEffectCents(t, ACCOUNT_B)).toBe(0)
  })
})

describe('computeBalanceAsOf', () => {
  it('starts from the starting balance and applies every transaction before the cutoff', () => {
    const transactions = [
      { accountId: ACCOUNT_A, type: 'expense', amountCents: 1000, occurredAt: new Date('2026-09-01') },
      { accountId: ACCOUNT_A, type: 'income', amountCents: 5000, occurredAt: new Date('2026-09-05') },
    ]
    const cents = computeBalanceAsOf(10_000, transactions, ACCOUNT_A, new Date('2026-09-10'))
    expect(cents).toBe(10_000 - 1000 + 5000)
  })

  it('excludes transactions on or after the cutoff date', () => {
    const transactions = [{ accountId: ACCOUNT_A, type: 'expense', amountCents: 1000, occurredAt: new Date('2026-09-10') }]
    const cents = computeBalanceAsOf(10_000, transactions, ACCOUNT_A, new Date('2026-09-10'))
    expect(cents).toBe(10_000)
  })

  it('ignores transactions belonging to a different account', () => {
    const transactions = [{ accountId: ACCOUNT_B, type: 'expense', amountCents: 9999, occurredAt: new Date('2026-09-01') }]
    expect(computeBalanceAsOf(10_000, transactions, ACCOUNT_A, new Date('2026-09-10'))).toBe(10_000)
  })
})

describe('computeDifferenceCents / reconciliationStatus', () => {
  it('is zero and balanced when the statement matches the computed balance exactly', () => {
    expect(computeDifferenceCents(5000, 5000)).toBe(0)
    expect(reconciliationStatus(0)).toBe('balanced')
  })

  it('is positive when the statement shows more than the app has recorded', () => {
    const diff = computeDifferenceCents(5500, 5000)
    expect(diff).toBe(500)
    expect(reconciliationStatus(diff)).toBe('discrepancy')
  })

  it('is negative when the app has recorded more spending than the statement shows', () => {
    const diff = computeDifferenceCents(4500, 5000)
    expect(diff).toBe(-500)
    expect(reconciliationStatus(diff)).toBe('discrepancy')
  })
})

describe('suggestMatchingTransactions', () => {
  it('returns nothing when already balanced', () => {
    expect(suggestMatchingTransactions(0, [{ accountId: ACCOUNT_A, type: 'expense', amountCents: 500 }], ACCOUNT_A)).toEqual([])
  })

  it('finds an unreconciled transaction whose magnitude exactly closes the gap', () => {
    const candidate = { id: 't1', accountId: ACCOUNT_A, type: 'expense', amountCents: 500 }
    const unrelated = { id: 't2', accountId: ACCOUNT_A, type: 'expense', amountCents: 200 }
    const result = suggestMatchingTransactions(-500, [candidate, unrelated], ACCOUNT_A)
    expect(result).toEqual([candidate])
  })

  it('matches regardless of which side of the gap the transaction sits on', () => {
    const candidate = { id: 't1', accountId: ACCOUNT_A, type: 'income', amountCents: 500 }
    const result = suggestMatchingTransactions(500, [candidate], ACCOUNT_A)
    expect(result).toEqual([candidate])
  })

  it('returns an empty list when no transaction matches the gap', () => {
    const result = suggestMatchingTransactions(500, [{ id: 't1', accountId: ACCOUNT_A, type: 'expense', amountCents: 999 }], ACCOUNT_A)
    expect(result).toEqual([])
  })
})

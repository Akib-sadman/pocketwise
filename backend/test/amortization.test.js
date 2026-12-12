import { describe, it, expect } from 'vitest'
import {
  monthlyRateFromAnnualBps,
  computeFixedMonthlyPaymentCents,
  applyPayments,
  projectPayoff,
  addMonthsToDate,
  buildAmortizationSchedule,
} from '../src/lib/amortization.js'

describe('monthlyRateFromAnnualBps', () => {
  it('converts 1200 bps (12% APR) to exactly 1% monthly', () => {
    expect(monthlyRateFromAnnualBps(1200)).toBeCloseTo(0.01, 10)
  })

  it('0 bps is 0', () => {
    expect(monthlyRateFromAnnualBps(0)).toBe(0)
  })
})

describe('computeFixedMonthlyPaymentCents', () => {
  it('a 0% loan is simply principal / term, no rounding drift', () => {
    expect(computeFixedMonthlyPaymentCents(120_000, 0, 12)).toBe(10_000)
  })

  it('matches the standard textbook example: $10,000 at 6% APR over 12 months (~$860.66/month)', () => {
    const cents = computeFixedMonthlyPaymentCents(1_000_000, 600, 12)
    expect(cents).toBeGreaterThanOrEqual(86_060)
    expect(cents).toBeLessThanOrEqual(86_070)
  })

  it('a higher rate produces a higher monthly payment for the same principal/term', () => {
    const low = computeFixedMonthlyPaymentCents(1_000_000, 300, 24)
    const high = computeFixedMonthlyPaymentCents(1_000_000, 1500, 24)
    expect(high).toBeGreaterThan(low)
  })
})

describe('applyPayments', () => {
  it('splits interest/principal correctly across two payments at a clean 1%/month rate', () => {
    const result = applyPayments(100_000, 1200, [
      { amountCents: 10_000, paidAt: '2026-01-01' },
      { amountCents: 10_000, paidAt: '2026-02-01' },
    ])
    expect(result).toEqual({
      remainingPrincipalCents: 81_910,
      totalInterestPaidCents: 1_910,
      totalPrincipalPaidCents: 18_090,
      paymentsApplied: 2,
    })
  })

  it('a payment smaller than the accruing interest increases the balance (negative amortization), never rejected', () => {
    const result = applyPayments(100_000, 1200, [{ amountCents: 500, paidAt: '2026-01-01' }])
    expect(result.remainingPrincipalCents).toBe(100_500)
    expect(result.totalPrincipalPaidCents).toBe(-500)
    expect(result.totalInterestPaidCents).toBe(1_000)
  })

  it('a payment larger than the remaining balance clamps to exactly zero, never negative', () => {
    const result = applyPayments(500, 1200, [{ amountCents: 10_000, paidAt: '2026-01-01' }])
    expect(result.remainingPrincipalCents).toBe(0)
  })

  it('no payments at all leaves the full principal outstanding', () => {
    const result = applyPayments(50_000, 500, [])
    expect(result).toEqual({ remainingPrincipalCents: 50_000, totalInterestPaidCents: 0, totalPrincipalPaidCents: 0, paymentsApplied: 0 })
  })
})

describe('projectPayoff', () => {
  it('an already-zero balance needs no further months', () => {
    expect(projectPayoff(0, 1200, 5_000)).toEqual({ monthsRemaining: 0, payoffPossible: true })
  })

  it('a payment exactly equal to the accruing interest never amortizes (flagged, not looped forever)', () => {
    const result = projectPayoff(100_000, 1200, 1_000)
    expect(result).toEqual({ monthsRemaining: null, payoffPossible: false })
  })

  it('a zero payment against a zero-rate loan never pays off (no interest to flag it, but balance never moves)', () => {
    const result = projectPayoff(10_000, 0, 0)
    expect(result.payoffPossible).toBe(false)
    expect(result.monthsRemaining).toBeNull()
  })

  it('a 0% loan paid down at a fixed amount takes exactly principal/payment months', () => {
    const result = projectPayoff(12_000, 0, 1_000)
    expect(result).toEqual({ monthsRemaining: 12, payoffPossible: true })
  })

  it('a payment safely above the accruing interest eventually pays off within a reasonable number of months', () => {
    const result = projectPayoff(100_000, 1200, 9_000)
    expect(result.payoffPossible).toBe(true)
    expect(result.monthsRemaining).toBeGreaterThan(0)
    expect(result.monthsRemaining).toBeLessThan(24)
  })
})

describe('addMonthsToDate', () => {
  it('clamps to the real last day of a shorter target month', () => {
    expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28')
  })

  it('rolls over the year correctly', () => {
    expect(addMonthsToDate('2026-01-15', 12)).toBe('2027-01-15')
  })

  it('a plain same-length-month addition is exact', () => {
    expect(addMonthsToDate('2026-03-10', 1)).toBe('2026-04-10')
  })
})

describe('buildAmortizationSchedule', () => {
  it('a 0% loan splits principal evenly with zero interest every period', () => {
    const schedule = buildAmortizationSchedule(30_000, 0, 3, '2026-01-01')
    expect(schedule).toHaveLength(3)
    expect(schedule.map((p) => p.paymentCents)).toEqual([10_000, 10_000, 10_000])
    expect(schedule.map((p) => p.interestCents)).toEqual([0, 0, 0])
    expect(schedule.map((p) => p.remainingBalanceCents)).toEqual([20_000, 10_000, 0])
    expect(schedule.map((p) => p.dueDate)).toEqual(['2026-02-01', '2026-03-01', '2026-04-01'])
  })

  it('the final period always reaches exactly zero balance regardless of rounding drift in earlier periods', () => {
    const schedule = buildAmortizationSchedule(1_000_000, 733, 17, '2026-01-01')
    expect(schedule).toHaveLength(17)
    expect(schedule.at(-1).remainingBalanceCents).toBe(0)
  })

  it('an interest-bearing loan pays more interest in earlier periods than later ones', () => {
    const schedule = buildAmortizationSchedule(1_000_000, 600, 12, '2026-01-01')
    expect(schedule[0].interestCents).toBeGreaterThan(schedule.at(-1).interestCents)
  })
})

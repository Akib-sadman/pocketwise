import { describe, it, expect } from 'vitest'
import { shiftBillingDate, billingDateAfterPayment, billingDateAfterUndo } from '../src/lib/billingCycle.js'

describe('shiftBillingDate', () => {
  it('moves a month and clamps to the end of a shorter month', () => {
    expect(shiftBillingDate('2026-01-31', 'monthly', 1)).toBe('2026-02-28')
    expect(shiftBillingDate('2028-01-31', 'monthly', 1)).toBe('2028-02-29')
    expect(shiftBillingDate('2026-12-15', 'monthly', 1)).toBe('2027-01-15')
    expect(shiftBillingDate('2026-01-15', 'monthly', -1)).toBe('2025-12-15')
  })

  it('moves a year, including a leap day', () => {
    expect(shiftBillingDate('2026-11-15', 'yearly', 1)).toBe('2027-11-15')
    expect(shiftBillingDate('2028-02-29', 'yearly', 1)).toBe('2029-02-28')
  })
})

describe('billingDateAfterPayment', () => {
  it('moves the renewal date past the paid cycle', () => {
    expect(billingDateAfterPayment('2026-11-15', 'monthly', '2026-11-03')).toBe('2026-12-15')
    expect(billingDateAfterPayment('2026-11-15', 'yearly', '2026-11-03')).toBe('2027-11-15')
  })

  it('catches up when the stored date is several cycles behind', () => {
    expect(billingDateAfterPayment('2026-09-10', 'monthly', '2026-11-03')).toBe('2026-12-10')
  })

  it('leaves the date alone when an older cycle is backfilled', () => {
    expect(billingDateAfterPayment('2026-11-15', 'monthly', '2026-09-01')).toBeNull()
  })
})

describe('billingDateAfterUndo', () => {
  it('puts the date back when the latest paid cycle is undone', () => {
    expect(billingDateAfterUndo('2026-12-15', 'monthly', '2026-11-03')).toBe('2026-11-15')
    expect(billingDateAfterUndo('2027-11-15', 'yearly', '2026-01-01')).toBe('2026-11-15')
  })

  it('restores the recorded date when the payment did not move it', () => {
    expect(billingDateAfterUndo('2026-11-05', 'monthly', '2026-10-28', '2026-11-05')).toBeNull()
  })

  it('restores the recorded date when the payment moved it', () => {
    expect(billingDateAfterUndo('2026-11-05', 'monthly', '2026-10-28', '2026-10-05')).toBe('2026-10-05')
  })

  it('catches up past several cycles and still returns to where it was', () => {
    expect(billingDateAfterUndo('2026-12-10', 'monthly', '2026-11-03', '2026-09-10')).toBe('2026-09-10')
  })

  it('leaves a date the user edited after paying', () => {
    expect(billingDateAfterUndo('2026-11-20', 'monthly', '2026-10-28', '2026-10-05')).toBeNull()
  })

  it('leaves the date alone when an earlier cycle is undone', () => {
    expect(billingDateAfterUndo('2026-12-15', 'monthly', '2026-09-01')).toBeNull()
  })
})

import { describe, it, expect } from 'vitest'
import {
  detectOverspending,
  detectBudgetRisk,
  detectCashFlowShortage,
  detectUnusualTransaction,
  detectDuplicateTransaction,
  detectSubscriptionIncrease,
  detectSavingsSlowdown,
  detectGoalDelay,
  detectDebtPressure,
} from '../src/lib/proactiveDetection.js'

describe('detectOverspending', () => {
  it('flags a category over its effective limit', () => {
    const findings = detectOverspending([
      { category: 'food', spent: 1200, effectiveLimit: 1000, pct: 120, isOverBudget: true },
      { category: 'transport', spent: 100, effectiveLimit: 500, pct: 20, isOverBudget: false },
    ])
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ type: 'overspending', severity: 'critical', subjectId: 'food' })
  })

  it('returns nothing when no category is over budget', () => {
    expect(detectOverspending([{ category: 'food', spent: 100, effectiveLimit: 1000, pct: 10, isOverBudget: false }])).toEqual([])
  })
})

describe('detectBudgetRisk', () => {
  const now = new Date('2026-09-15T00:00:00Z') 

  it('flags a category projected to exceed its limit by month end', () => {
    const findings = detectBudgetRisk([{ category: 'food', spent: 600, effectiveLimit: 1000, isOverBudget: false }], now)
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence.projectedMonthEnd).toBe(1200)
  })

  it('does not flag a category on a safe pace', () => {
    expect(detectBudgetRisk([{ category: 'food', spent: 400, effectiveLimit: 1000, isOverBudget: false }], now)).toEqual([])
  })

  it('never fires before day 5, even on a wild early-month pace', () => {
    const early = new Date('2026-09-02T00:00:00Z')
    expect(detectBudgetRisk([{ category: 'food', spent: 500, effectiveLimit: 1000, isOverBudget: false }], early)).toEqual([])
  })

  it('skips a category already flagged as overspending', () => {
    expect(detectBudgetRisk([{ category: 'food', spent: 1200, effectiveLimit: 1000, isOverBudget: true }], now)).toEqual([])
  })
})

describe('detectCashFlowShortage', () => {
  const now = new Date('2026-09-01T00:00:00Z')

  it('flags when obligations due within 7 days exceed the available balance', () => {
    const findings = detectCashFlowShortage({
      availableBalance: 100,
      obligations: [{ id: 'b1', name: 'Rent', amount: 500, dueDate: '2026-09-05' }],
      now,
    })
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence.totalDue).toBe(500)
  })

  it('ignores obligations outside the lookahead window', () => {
    expect(
      detectCashFlowShortage({
        availableBalance: 10,
        obligations: [{ id: 'b1', name: 'Rent', amount: 500, dueDate: '2026-10-01' }],
        now,
      })
    ).toEqual([])
  })

  it('does not flag when the balance covers everything due soon', () => {
    expect(
      detectCashFlowShortage({
        availableBalance: 1000,
        obligations: [{ id: 'b1', name: 'Rent', amount: 500, dueDate: '2026-09-05' }],
        now,
      })
    ).toEqual([])
  })
})

describe('detectUnusualTransaction', () => {
  it('flags a transaction well above its own category average', () => {
    const txns = [
      { id: '1', category: 'food', amount: 20, vendor: 'Cafe', date: '2026-09-01' },
      { id: '2', category: 'food', amount: 22, vendor: 'Cafe', date: '2026-09-02' },
      { id: '3', category: 'food', amount: 18, vendor: 'Cafe', date: '2026-09-03' },
      { id: '4', category: 'food', amount: 21, vendor: 'Cafe', date: '2026-09-04' },
      { id: '5', category: 'food', amount: 300, vendor: 'Fancy Place', date: '2026-09-05' },
    ]
    const findings = detectUnusualTransaction(txns)
    expect(findings).toHaveLength(1)
    expect(findings[0].subjectId).toBe('5')
  })

  it('requires more than the minimum sample size before comparing', () => {
    const txns = [
      { id: '1', category: 'food', amount: 20, vendor: 'Cafe', date: '2026-09-01' },
      { id: '2', category: 'food', amount: 300, vendor: 'Cafe', date: '2026-09-02' },
    ]
    expect(detectUnusualTransaction(txns)).toEqual([])
  })
})

describe('detectDuplicateTransaction', () => {
  it('flags two same-amount, same-vendor transactions within 48 hours', () => {
    const findings = detectDuplicateTransaction([
      { id: '1', vendor: 'Store A', amount: 50, date: '2026-09-01T10:00:00Z' },
      { id: '2', vendor: 'Store A', amount: 50, date: '2026-09-02T09:00:00Z' },
    ])
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence.firstTransactionId).toBe('1')
    expect(findings[0].evidence.secondTransactionId).toBe('2')
  })

  it('does not flag transactions more than 48 hours apart', () => {
    expect(
      detectDuplicateTransaction([
        { id: '1', vendor: 'Store A', amount: 50, date: '2026-09-01T10:00:00Z' },
        { id: '2', vendor: 'Store A', amount: 50, date: '2026-09-05T09:00:00Z' },
      ])
    ).toEqual([])
  })

  it('does not flag different vendors or amounts', () => {
    expect(
      detectDuplicateTransaction([
        { id: '1', vendor: 'Store A', amount: 50, date: '2026-09-01T10:00:00Z' },
        { id: '2', vendor: 'Store B', amount: 50, date: '2026-09-01T11:00:00Z' },
        { id: '3', vendor: 'Store A', amount: 75, date: '2026-09-01T12:00:00Z' },
      ])
    ).toEqual([])
  })
})

describe('detectSubscriptionIncrease', () => {
  it('flags a subscription charged more than 10% above its previous payment', () => {
    const findings = detectSubscriptionIncrease([
      { id: 's1', name: 'Streaming', payments: [{ amount: 15, period: '2026-09-01' }, { amount: 10, period: '2026-08-01' }] },
    ])
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence.increasePct).toBe(50)
  })

  it('ignores a small increase under the threshold', () => {
    expect(
      detectSubscriptionIncrease([{ id: 's1', name: 'Streaming', payments: [{ amount: 10.5, period: '2026-09-01' }, { amount: 10, period: '2026-08-01' }] }])
    ).toEqual([])
  })

  it('skips a subscription with fewer than two recorded payments', () => {
    expect(detectSubscriptionIncrease([{ id: 's1', name: 'Streaming', payments: [{ amount: 15, period: '2026-09-01' }] }])).toEqual([])
  })
})

describe('detectSavingsSlowdown', () => {
  it('flags an overdue scheduled contribution', () => {
    const findings = detectSavingsSlowdown([
      {
        id: 'g1',
        name: 'Vacation',
        isActive: true,
        isAchieved: false,
        schedule: { isOverdue: true, amount: 100, day: 1, nextContributionDate: '2026-09-01' },
        contributions: [],
      },
    ])
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence.goalId).toBe('g1')
  })

  it('flags a large drop in monthly contribution pace late in the month, with no schedule', () => {
    const now = new Date('2026-06-25T00:00:00Z')
    const findings = detectSavingsSlowdown(
      [
        {
          id: 'g2',
          name: 'Car',
          isActive: true,
          isAchieved: false,
          schedule: null,
          contributions: [
            { amount: 200, contributedAt: '2026-05-15T00:00:00Z' },
            { amount: 50, contributedAt: '2026-06-10T00:00:00Z' },
          ],
        },
      ],
      now
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].severity).toBe('info')
  })

  it('does not flag the same drop before day 20 of the month', () => {
    const now = new Date('2026-06-10T00:00:00Z')
    expect(
      detectSavingsSlowdown(
        [
          {
            id: 'g2',
            name: 'Car',
            isActive: true,
            isAchieved: false,
            schedule: null,
            contributions: [
              { amount: 200, contributedAt: '2026-05-15T00:00:00Z' },
              { amount: 50, contributedAt: '2026-06-05T00:00:00Z' },
            ],
          },
        ],
        now
      )
    ).toEqual([])
  })

  it('ignores an achieved or inactive goal', () => {
    expect(detectSavingsSlowdown([{ id: 'g3', name: 'Done', isActive: true, isAchieved: true, schedule: { isOverdue: true }, contributions: [] }])).toEqual([])
  })
})

describe('detectGoalDelay', () => {
  const now = new Date('2026-06-01T00:00:00Z')

  it('flags a goal whose recent pace will miss its target date', () => {
    const findings = detectGoalDelay(
      [
        {
          id: 'g1',
          name: 'House',
          isActive: true,
          isAchieved: false,
          targetDate: '2026-09-01',
          remaining: 3000,
          contributions: [
            { amount: 150, contributedAt: '2026-04-01T00:00:00Z' },
            { amount: 150, contributedAt: '2026-05-01T00:00:00Z' },
          ],
        },
      ],
      now
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].subjectId).toBe('g1')
  })

  it('does not flag a goal on a pace that will meet its target date', () => {
    expect(
      detectGoalDelay(
        [
          {
            id: 'g2',
            name: 'House',
            isActive: true,
            isAchieved: false,
            targetDate: '2026-09-01',
            remaining: 3000,
            contributions: [
              { amount: 1000, contributedAt: '2026-04-01T00:00:00Z' },
              { amount: 1000, contributedAt: '2026-05-01T00:00:00Z' },
              { amount: 1000, contributedAt: '2026-05-20T00:00:00Z' },
            ],
          },
        ],
        now
      )
    ).toEqual([])
  })

  it('skips a goal with no target date', () => {
    expect(detectGoalDelay([{ id: 'g3', name: 'Open-ended', isActive: true, isAchieved: false, targetDate: undefined, remaining: 1000, contributions: [] }], now)).toEqual([])
  })
})

describe('detectDebtPressure', () => {
  const now = new Date('2026-09-15T00:00:00Z')

  it('flags a debt whose payment cannot cover accruing interest', () => {
    const findings = detectDebtPressure(
      [{ id: 'd1', name: 'Card', isActive: true, isPaidOff: false, payoff: { payoffPossible: false }, monthlyPayment: 10, remainingPrincipal: 5000, nextScheduledDueDate: '2026-10-01' }],
      now
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].title).toMatch(/never pay off/)
  })

  it('flags a missed payment whose due date has already passed', () => {
    const findings = detectDebtPressure(
      [{ id: 'd2', name: 'Loan', isActive: true, isPaidOff: false, payoff: { payoffPossible: true }, monthlyPayment: 200, nextScheduledDueDate: '2026-09-01' }],
      now
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].title).toMatch(/Missed payment/)
  })

  it('does not flag a debt on track with a future due date', () => {
    expect(
      detectDebtPressure(
        [{ id: 'd3', name: 'Loan', isActive: true, isPaidOff: false, payoff: { payoffPossible: true }, monthlyPayment: 200, nextScheduledDueDate: '2026-10-01' }],
        now
      )
    ).toEqual([])
  })

  it('ignores a paid-off debt', () => {
    expect(detectDebtPressure([{ id: 'd4', name: 'Loan', isActive: true, isPaidOff: true, payoff: undefined, nextScheduledDueDate: '2026-09-01' }], now)).toEqual([])
  })
})

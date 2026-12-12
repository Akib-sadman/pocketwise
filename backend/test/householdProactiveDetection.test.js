import { describe, it, expect } from 'vitest'
import {
  detectHouseholdBudgetRisk,
  detectSharedCashFlowRisk,
  detectUnusualHouseholdSpending,
  detectContributionGap,
  detectHouseholdGoalDelay,
  detectUpcomingBillCollision,
} from '../src/lib/householdProactiveDetection.js'

describe('detectHouseholdBudgetRisk', () => {
  const now = new Date('2026-09-15T00:00:00Z')

  it('flags a category that already exceeded its shared budget as critical', () => {
    const findings = detectHouseholdBudgetRisk([{ category: 'food', budget: 100, spent: 150, percentComplete: 100 }], now)
    expect(findings).toHaveLength(1)
    expect(findings[0].severity).toBe('critical')
  })

  it('flags a category projected to exceed its budget by month end as a warning', () => {
    const findings = detectHouseholdBudgetRisk([{ category: 'food', budget: 1000, spent: 600, percentComplete: 60 }], now)
    expect(findings).toHaveLength(1)
    expect(findings[0].severity).toBe('warning')
    expect(findings[0].evidence.projectedMonthEnd).toBe(1200)
  })

  it('ignores a category with no budget set', () => {
    expect(detectHouseholdBudgetRisk([{ category: 'food', budget: 0, spent: 500, percentComplete: 0 }], now)).toEqual([])
  })

  it('never projects before day 5', () => {
    const early = new Date('2026-09-02T00:00:00Z')
    expect(detectHouseholdBudgetRisk([{ category: 'food', budget: 1000, spent: 500, percentComplete: 50 }], early)).toEqual([])
  })
})

describe('detectSharedCashFlowRisk', () => {
  const now = new Date('2026-09-01T00:00:00Z')

  it('flags when obligations due soon exceed the combined balance', () => {
    const findings = detectSharedCashFlowRisk({
      combinedBalance: 100,
      obligations: [{ id: 'bill:1', name: 'Rent', amount: 500, dueDate: '2026-09-05' }],
      now,
    })
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence.totalDue).toBe(500)
  })

  it('does not flag when the combined balance covers everything due soon', () => {
    expect(
      detectSharedCashFlowRisk({
        combinedBalance: 1000,
        obligations: [{ id: 'bill:1', name: 'Rent', amount: 500, dueDate: '2026-09-05' }],
        now,
      })
    ).toEqual([])
  })
})

describe('detectUnusualHouseholdSpending', () => {
  it('flags unusually high grocery spending against its recent average', () => {
    const findings = detectUnusualHouseholdSpending([{ category: 'groceries', amount: 300 }], { groceries: 100 })
    expect(findings).toHaveLength(1)
    expect(findings[0].subjectId).toBe('groceries')
  })

  it('ignores a category outside the grocery/utility set even if spending spiked', () => {
    expect(detectUnusualHouseholdSpending([{ category: 'entertainment', amount: 300 }], { entertainment: 100 })).toEqual([])
  })

  it('does not flag a category with no baseline average yet', () => {
    expect(detectUnusualHouseholdSpending([{ category: 'bills', amount: 300 }], {})).toEqual([])
  })
})

describe('detectContributionGap', () => {
  it('flags a member with a target but zero recorded contribution', () => {
    const findings = detectContributionGap([
      { userId: 'u1', name: 'Father', target: 40000, actual: 0 },
      { userId: 'u2', name: 'Mother', target: 25000, actual: 25000 },
    ])
    expect(findings).toHaveLength(1)
    expect(findings[0].subjectId).toBe('u1')
  })

  it('ignores a member with no declared target', () => {
    expect(detectContributionGap([{ userId: 'u3', name: 'Sam', target: 0, actual: 0 }])).toEqual([])
  })
})

describe('detectHouseholdGoalDelay', () => {
  it('flags a goal where time elapsed outpaces percent saved', () => {
    const findings = detectHouseholdGoalDelay([
      {
        id: 'g1',
        name: 'Family Vacation',
        isActive: true,
        isAchieved: false,
        createdAt: '2026-01-01T00:00:00Z',
        targetDate: '2026-12-31',
        percentComplete: 10,
      },
    ], new Date('2026-09-15T00:00:00Z'))
    expect(findings).toHaveLength(1)
    expect(findings[0].subjectId).toBe('g1')
  })

  it('does not flag a goal that is on or ahead of pace', () => {
    expect(
      detectHouseholdGoalDelay([
        {
          id: 'g2',
          name: 'Family Vacation',
          isActive: true,
          isAchieved: false,
          createdAt: '2026-01-01T00:00:00Z',
          targetDate: '2026-12-31',
          percentComplete: 80,
        },
      ], new Date('2026-09-15T00:00:00Z'))
    ).toEqual([])
  })

  it('skips a goal with no target date', () => {
    expect(
      detectHouseholdGoalDelay([{ id: 'g3', name: 'Open-ended', isActive: true, isAchieved: false, createdAt: '2026-01-01T00:00:00Z', targetDate: undefined, percentComplete: 0 }])
    ).toEqual([])
  })
})

describe('detectUpcomingBillCollision', () => {
  it('flags two or more obligations due on the same day', () => {
    const findings = detectUpcomingBillCollision([
      { id: 'bill:1', name: 'Electricity', amount: 100, dueDate: '2026-09-10' },
      { id: 'subscription:1', name: 'Internet', amount: 50, dueDate: '2026-09-10' },
      { id: 'bill:2', name: 'Water', amount: 30, dueDate: '2026-09-20' },
    ])
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence.count).toBe(2)
    expect(findings[0].evidence.total).toBe(150)
  })

  it('does not flag a single obligation on its own due date', () => {
    expect(detectUpcomingBillCollision([{ id: 'bill:1', name: 'Electricity', amount: 100, dueDate: '2026-09-10' }])).toEqual([])
  })
})

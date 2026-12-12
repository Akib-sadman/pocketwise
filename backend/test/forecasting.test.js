import { describe, it, expect } from 'vitest'
import { averageOf, forecastNextMonthSpending, forecastCashFlow, forecastGoalCompletion, applyWhatIfScenario } from '../src/lib/forecasting.js'

describe('averageOf', () => {
  it('averages a list of numbers', () => {
    expect(averageOf([100, 200, 300])).toBe(200)
  })

  it('returns 0 for an empty list, not NaN', () => {
    expect(averageOf([])).toBe(0)
  })
})

describe('forecastNextMonthSpending', () => {
  it('projects next month as the trailing average', () => {
    expect(forecastNextMonthSpending([100, 150, 200])).toBe(150)
  })
})

describe('forecastCashFlow', () => {
  it('projects an increasing balance when income exceeds expenses', () => {
    const months = forecastCashFlow({ currentBalance: 1000, avgMonthlyIncome: 500, avgMonthlyExpense: 300, monthsAhead: 3 })
    expect(months).toEqual([
      { monthsAhead: 1, projectedBalance: 1200 },
      { monthsAhead: 2, projectedBalance: 1400 },
      { monthsAhead: 3, projectedBalance: 1600 },
    ])
  })

  it('projects a decreasing (even negative) balance when expenses exceed income', () => {
    const months = forecastCashFlow({ currentBalance: 100, avgMonthlyIncome: 200, avgMonthlyExpense: 500, monthsAhead: 2 })
    expect(months).toEqual([
      { monthsAhead: 1, projectedBalance: -200 },
      { monthsAhead: 2, projectedBalance: -500 },
    ])
  })
})

describe('forecastGoalCompletion', () => {
  it('clamps to the end of a shorter month instead of overflowing into the next one', () => {
    const result = forecastGoalCompletion({ remaining: 1000, avgMonthlyContribution: 1000, now: new Date('2026-01-31T10:00:00Z') })
    expect(result.projectedDate).toBe('2026-02-28')
    const leap = forecastGoalCompletion({ remaining: 1000, avgMonthlyContribution: 1000, now: new Date('2028-01-31T10:00:00Z') })
    expect(leap.projectedDate).toBe('2028-02-29')
  })

  it('projects a completion date based on the average monthly contribution', () => {
    const result = forecastGoalCompletion({ remaining: 3000, avgMonthlyContribution: 1000, now: new Date('2026-01-15T00:00:00Z') })
    expect(result.monthsToComplete).toBe(3)
    expect(result.projectedDate).toBe('2026-04-15')
  })

  it('reports already-complete for a non-positive remaining amount', () => {
    const result = forecastGoalCompletion({ remaining: 0, avgMonthlyContribution: 500, now: new Date('2026-01-15T00:00:00Z') })
    expect(result).toEqual({ monthsToComplete: 0, projectedDate: '2026-01-15' })
  })

  it('reports an honest null, not a fabricated date, when the pace is zero', () => {
    expect(forecastGoalCompletion({ remaining: 1000, avgMonthlyContribution: 0 })).toEqual({ monthsToComplete: null, projectedDate: null })
  })

  it('reports an honest null when the pace is negative', () => {
    expect(forecastGoalCompletion({ remaining: 1000, avgMonthlyContribution: -50 })).toEqual({ monthsToComplete: null, projectedDate: null })
  })
})

describe('applyWhatIfScenario', () => {
  it('subtracts a one-time expense from the starting balance before projecting', () => {
    const result = applyWhatIfScenario({ currentBalance: 5000, avgMonthlyIncome: 1000, avgMonthlyExpense: 800, monthsAhead: 1, oneTimeExpense: 3000 })
    expect(result.adjustedBalance).toBe(2000)
    expect(result.months).toEqual([{ monthsAhead: 1, projectedBalance: 2200 }])
  })

  it('scales income and expense by their given percentage changes', () => {
    const result = applyWhatIfScenario({ currentBalance: 0, avgMonthlyIncome: 1000, avgMonthlyExpense: 800, monthsAhead: 1, incomeChangePct: 10, expenseChangePct: 15 })
    expect(result.adjustedIncome).toBe(1100)
    expect(result.adjustedExpense).toBe(920)
  })

  it('models a new monthly savings commitment as an added recurring outflow', () => {
    const result = applyWhatIfScenario({ currentBalance: 0, avgMonthlyIncome: 1000, avgMonthlyExpense: 800, monthsAhead: 1, additionalMonthlyCommitment: 100 })
    expect(result.adjustedExpense).toBe(900)
  })

  it('combines multiple simultaneous changes correctly', () => {
    const result = applyWhatIfScenario({
      currentBalance: 10000,
      avgMonthlyIncome: 2000,
      avgMonthlyExpense: 1500,
      monthsAhead: 1,
      oneTimeExpense: 1000,
      incomeChangePct: 10,
      expenseChangePct: -10,
    })
    expect(result.adjustedBalance).toBe(9000)
    expect(result.adjustedIncome).toBe(2200)
    expect(result.adjustedExpense).toBe(1350)
  })
})

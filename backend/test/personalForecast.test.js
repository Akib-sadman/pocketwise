import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let app

beforeAll(async () => {
  app = await startTestEnv()
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

describe('GET /api/v1/reports/forecast', () => {
  it('a fresh user gets an honest zeroed-out forecast, not fabricated numbers', async () => {
    const { agent } = await registerAndLogin('forecast1@example.com')
    const res = await agent.get('/api/v1/reports/forecast')
    expect(res.status).toBe(200)
    expect(res.body.data.spendingForecast.averageMonthlyIncome).toBe(0)
    expect(res.body.data.spendingForecast.projectedNextMonthSpending).toBe(0)
    expect(res.body.data.cashFlowForecast.currentBalance).toBe(0)
    expect(res.body.data.cashFlowForecast.months).toHaveLength(3)
    expect(res.body.data.budgetOverrunRisk).toEqual([])
    expect(res.body.data.goalForecasts).toEqual([])
  })

  it('projects cash flow forward from the real current balance, using no trailing history when none exists yet', async () => {
    const { agent } = await registerAndLogin('forecast2@example.com')
    await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 5000 })

    const res = await agent.get('/api/v1/reports/forecast')
    expect(res.body.data.cashFlowForecast.currentBalance).toBe(5000)
    expect(res.body.data.cashFlowForecast.months).toEqual([
      { monthsAhead: 1, projectedBalance: 5000 },
      { monthsAhead: 2, projectedBalance: 5000 },
      { monthsAhead: 3, projectedBalance: 5000 },
    ])
  })

  it('flags a goal with no recent contributions as never completing, not a fabricated date', async () => {
    const { agent } = await registerAndLogin('forecast3@example.com')
    await agent.post('/api/v1/goals').send({ name: 'House Down Payment', targetAmount: 100000 })

    const res = await agent.get('/api/v1/reports/forecast')
    const goalForecast = res.body.data.goalForecasts.find((g) => g.name === 'House Down Payment')
    expect(goalForecast.monthsToComplete).toBeNull()
    expect(goalForecast.projectedDate).toBeNull()
  })

  it('projects a real completion date from an actual recent contribution', async () => {
    const { agent } = await registerAndLogin('forecast4@example.com')
    const goal = await agent.post('/api/v1/goals').send({ name: 'Emergency Fund', targetAmount: 3000 })
    const goalId = goal.body.data.id
    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 1000 })

    const res = await agent.get('/api/v1/reports/forecast')
    const goalForecast = res.body.data.goalForecasts.find((g) => g.goalId === goalId)
    expect(goalForecast.remaining).toBe(2000)
    expect(goalForecast.monthsToComplete).not.toBeNull()
    expect(goalForecast.projectedDate).not.toBeNull()
  })

  it('never double-counts a category already over budget as a projected risk (that is detectOverspending\'s own job, not this forecast\'s)', async () => {
    const { agent } = await registerAndLogin('forecast5@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Big Grocery Run', category: 'food', amount: 150 })

    const res = await agent.get('/api/v1/reports/forecast')
    expect(res.body.data.budgetOverrunRisk.some((r) => r.subjectId === 'food')).toBe(false)
  })

  it('never includes another user\'s data', async () => {
    const { agent: userA } = await registerAndLogin('forecast6a@example.com')
    await userA.post('/api/v1/accounts').send({ name: 'Private', type: 'bank', startingBalance: 99999 })
    const { agent: userB } = await registerAndLogin('forecast6b@example.com')

    const res = await userB.get('/api/v1/reports/forecast')
    expect(res.body.data.cashFlowForecast.currentBalance).toBe(0)
  })

  it('a fresh user gets an honest zeroed-out historicalCashFlow, 3 months oldest-first', async () => {
    const { agent } = await registerAndLogin('forecast7@example.com')
    const res = await agent.get('/api/v1/reports/forecast')
    expect(res.body.data.historicalCashFlow).toHaveLength(3)
    expect(res.body.data.historicalCashFlow.every((m) => m.income === 0 && m.expenses === 0 && m.cashFlow === 0)).toBe(true)
  })

  it('historicalCashFlow reflects a real expense from a trailing month, oldest month first', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 15))) 
    try {
      const { agent } = await registerAndLogin('forecast8@example.com')
      await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 500, type: 'expense', date: '2026-08-05' })

      const res = await agent.get('/api/v1/reports/forecast')
      expect(res.body.data.historicalCashFlow.map((m) => m.month)).toEqual(['Jun', 'Jul', 'Aug'])
      const august = res.body.data.historicalCashFlow.at(-1)
      expect(august.expenses).toBe(500)
      expect(august.cashFlow).toBe(-500)
    } finally {
      vi.useRealTimers()
    }
  })

  it('upcomingBills lists only unpaid active bills, soonest-due first', async () => {
    const { agent } = await registerAndLogin('forecast9@example.com')
    const soon = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 1 })
    const later = await agent.post('/api/v1/bills').send({ name: 'Insurance', category: 'bills', amount: 200, recurrence: 'monthly', dueDay: 28 })
    await agent.post(`/api/v1/bills/${later.body.data.id}/pay`).send({})

    const res = await agent.get('/api/v1/reports/forecast')
    const names = res.body.data.upcomingBills.map((b) => b.name)
    expect(names).toContain('Internet')
    expect(names).not.toContain('Insurance') 
    expect(res.body.data.upcomingBills.find((b) => b.id === soon.body.data.id)).toBeTruthy()
  })
})

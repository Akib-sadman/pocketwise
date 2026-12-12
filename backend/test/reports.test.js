import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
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

describe('GET /api/v1/reports', () => {
  it('a fresh user gets an all-zero report with a null savings rate', async () => {
    const { agent } = await registerAndLogin('reports1@example.com')
    const res = await agent.get('/api/v1/reports')
    expect(res.status).toBe(200)
    expect(res.body.data.spending.total).toBe(0)
    expect(res.body.data.income).toBe(0)
    expect(res.body.data.cashFlow).toBe(0)
    expect(res.body.data.savingsRate).toBeNull()
    expect(res.body.data.netWorth.total).toBe(0)
  })

  it('computes spending, income, cash flow, savings rate, and net worth from real data', async () => {
    const { agent } = await registerAndLogin('reports2@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id
    await agent.post('/api/v1/spending-open').send({ vendor: 'Salary', category: 'other', amount: 2000, type: 'income', accountId })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'groceries', amount: 500, accountId })

    const res = await agent.get('/api/v1/reports')
    expect(res.status).toBe(200)
    expect(res.body.data.income).toBe(2000)
    expect(res.body.data.spending.total).toBe(500)
    expect(res.body.data.spending.byCategory).toEqual([{ category: 'groceries', amount: 500 }])
    expect(res.body.data.cashFlow).toBe(1500)
    expect(res.body.data.savingsRate).toBe(75)
    expect(res.body.data.netWorth.totalBalance).toBe(2500)
    expect(res.body.data.netWorth.total).toBe(2500)
  })

  it('subtracts remaining debt principal from net worth', async () => {
    const { agent } = await registerAndLogin('reports3@example.com')
    await agent.post('/api/v1/debts').send({ name: 'Car Loan', debtType: 'auto_loan', principal: 10000, interestRatePct: 0, termMonths: 12, startDate: '2026-01-01' })

    const res = await agent.get('/api/v1/reports')
    expect(res.body.data.netWorth.totalDebt).toBe(10000)
    expect(res.body.data.netWorth.total).toBe(-10000)
  })

  it('includes budget performance for categories with a limit set', async () => {
    const { agent } = await registerAndLogin('reports4@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 300 } })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Dinner', category: 'food', amount: 100 })

    const res = await agent.get('/api/v1/reports')
    const foodPerformance = res.body.data.budgetPerformance.byCategory.find((b) => b.category === 'food')
    expect(foodPerformance).toEqual({ category: 'food', budget: 300, spent: 100, percentComplete: 33 })
    expect(res.body.data.budgetPerformance.totalBudget).toBe(300)
  })

  it('rejects a malformed period', async () => {
    const { agent } = await registerAndLogin('reports5@example.com')
    const res = await agent.get('/api/v1/reports?period=not-a-date')
    expect(res.status).toBe(400)
  })

  it('never includes another user\'s data', async () => {
    const { agent: userA } = await registerAndLogin('reports6a@example.com')
    await userA.post('/api/v1/spending-open').send({ vendor: 'Private', category: 'food', amount: 999 })
    const { agent: userB } = await registerAndLogin('reports6b@example.com')

    const res = await userB.get('/api/v1/reports')
    expect(res.body.data.spending.total).toBe(0)
  })
})

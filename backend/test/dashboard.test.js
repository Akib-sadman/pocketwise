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
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

describe('GET /dashboard/summary', () => {
  it('sums available balance across every account', async () => {
    const agent = await registerAndLogin('dash1@example.com')
    await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    await agent.post('/api/v1/accounts').send({ name: 'Savings', type: 'savings', startingBalance: 500 })

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.availableBalance).toBe(1500)
    expect(res.body.data.accountCount).toBe(2)
  })

  it('converts a foreign-currency account into the user currency instead of adding raw numbers', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ result: 'success', rates: { BDT: 120, USD: 1 } }),
    })))
    try {
      const agent = await registerAndLogin('dash1fx@example.com')
      await agent.post('/api/v1/accounts').send({ name: 'Taka', type: 'bank', startingBalance: 1000 })
      await agent.post('/api/v1/accounts').send({ name: 'Dollars', type: 'bank', currency: 'USD', startingBalance: 10 })

      const res = await agent.get('/api/v1/dashboard/summary')
      expect(res.body.data.availableBalance).toBe(2200)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('computes this month income, expenses (refund-adjusted), and savings - excluding transfers and last month', async () => {
    const agent = await registerAndLogin('dash2@example.com')
    const now = new Date()
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 15).toISOString()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString()

    await agent.post('/api/v1/spending-open').send({ vendor: 'Salary', category: 'other', amount: 2000, type: 'income', date: thisMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 500, type: 'expense', date: thisMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Refund', category: 'shopping', amount: 50, type: 'refund', date: thisMonth })

    const acct1 = await agent.post('/api/v1/accounts').send({ name: 'A', type: 'bank', startingBalance: 0 })
    const acct2 = await agent.post('/api/v1/accounts').send({ name: 'B', type: 'savings', startingBalance: 0 })
    await agent.post('/api/v1/spending-open').send({
      vendor: 'Move', category: 'other', amount: 1000, type: 'transfer',
      accountId: acct1.body.data.id, transferAccountId: acct2.body.data.id, date: thisMonth,
    })

    await agent.post('/api/v1/spending-open').send({ vendor: 'Old expense', category: 'food', amount: 9999, type: 'expense', date: lastMonth })

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.monthIncome).toBe(2000)
    expect(res.body.data.monthExpenses).toBe(450) 
    expect(res.body.data.monthSavings).toBe(1550) 
  })

  it('leaves money put into savings out of income and spending, and reports it as saved', async () => {
    const agent = await registerAndLogin('dash-saved@example.com')
    const now = new Date()
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 15).toISOString()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString()

    await agent.post('/api/v1/spending-open').send({ vendor: 'Salary', category: 'other', amount: 2000, type: 'income', date: thisMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 500, type: 'expense', date: thisMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Savings at Bank', category: 'other', amount: 300, type: 'expense', tags: ['Savings'], date: thisMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'From savings', category: 'other', amount: 100, type: 'income', tags: ['savings'], date: thisMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Old rent', category: 'bills', amount: 400, type: 'expense', date: lastMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Old saving', category: 'other', amount: 250, type: 'expense', tags: ['savings'], date: lastMonth })

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.monthIncome).toBe(2000)
    expect(res.body.data.monthExpenses).toBe(500)
    expect(res.body.data.monthSaved).toBe(200)
    expect(res.body.data.monthSavings).toBe(1500)
    expect(res.body.data.previousMonthExpenses).toBe(400)
    expect(res.body.data.expenseChangePercent).toBe(25)
  })

  it('surfaces unpaid household bills as upcoming bills, sorted by due day, excluding paid/inactive ones', async () => {
    const agent = await registerAndLogin('dash3@example.com')
    const household = await agent.post('/api/v1/households').send({ name: 'Family' })
    const householdId = household.body.data.id

    const billLate = await agent.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Internet', category: 'bills', amount: 60, dueDay: 20 })
    const billSoon = await agent.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Rent', category: 'bills', amount: 1000, dueDay: 1 })
    const billPaid = await agent.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Water', category: 'bills', amount: 20, dueDay: 5 })
    await agent.post(`/api/v1/households/${householdId}/bills/${billPaid.body.data.id}/pay`).send({})

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.upcomingBills.map((b) => b.name)).toEqual(['Rent', 'Internet'])
    expect(res.body.data.upcomingBills[0].householdName).toBe('Family')
  })

  it('computes a real month-over-month expense change percent, null when there is no previous-month baseline', async () => {
    const agent = await registerAndLogin('dash5@example.com')
    const now = new Date()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 10).toISOString()
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 10).toISOString()

    await agent.post('/api/v1/spending-open').send({ vendor: 'Old', category: 'food', amount: 100, type: 'expense', date: lastMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'New', category: 'food', amount: 150, type: 'expense', date: thisMonth })

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.previousMonthExpenses).toBe(100)
    expect(res.body.data.expenseChangePercent).toBe(50)
  })

  it('returns a null expenseChangePercent (not 0 or Infinity) when the previous month had no expenses', async () => {
    const agent = await registerAndLogin('dash6@example.com')





    const thisMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 15).toISOString()
    await agent.post('/api/v1/spending-open').send({ vendor: 'New', category: 'food', amount: 50, type: 'expense', date: thisMonth })

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.previousMonthExpenses).toBe(0)
    expect(res.body.data.expenseChangePercent).toBeNull()
  })

  it('merges personal bills alongside household bills, sorted together by due day - Phase 8 Slice 6 fix', async () => {
    const agent = await registerAndLogin('dash7@example.com')
    const household = await agent.post('/api/v1/households').send({ name: 'Family' })
    const householdId = household.body.data.id
    await agent.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Internet', category: 'bills', amount: 60, dueDay: 15 })

    await agent.post('/api/v1/bills').send({ name: 'Phone', category: 'bills', amount: 40, recurrence: 'monthly', dueDay: 3 })
    const paidPersonal = await agent.post('/api/v1/bills').send({ name: 'Water', category: 'bills', amount: 20, recurrence: 'monthly', dueDay: 10 })
    await agent.post(`/api/v1/bills/${paidPersonal.body.data.id}/pay`).send({})

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)


    expect(res.body.data.upcomingBills.map((b) => b.name)).toEqual(['Phone', 'Internet'])
    const phone = res.body.data.upcomingBills.find((b) => b.name === 'Phone')
    expect(phone.personal).toBe(true)
    expect(phone.householdName).toBeNull()
    const internet = res.body.data.upcomingBills.find((b) => b.name === 'Internet')
    expect(internet.personal).toBe(false)
    expect(internet.householdName).toBe('Family')
  })

  it('surfaces a personal bill even for a user in no households', async () => {
    const agent = await registerAndLogin('dash8@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Rent', category: 'bills', amount: 900, recurrence: 'monthly', dueDay: 1 })

    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.upcomingBills).toHaveLength(1)
    expect(res.body.data.upcomingBills[0].name).toBe('Rent')
    expect(res.body.data.upcomingBills[0].personal).toBe(true)
  })

  it('returns zero balance and no upcoming bills for a brand-new user with no accounts/households', async () => {
    const agent = await registerAndLogin('dash4@example.com')
    const res = await agent.get('/api/v1/dashboard/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.availableBalance).toBe(0)
    expect(res.body.data.upcomingBills).toEqual([])
  })

  it('rejects unauthenticated access', async () => {
    const res = await request(app).get('/api/v1/dashboard/summary')
    expect(res.status).toBe(401)
  })
})

describe('GET /insights - Phase 6 Slice 4 additional rules', () => {
  it('includes a bills-due alert when the user has unpaid household bills', async () => {
    const agent = await registerAndLogin('insight1@example.com')
    const household = await agent.post('/api/v1/households').send({ name: 'Family' })
    await agent.post(`/api/v1/households/${household.body.data.id}/bills`).send({ name: 'Internet', category: 'bills', amount: 60, dueDay: 20 })

    const res = await agent.get('/api/v1/insights')
    expect(res.status).toBe(200)
    expect(res.body.data.some((i) => i.message.includes('bill') && i.message.includes('due'))).toBe(true)
  })

  it('includes a bills-due alert when the user has an unpaid personal bill - Phase 8 Slice 6 fix', async () => {
    const agent = await registerAndLogin('insight3@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Phone', category: 'bills', amount: 40, recurrence: 'monthly', dueDay: 1 })

    const res = await agent.get('/api/v1/insights')
    expect(res.status).toBe(200)
    expect(res.body.data.some((i) => i.message.includes('bill') && i.message.includes('due'))).toBe(true)
  })

  it('flags a category as unusually high when it exceeds 1.5x its trailing 3-month average', async () => {
    const agent = await registerAndLogin('insight2@example.com')
    const now = new Date()
    for (let i = 1; i <= 3; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 10).toISOString()
      await agent.post('/api/v1/spending-open').send({ vendor: 'Coffee', category: 'food', amount: 100, type: 'expense', date: d })
    }
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 5).toISOString()
    await agent.post('/api/v1/spending-open').send({ vendor: 'Big splurge', category: 'food', amount: 500, type: 'expense', date: thisMonth })

    const res = await agent.get('/api/v1/insights')
    expect(res.status).toBe(200)
    expect(res.body.data.some((i) => i.message.includes('food') && i.message.includes('unusually high'))).toBe(true)
  })
})

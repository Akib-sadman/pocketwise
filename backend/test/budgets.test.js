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
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

describe('PUT /api/budgets', () => {
  it('rejects an arbitrary/unknown category key instead of persisting it', async () => {
    const agent = await registerAndLogin('budget1@example.com')
    const res = await agent.put('/api/v1/budgets').send({ budgets: { not_a_real_category: 500 } })
    expect(res.status).toBe(400)
  })

  it('rejects a negative budget value', async () => {
    const agent = await registerAndLogin('budget2@example.com')
    const res = await agent.put('/api/v1/budgets').send({ budgets: { food: -100 } })
    expect(res.status).toBe(400)
  })

  it('accepts and persists a valid known-category budget', async () => {
    const agent = await registerAndLogin('budget3@example.com')
    const res = await agent.put('/api/v1/budgets').send({ budgets: { food: 5000, transport: 1000 } })
    expect(res.status).toBe(200)
    expect(res.body.data.budgets.food).toBe(5000)
    expect(res.body.data.budgets.transport).toBe(1000)

    const getRes = await agent.get('/api/v1/budgets')
    expect(getRes.body.data.budgets.food).toBe(5000)
  })
})

describe('PUT /api/budgets/:category/settings', () => {
  it('rejects an unknown category', async () => {
    const agent = await registerAndLogin('budgetset1@example.com')
    const res = await agent.put('/api/v1/budgets/not_a_real_category/settings').send({ alertThresholdPct: 50 })
    expect(res.status).toBe(400)
  })

  it('rejects a threshold outside 1-100', async () => {
    const agent = await registerAndLogin('budgetset2@example.com')
    const res = await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 0 })
    expect(res.status).toBe(400)
    const res2 = await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 101 })
    expect(res2.status).toBe(400)
  })

  it('rejects an empty payload (neither field provided)', async () => {
    const agent = await registerAndLogin('budgetset3@example.com')
    const res = await agent.put('/api/v1/budgets/food/settings').send({})
    expect(res.status).toBe(400)
  })

  it('persists threshold/rollover for a category with no prior budget row, without disturbing its default 0 limit', async () => {
    const agent = await registerAndLogin('budgetset4@example.com')
    const res = await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 60, rolloverEnabled: true })
    expect(res.status).toBe(200)
    expect(res.body.data.settings).toMatchObject({ category: 'food', alertThresholdPct: 60, rolloverEnabled: true, monthlyLimitCents: 0 })
  })

  it('updates only the field provided, leaving the other untouched', async () => {
    const agent = await registerAndLogin('budgetset5@example.com')
    await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 60, rolloverEnabled: true })
    const res = await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 90 })
    expect(res.status).toBe(200)
    expect(res.body.data.settings).toMatchObject({ alertThresholdPct: 90, rolloverEnabled: true })
  })
})

describe('GET /api/budgets/status', () => {
  it('defaults every category to threshold 80 / rollover disabled / zero limit when nothing has ever been set', async () => {
    const agent = await registerAndLogin('budgetstatus1@example.com')
    const res = await agent.get('/api/v1/budgets/status')
    expect(res.status).toBe(200)
    expect(res.body.data.statuses).toHaveLength(10)
    const food = res.body.data.statuses.find((s) => s.category === 'food')
    expect(food).toMatchObject({ alertThresholdPct: 80, rolloverEnabled: false, limit: 0, effectiveLimit: 0, spent: 0, isOverBudget: false, isNearThreshold: false })
  })

  it('computes spent/pct for the current month via SQL sum, ignoring a previous-month transaction in the same category', async () => {
    const agent = await registerAndLogin('budgetstatus2@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    const now = new Date()
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 15).toISOString()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString()
    await agent.post('/api/v1/spending-open').send({ vendor: 'Old lunch', category: 'food', amount: 999, type: 'expense', date: lastMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Lunch', category: 'food', amount: 85, type: 'expense', date: thisMonth })

    const res = await agent.get('/api/v1/budgets/status')
    const food = res.body.data.statuses.find((s) => s.category === 'food')
    expect(food.spent).toBe(85)
    expect(food.effectiveLimit).toBe(100)
    expect(food.pct).toBe(85)
    expect(food.isNearThreshold).toBe(true)
    expect(food.isOverBudget).toBe(false)
  })

  it('does not count money put into savings toward the Other budget', async () => {
    const agent = await registerAndLogin('budgetstatus-saved@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { other: 100 } })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Savings at Bank', category: 'other', amount: 5000, type: 'expense', tags: ['savings'] })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Gift', category: 'other', amount: 30, type: 'expense' })

    const res = await agent.get('/api/v1/budgets/status')
    const other = res.body.data.statuses.find((s) => s.category === 'other')
    expect(other.spent).toBe(30)
    expect(other.isOverBudget).toBe(false)
  })

  it('rolls over last month\'s unspent amount into this month\'s effective limit when enabled', async () => {
    const agent = await registerAndLogin('budgetstatus3@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    await agent.put('/api/v1/budgets/food/settings').send({ rolloverEnabled: true })
    const now = new Date()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString()
    await agent.post('/api/v1/spending-open').send({ vendor: 'Old lunch', category: 'food', amount: 40, type: 'expense', date: lastMonth })

    const res = await agent.get('/api/v1/budgets/status')
    const food = res.body.data.statuses.find((s) => s.category === 'food')
    expect(food.rolledOver).toBe(60)
    expect(food.effectiveLimit).toBe(160)
  })

  it('never carries a negative rollover when last month was over budget', async () => {
    const agent = await registerAndLogin('budgetstatus4@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    await agent.put('/api/v1/budgets/food/settings').send({ rolloverEnabled: true })
    const now = new Date()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString()
    await agent.post('/api/v1/spending-open').send({ vendor: 'Overspent', category: 'food', amount: 250, type: 'expense', date: lastMonth })

    const res = await agent.get('/api/v1/budgets/status')
    const food = res.body.data.statuses.find((s) => s.category === 'food')
    expect(food.rolledOver).toBe(0)
    expect(food.effectiveLimit).toBe(100)
  })

  it('does not roll over when rolloverEnabled is false, even with unspent budget last month', async () => {
    const agent = await registerAndLogin('budgetstatus5@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    const now = new Date()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString()
    await agent.post('/api/v1/spending-open').send({ vendor: 'Old lunch', category: 'food', amount: 10, type: 'expense', date: lastMonth })

    const res = await agent.get('/api/v1/budgets/status')
    const food = res.body.data.statuses.find((s) => s.category === 'food')
    expect(food.rolledOver).toBe(0)
    expect(food.effectiveLimit).toBe(100)
  })
})

describe('POST /api/spending-open budget-alert notification (Phase 8 Slice 1: configurable threshold)', () => {
  it('does not alert below the configured threshold', async () => {
    const agent = await registerAndLogin('budgetalert1@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 90 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Lunch', category: 'food', amount: 80, type: 'expense', date: new Date().toISOString() })

    await new Promise((resolve) => setTimeout(resolve, 50))
    const res = await agent.get('/api/v1/notifications')
    expect(res.body.data.some((n) => n.title === 'Budget Alert')).toBe(false)
  })

  it('alerts once a lowered custom threshold is crossed', async () => {
    const agent = await registerAndLogin('budgetalert2@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 30 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Lunch', category: 'food', amount: 35, type: 'expense', date: new Date().toISOString() })

    await new Promise((resolve) => setTimeout(resolve, 50))
    const res = await agent.get('/api/v1/notifications')
    expect(res.body.data.some((n) => n.title === 'Budget Alert')).toBe(true)
  })

  it('suppresses the alert when the financial notification channel is disabled', async () => {
    const agent = await registerAndLogin('budgetalert3@example.com')
    const me = await agent.get('/api/v1/auth/me')
    await agent.put(`/api/v1/users/${me.body.data.user.id}`).send({ preferences: { notificationChannels: { financial: false } } })
    await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
    await agent.put('/api/v1/budgets/food/settings').send({ alertThresholdPct: 30 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Lunch', category: 'food', amount: 35, type: 'expense', date: new Date().toISOString() })

    await new Promise((resolve) => setTimeout(resolve, 50))
    const res = await agent.get('/api/v1/notifications')
    expect(res.body.data.some((n) => n.title === 'Budget Alert')).toBe(false)
  })
})

describe('PUT /api/v1/budgets/monthly', () => {
  it('stores an overall monthly budget separately from the category limits, and can clear it', async () => {
    const agent = await registerAndLogin('budgetmain1@example.com')
    expect((await agent.get('/api/v1/budgets')).body.data.monthlyBudget).toBeNull()

    const set = await agent.put('/api/v1/budgets/monthly').send({ amount: 50000 })
    expect(set.status).toBe(200)
    expect(set.body.data.monthlyBudget).toBe(50000)

    await agent.put('/api/v1/budgets').send({ budgets: { food: 8000 } })
    const after = (await agent.get('/api/v1/budgets')).body.data
    expect(after.monthlyBudget).toBe(50000)
    expect(after.totalBudget).toBe(8000)

    const cleared = await agent.put('/api/v1/budgets/monthly').send({ amount: null })
    expect(cleared.body.data.monthlyBudget).toBeNull()
  })

  it('rejects a negative amount', async () => {
    const agent = await registerAndLogin('budgetmain2@example.com')
    expect((await agent.put('/api/v1/budgets/monthly').send({ amount: -1 })).status).toBe(400)
  })
})

describe('category budgets are shares of the monthly budget', () => {
  it('rejects category budgets that would add up to more than the monthly budget', async () => {
    const agent = await registerAndLogin('budgetshare1@example.com')
    await agent.put('/api/v1/budgets/monthly').send({ amount: 10000 })
    expect((await agent.put('/api/v1/budgets').send({ budgets: { food: 6000 } })).status).toBe(200)
    const over = await agent.put('/api/v1/budgets').send({ budgets: { transport: 5000 } })
    expect(over.status).toBe(400)
    expect(over.body.error.message).toMatch(/more than your monthly budget/)
    // Re-allocating within the total is fine.
    expect((await agent.put('/api/v1/budgets').send({ budgets: { food: 4000, transport: 6000 } })).status).toBe(200)
  })

  it('will not lower the monthly budget below what is already allocated', async () => {
    const agent = await registerAndLogin('budgetshare2@example.com')
    await agent.put('/api/v1/budgets/monthly').send({ amount: 10000 })
    await agent.put('/api/v1/budgets').send({ budgets: { food: 8000 } })
    expect((await agent.put('/api/v1/budgets/monthly').send({ amount: 7000 })).status).toBe(400)
    expect((await agent.put('/api/v1/budgets/monthly').send({ amount: 8000 })).status).toBe(200)
  })

  it('leaves category budgets unconstrained when no monthly budget is set', async () => {
    const agent = await registerAndLogin('budgetshare3@example.com')
    expect((await agent.put('/api/v1/budgets').send({ budgets: { food: 999999 } })).status).toBe(200)
  })
})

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

describe('GET /api/analytics', () => {
  it('no longer 500s (was broken by calling ObjectId() without new)', async () => {
    const agent = await registerAndLogin('analytics@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'food', amount: 42 })
    const res = await agent.get('/api/v1/analytics')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveProperty('monthly')
    expect(res.body.data).toHaveProperty('weekly')
    expect(res.body.data).toHaveProperty('byCategory')
    expect(res.body.data).toHaveProperty('byMerchant')
  })

  it('byMerchant groups by vendor, nets refunds, excludes income, and drops net-zero vendors', async () => {
    const agent = await registerAndLogin('analytics-merchant@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Corner Store', category: 'groceries', amount: 100, type: 'expense' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Corner Store', category: 'groceries', amount: 20, type: 'refund' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Paycheck Inc', category: 'other', amount: 5000, type: 'income' })

    const res = await agent.get('/api/v1/analytics')
    expect(res.status).toBe(200)
    const cornerStore = res.body.data.byMerchant.find((m) => m.name === 'Corner Store')
    expect(cornerStore.value).toBe(80) 
    expect(res.body.data.byMerchant.find((m) => m.name === 'Paycheck Inc')).toBeUndefined()
  })

  it('byMerchant is capped to the top 10 vendors by spend, sorted descending', async () => {
    const agent = await registerAndLogin('analytics-merchant-cap@example.com')
    for (let i = 0; i < 12; i++) {
      await agent.post('/api/v1/spending-open').send({ vendor: `Vendor ${i}`, category: 'shopping', amount: (i + 1) * 10, type: 'expense' })
    }

    const res = await agent.get('/api/v1/analytics')
    expect(res.status).toBe(200)
    expect(res.body.data.byMerchant).toHaveLength(10)
    expect(res.body.data.byMerchant[0]).toEqual({ name: 'Vendor 11', value: 120 })
    expect(res.body.data.byMerchant.map((m) => m.value)).toEqual([...res.body.data.byMerchant.map((m) => m.value)].sort((a, b) => b - a))
  })

  it('only counts expenses (minus refunds) toward category/monthly/weekly totals - income is excluded', async () => {
    const agent = await registerAndLogin('analytics-types@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'groceries', amount: 100, type: 'expense' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Refund', category: 'groceries', amount: 20, type: 'refund' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Paycheck', category: 'other', amount: 5000, type: 'income' })

    const res = await agent.get('/api/v1/analytics')
    expect(res.status).toBe(200)
    const groceries = res.body.data.byCategory.find((c) => c.name === 'groceries')
    expect(groceries.value).toBe(80) 
    expect(res.body.data.byCategory.find((c) => c.name === 'other')).toBeUndefined()
    const thisMonth = res.body.data.monthly.at(-1)
    expect(thisMonth.amount).toBe(80)
  })

  it('leaves money put into savings out of every spending chart', async () => {
    const agent = await registerAndLogin('analytics-saved@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'groceries', amount: 100, type: 'expense' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Savings at Bank', category: 'other', amount: 5000, type: 'expense', tags: ['savings'] })

    const res = await agent.get('/api/v1/analytics')
    expect(res.status).toBe(200)
    expect(res.body.data.byCategory.find((c) => c.name === 'other')).toBeUndefined()
    expect(res.body.data.byMerchant.map((m) => m.name)).toEqual(['Groceries'])
    expect(res.body.data.monthly.at(-1).amount).toBe(100)
    expect(res.body.data.weekly.at(-1).amount).toBe(100)
  })

  it('the 6-month window starts on the correct month even on a day-of-month that overflows the target month', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 6, 31))) 
    try {
      const agent = await registerAndLogin('analytics-overflow@example.com')
      const res = await agent.get('/api/v1/analytics')
      expect(res.status).toBe(200)
      expect(res.body.data.monthly.map((m) => m.month)).toEqual(['Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('GET /api/analytics - windows', () => {
  async function withNow(iso, run) {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(iso))
    try {
      const agent = await registerAndLogin('analytics-window@example.com')
      return await run(agent)
    } finally {
      vi.useRealTimers()
    }
  }

  it('puts spending from the last few days in the latest week, and keeps the 1st of the oldest month in its month', async () => {
    await withNow('2026-12-02T15:00:00Z', async (agent) => {
      await agent.post('/api/v1/spending-open').send({ vendor: 'Recent', category: 'food', amount: 10, date: '2026-11-30T12:00:00Z' })
      await agent.post('/api/v1/spending-open').send({ vendor: 'Oldest', category: 'food', amount: 7, date: '2026-07-01T12:00:00Z' })
      const res = await agent.get('/api/v1/analytics')
      expect(res.status).toBe(200)
      expect(res.body.data.weekly.map((w) => w.amount)).toEqual([0, 0, 0, 10])
      expect(res.body.data.monthly[0]).toEqual({ month: 'Jul', amount: 7 })
    })
  })
})

describe('unknown routes and error handling', () => {
  it('returns a JSON 404 with a request id for unknown routes', async () => {
    const res = await request(app).get('/api/v1/this-route-does-not-exist')
    expect(res.status).toBe(404)
    expect(res.body.error.message).toBe('Not found')
    expect(res.body.requestId).toBeDefined()
  })

  it('every response carries an x-request-id header', async () => {
    const res = await request(app).get('/api/health')
    expect(res.headers['x-request-id']).toBeDefined()
  })
})

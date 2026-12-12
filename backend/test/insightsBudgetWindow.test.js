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
  vi.useRealTimers()
  await clearCollections()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

describe('budget alerts in GET /insights', () => {
  it('compare this calendar month with the monthly budget, not the last 30 days', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
    const agent = await registerAndLogin('insight-window@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { groceries: 1000 } })
    // Plenty spent in November, only a little so far in December.
    await agent.post('/api/v1/spending-open').send({ vendor: 'Shwapno', category: 'groceries', amount: 900, date: '2026-11-20T12:00:00Z' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Shwapno', category: 'groceries', amount: 200, date: '2026-12-01T12:00:00Z' })

    const res = await agent.get('/api/v1/insights')
    expect(res.status).toBe(200)
    expect(res.body.data.some((i) => i.message.includes('groceries') && /budget/.test(i.message))).toBe(false)
  })

  it('still warn when this month is over budget', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
    const agent = await registerAndLogin('insight-window2@example.com')
    await agent.put('/api/v1/budgets').send({ budgets: { groceries: 1000 } })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Shwapno', category: 'groceries', amount: 600.5, date: '2026-12-01T12:00:00Z' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Shwapno', category: 'groceries', amount: 600.5, date: '2026-12-02T01:00:00Z' })

    const res = await agent.get('/api/v1/insights')
    const alert = res.body.data.find((i) => i.message === 'groceries exceeded budget')
    expect(alert).toBeTruthy()
    expect(alert.chartData[0].amount).toBe(1201)
  })
})

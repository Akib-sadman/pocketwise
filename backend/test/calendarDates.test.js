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

// Dates arrive as YYYY-MM-DD text; one that is not on the calendar must be refused up front, not reach the database.
describe('dates that are not on the calendar', () => {
  it('rejects a rate date of Feb 31 on a transaction', async () => {
    const agent = await registerAndLogin('calendar1@example.com')
    const res = await agent.post('/api/v1/spending-open').send({
      vendor: 'Shop',
      category: 'food',
      amount: 10,
      originalCurrency: 'USD',
      originalAmount: 0.1,
      exchangeRate: 100,
      rateDate: '2026-02-31',
      rateSource: 'manual',
    })
    expect(res.status).toBe(400)
  })

  it('rejects a statement date of Feb 31 when reconciling', async () => {
    const agent = await registerAndLogin('calendar2@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Main', type: 'bank', startingBalance: 100 })
    const res = await agent.post(`/api/v1/accounts/${account.body.data.id}/reconcile`).send({ statementDate: '2026-02-31', statementBalance: 100 })
    expect(res.status).toBe(400)
  })

  it('rejects a Feb 31 filter on the receipts list', async () => {
    const agent = await registerAndLogin('calendar3@example.com')
    const res = await agent.get('/api/v1/receipts?dateFrom=2026-02-31')
    expect(res.status).toBe(400)
  })
})

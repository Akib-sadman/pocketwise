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

function freezeTo(isoUtcDate) {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(isoUtcDate))
}

describe('POST /api/subscriptions validation', () => {
  it('rejects a non-positive amount', async () => {
    const agent = await registerAndLogin('sub1@example.com')
    const res = await agent
      .post('/api/v1/subscriptions')
      .send({ name: 'Netflix', category: 'entertainment', amount: 0, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    expect(res.status).toBe(400)
  })

  it('rejects an invalid billingCycle', async () => {
    const agent = await registerAndLogin('sub2@example.com')
    const res = await agent
      .post('/api/v1/subscriptions')
      .send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'weekly', nextBillingDate: '2026-10-01' })
    expect(res.status).toBe(400)
  })

  it('rejects a calendar-invalid nextBillingDate', async () => {
    const agent = await registerAndLogin('sub3@example.com')
    const res = await agent
      .post('/api/v1/subscriptions')
      .send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-02-30' })
    expect(res.status).toBe(400)
  })

  it('creates a valid monthly subscription with a provider', async () => {
    const agent = await registerAndLogin('sub4@example.com')
    const res = await agent
      .post('/api/v1/subscriptions')
      .send({ name: 'Netflix', provider: 'Netflix Inc', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Netflix', provider: 'Netflix Inc', billingCycle: 'monthly', amount: 15, isActive: true })
  })

  it('creates a valid yearly subscription without a provider', async () => {
    const agent = await registerAndLogin('sub5@example.com')
    const res = await agent
      .post('/api/v1/subscriptions')
      .send({ name: 'Domain renewal', category: 'other', amount: 20, billingCycle: 'yearly', nextBillingDate: '2027-01-15' })
    expect(res.status).toBe(201)
    expect(res.body.data.provider).toBeUndefined()
  })
})

describe('GET /api/subscriptions', () => {
  afterEach(() => vi.useRealTimers())

  it('a monthly subscription is unpaid for the current cycle by default', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('substatus1@example.com')
    await agent.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-04-01' })
    const res = await agent.get('/api/v1/subscriptions')
    expect(res.body.data[0]).toMatchObject({ paidForCurrentCycle: false, currentPayment: null })
  })

  it('paying flips paidForCurrentCycle for the rest of the current month', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('substatus2@example.com')
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-04-01' })
    await agent.post(`/api/v1/subscriptions/${create.body.data.id}/pay`).send({})
    const res = await agent.get('/api/v1/subscriptions')
    expect(res.body.data[0]).toMatchObject({ paidForCurrentCycle: true })
  })

  it('a yearly subscription cycle is keyed by year, not month', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('substatus3@example.com')
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Domain', category: 'other', amount: 20, billingCycle: 'yearly', nextBillingDate: '2027-01-01' })
    await agent.post(`/api/v1/subscriptions/${create.body.data.id}/pay`).send({ period: '2026-01-05' })
    const res = await agent.get('/api/v1/subscriptions')
    expect(res.body.data[0]).toMatchObject({ paidForCurrentCycle: true })
  })
})

describe('PUT /api/subscriptions/:id', () => {
  it('updates amount and billingCycle', async () => {
    const agent = await registerAndLogin('subupdate1@example.com')
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    const res = await agent.put(`/api/v1/subscriptions/${create.body.data.id}`).send({ amount: 18, billingCycle: 'yearly' })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ amount: 18, billingCycle: 'yearly' })
  })

  it('clears provider by sending null', async () => {
    const agent = await registerAndLogin('subupdate2@example.com')
    const create = await agent
      .post('/api/v1/subscriptions')
      .send({ name: 'Netflix', provider: 'Netflix Inc', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    const res = await agent.put(`/api/v1/subscriptions/${create.body.data.id}`).send({ provider: null })
    expect(res.status).toBe(200)
    expect(res.body.data.provider).toBeUndefined()
  })

  it('404s updating another user\'s subscription (IDOR)', async () => {
    const owner = await registerAndLogin('subowner1@example.com')
    const other = await registerAndLogin('subother1@example.com')
    const create = await owner.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    const res = await other.put(`/api/v1/subscriptions/${create.body.data.id}`).send({ amount: 999 })
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/subscriptions/:id', () => {
  it('deletes a subscription', async () => {
    const agent = await registerAndLogin('subdelete1@example.com')
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    const del = await agent.delete(`/api/v1/subscriptions/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get('/api/v1/subscriptions')
    expect(list.body.data).toHaveLength(0)
  })

  it('404s deleting another user\'s subscription (IDOR)', async () => {
    const owner = await registerAndLogin('subowner2@example.com')
    const other = await registerAndLogin('subother2@example.com')
    const create = await owner.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    const res = await other.delete(`/api/v1/subscriptions/${create.body.data.id}`)
    expect(res.status).toBe(404)
  })
})

describe('subscription payments', () => {
  it('pays a monthly cycle, then rejects a second pay for the same cycle', async () => {
    const agent = await registerAndLogin('subpay1@example.com')
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    const pay = await agent.post(`/api/v1/subscriptions/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(201)
    const again = await agent.post(`/api/v1/subscriptions/${create.body.data.id}/pay`).send({})
    expect(again.status).toBe(400)
  })

  it('undoes a payment', async () => {
    const agent = await registerAndLogin('subpay2@example.com')
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    await agent.post(`/api/v1/subscriptions/${create.body.data.id}/pay`).send({})
    const undo = await agent.delete(`/api/v1/subscriptions/${create.body.data.id}/payments`)
    expect(undo.status).toBe(200)
    const list = await agent.get('/api/v1/subscriptions')
    expect(list.body.data[0].paidForCurrentCycle).toBe(false)
  })

  it('moves the renewal date past the paid cycle, and puts it back on undo', async () => {
    const agent = await registerAndLogin('subpay-advance@example.com')
    const now = new Date()
    const ym = (offset) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    }
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: `${ym(0)}-01` })
    const id = create.body.data.id

    await agent.post(`/api/v1/subscriptions/${id}/pay`).send({})
    let sub = (await agent.get('/api/v1/subscriptions')).body.data.find((x) => x.id === id)
    expect(sub.nextBillingDate).toBe(`${ym(1)}-01`)

    await agent.delete(`/api/v1/subscriptions/${id}/payments`)
    sub = (await agent.get('/api/v1/subscriptions')).body.data.find((x) => x.id === id)
    expect(sub.nextBillingDate).toBe(`${ym(0)}-01`)
  })

  it('undo does not move a renewal date that the payment left alone', async () => {
    const agent = await registerAndLogin('subpay-early@example.com')
    const now = new Date()
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 5))
    const renewal = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, '0')}-05`
    const create = await agent.post('/api/v1/subscriptions').send({ name: 'Bongo', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: renewal })
    const id = create.body.data.id

    await agent.post(`/api/v1/subscriptions/${id}/pay`).send({})
    await agent.delete(`/api/v1/subscriptions/${id}/payments`)
    const sub = (await agent.get('/api/v1/subscriptions')).body.data.find((x) => x.id === id)
    expect(sub.nextBillingDate).toBe(renewal)
  })

  it('404s paying another user\'s subscription (IDOR)', async () => {
    const owner = await registerAndLogin('subowner3@example.com')
    const other = await registerAndLogin('subother3@example.com')
    const create = await owner.post('/api/v1/subscriptions').send({ name: 'Netflix', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01' })
    const res = await other.post(`/api/v1/subscriptions/${create.body.data.id}/pay`).send({})
    expect(res.status).toBe(404)
  })
})

describe('GET /api/subscriptions/detected (recurring-charge detection)', () => {
  afterEach(() => vi.useRealTimers())

  async function spend(agent, { vendor, amount, date, category = 'entertainment' }) {
    await agent.post('/api/v1/spending-open').send({ vendor, category, amount, type: 'expense', date })
  }

  it('detects a monthly pattern from 3 same-vendor, same-amount charges ~30 days apart', async () => {
    freezeTo('2026-04-10T12:00:00Z')
    const agent = await registerAndLogin('detect1@example.com')
    await spend(agent, { vendor: 'Spotify', amount: 9.99, date: '2026-02-10T12:00:00Z' })
    await spend(agent, { vendor: 'Spotify', amount: 9.99, date: '2026-03-10T12:00:00Z' })
    await spend(agent, { vendor: 'Spotify', amount: 9.99, date: '2026-04-08T12:00:00Z' })
    const res = await agent.get('/api/v1/subscriptions/detected')
    expect(res.status).toBe(200)
    const spotify = res.body.data.find((c) => c.vendor === 'Spotify')
    expect(spotify).toBeDefined()
    expect(spotify.billingCycle).toBe('monthly')
    expect(spotify.occurrenceCount).toBe(3)
  })

  it('does not flag a single one-off purchase as recurring', async () => {
    freezeTo('2026-04-10T12:00:00Z')
    const agent = await registerAndLogin('detect2@example.com')
    await spend(agent, { vendor: 'Local Cafe', amount: 12, date: '2026-04-01T12:00:00Z' })
    const res = await agent.get('/api/v1/subscriptions/detected')
    expect(res.body.data.find((c) => c.vendor === 'Local Cafe')).toBeUndefined()
  })

  it('does not flag two charges with an irregular gap (not monthly- or yearly-shaped)', async () => {
    freezeTo('2026-04-10T12:00:00Z')
    const agent = await registerAndLogin('detect3@example.com')
    await spend(agent, { vendor: 'Random Store', amount: 40, date: '2026-01-05T12:00:00Z' })
    await spend(agent, { vendor: 'Random Store', amount: 40, date: '2026-02-20T12:00:00Z' }) 
    const res = await agent.get('/api/v1/subscriptions/detected')
    expect(res.body.data.find((c) => c.vendor === 'Random Store')).toBeUndefined()
  })

  it('does not flag a vendor+amount pair that already has a tracked subscription', async () => {
    freezeTo('2026-04-10T12:00:00Z')
    const agent = await registerAndLogin('detect4@example.com')
    await agent.post('/api/v1/subscriptions').send({ name: 'Spotify', provider: 'Spotify', category: 'entertainment', amount: 9.99, billingCycle: 'monthly', nextBillingDate: '2026-05-10' })
    await spend(agent, { vendor: 'Spotify', amount: 9.99, date: '2026-02-10T12:00:00Z' })
    await spend(agent, { vendor: 'Spotify', amount: 9.99, date: '2026-03-10T12:00:00Z' })
    const res = await agent.get('/api/v1/subscriptions/detected')
    expect(res.body.data.find((c) => c.vendor === 'Spotify')).toBeUndefined()
  })

  it('does not flag a vendor that is already tracked as a bill', async () => {
    freezeTo('2026-04-10T12:00:00Z')
    const agent = await registerAndLogin('detect-bill@example.com')
    await agent.post('/api/v1/bills').send({ name: 'House rent', category: 'bills', amount: 22000, recurrence: 'monthly', dueDay: 3 })
    await spend(agent, { vendor: 'House rent', amount: 22000, date: '2026-02-03T12:00:00Z', category: 'bills' })
    await spend(agent, { vendor: 'house rent', amount: 22000, date: '2026-03-03T12:00:00Z', category: 'bills' })
    const res = await agent.get('/api/v1/subscriptions/detected')
    expect(res.body.data.find((c) => c.vendor.toLowerCase() === 'house rent')).toBeUndefined()
  })

  it('different amounts from the same vendor are not grouped together', async () => {
    freezeTo('2026-04-10T12:00:00Z')
    const agent = await registerAndLogin('detect5@example.com')
    await spend(agent, { vendor: 'Amazon', amount: 20, date: '2026-02-10T12:00:00Z' })
    await spend(agent, { vendor: 'Amazon', amount: 35, date: '2026-03-10T12:00:00Z' })
    const res = await agent.get('/api/v1/subscriptions/detected')
    expect(res.body.data.find((c) => c.vendor === 'Amazon')).toBeUndefined()
  })

  it('income and transfer transactions are never considered', async () => {
    freezeTo('2026-04-10T12:00:00Z')
    const agent = await registerAndLogin('detect6@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Employer', category: 'other', amount: 3000, type: 'income', date: '2026-02-10T12:00:00Z' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Employer', category: 'other', amount: 3000, type: 'income', date: '2026-03-10T12:00:00Z' })
    const res = await agent.get('/api/v1/subscriptions/detected')
    expect(res.body.data.find((c) => c.vendor === 'Employer')).toBeUndefined()
  })

  it('detects a yearly pattern and suggests the next billing date about a year after the last occurrence', async () => {
    freezeTo('2026-01-20T12:00:00Z')
    const agent = await registerAndLogin('detect7@example.com')
    await spend(agent, { vendor: 'Annual Club', amount: 120, date: '2025-01-15T12:00:00Z', category: 'other' })
    await spend(agent, { vendor: 'Annual Club', amount: 120, date: '2026-01-15T12:00:00Z', category: 'other' })
    const res = await agent.get('/api/v1/subscriptions/detected')
    const club = res.body.data.find((c) => c.vendor === 'Annual Club')
    expect(club).toBeDefined()
    expect(club.billingCycle).toBe('yearly')
    expect(club.suggestedNextBillingDate).toBe('2027-01-15')
  })
})

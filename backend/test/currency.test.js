import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

vi.mock('../src/lib/exchangeRates.js', async () => {
  const actual = await vi.importActual('../src/lib/exchangeRates.js')
  return {
    ...actual,
    fetchLatestRate: vi.fn(async (from, to) => {
      if (to === 'ZZZ') throw new actual.ExchangeRateProviderError('Unknown currency code: ZZZ', 422)
      return { rate: 123.45, asOf: '2026-09-16' }
    }),
  }
})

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

describe('GET /exchange-rates', () => {
  it('returns a rate for a valid currency pair', async () => {
    const agent = await registerAndLogin('fx1@example.com')
    const res = await agent.get('/api/v1/exchange-rates').query({ from: 'USD', to: 'BDT' })
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ rate: 123.45, asOf: '2026-09-16' })
  })

  it('rejects a malformed currency code before ever calling the provider', async () => {
    const agent = await registerAndLogin('fx2@example.com')
    const res = await agent.get('/api/v1/exchange-rates').query({ from: 'US', to: 'BDT' })
    expect(res.status).toBe(400)
  })

  it('surfaces a provider-reported unknown currency as a client error, not a fabricated rate', async () => {
    const agent = await registerAndLogin('fx3@example.com')
    const res = await agent.get('/api/v1/exchange-rates').query({ from: 'USD', to: 'ZZZ' })
    expect(res.status).toBe(422)
  })

  it('requires authentication', async () => {
    const res = await request(app).get('/api/v1/exchange-rates').query({ from: 'USD', to: 'BDT' })
    expect(res.status).toBe(401)
  })
})

describe('transaction original-currency fields', () => {
  it('round-trips a foreign-currency transaction without affecting the account-currency amount', async () => {
    const agent = await registerAndLogin('curr1@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id

    const res = await agent.post('/api/v1/spending-open').send({
      vendor: 'Foreign Purchase',
      category: 'shopping',
      amount: 500, 
      accountId,
      originalCurrency: 'USD',
      originalAmount: 4.5,
      exchangeRate: 111.11,
      rateDate: '2026-09-16',
      rateSource: 'automatic',
    })
    expect(res.status).toBe(201)
    expect(res.body.data.amount).toBe(500)
    expect(res.body.data.originalCurrency).toBe('USD')
    expect(res.body.data.originalAmount).toBe(4.5)
    expect(res.body.data.exchangeRate).toBe(111.11)
    expect(res.body.data.rateDate).toBe('2026-09-16')
    expect(res.body.data.rateSource).toBe('automatic')

    const list = await agent.get('/api/v1/accounts')
    expect(list.body.data.find((a) => a.id === accountId).balance).toBe(500) 

    const fetched = await agent.get('/api/v1/spending-open')
    const stored = fetched.body.data.find((t) => t.id === res.body.data.id)
    expect(stored.originalCurrency).toBe('USD')
    expect(stored.rateDate).toBe('2026-09-16') 
  })

  it('a plain-currency transaction has no original-currency fields at all', async () => {
    const agent = await registerAndLogin('curr2@example.com')
    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Local Purchase', category: 'food', amount: 20 })
    expect(res.body.data.originalCurrency).toBeUndefined()
    expect(res.body.data.rateDate).toBeUndefined()
  })

  it('rejects a partial original-currency group on create', async () => {
    const agent = await registerAndLogin('curr3@example.com')
    const res = await agent.post('/api/v1/spending-open').send({
      vendor: 'Bad Data',
      category: 'shopping',
      amount: 100,
      originalCurrency: 'USD',
    })
    expect(res.status).toBe(400)
  })

  it('rejects a partial original-currency group on update', async () => {
    const agent = await registerAndLogin('curr4@example.com')
    const create = await agent.post('/api/v1/spending-open').send({ vendor: 'Plain', category: 'food', amount: 10 })
    const res = await agent.put(`/api/v1/spending-open/${create.body.data.id}`).send({ exchangeRate: 100 })
    expect(res.status).toBe(400)
  })

  it('allows correcting the full original-currency group together on update', async () => {
    const agent = await registerAndLogin('curr5@example.com')
    const create = await agent.post('/api/v1/spending-open').send({
      vendor: 'Foreign',
      category: 'shopping',
      amount: 500,
      originalCurrency: 'USD',
      originalAmount: 4.5,
      exchangeRate: 111.11,
      rateDate: '2026-09-16',
      rateSource: 'manual',
    })
    const update = await agent.put(`/api/v1/spending-open/${create.body.data.id}`).send({
      originalCurrency: 'EUR',
      originalAmount: 4.1,
      exchangeRate: 122.0,
      rateDate: '2026-09-17',
      rateSource: 'automatic',
    })
    expect(update.status).toBe(200)
    expect(update.body.data.originalCurrency).toBe('EUR')
    expect(update.body.data.rateSource).toBe('automatic')
  })
})

describe('profile exchange-rate preference', () => {
  it('defaults to manual and can be updated to automatic', async () => {
    const agent = await registerAndLogin('pref1@example.com')
    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.preferences.exchangeRatePreference).toBe('manual')

    const update = await agent.put(`/api/v1/users/${me.body.data.user.id}`).send({ preferences: { exchangeRatePreference: 'automatic' } })
    expect(update.status).toBe(200)
    expect(update.body.data.user.preferences.exchangeRatePreference).toBe('automatic')

    const meAgain = await agent.get('/api/v1/auth/me')
    expect(meAgain.body.data.user.preferences.exchangeRatePreference).toBe('automatic')
  })
})

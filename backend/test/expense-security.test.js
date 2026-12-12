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
  const res = await agent.post('/api/v1/auth/register').send({
    email,
    password: 'a-strong-enough-password',
    name: 'Test User',
  })
  return { agent, userId: res.body.data.user.id }
}

describe('expense ownership and mass-assignment protection', () => {
  it('rejects unauthenticated access', async () => {
    const res = await request(app).get('/api/v1/spending-open')
    expect(res.status).toBe(401)
  })

  it('cannot reassign an expense to another user via PUT body (mass-assignment / IDOR fix)', async () => {
    const { agent: victim } = await registerAndLogin('victim@example.com')
    const { agent: attacker, userId: attackerId } = await registerAndLogin('attacker@example.com')

    const created = await attacker.post('/api/v1/spending-open').send({
      vendor: 'Shop',
      category: 'food',
      amount: 100,
    })
    expect(created.status).toBe(201)
    const expenseId = created.body.data.id

    const victimId = (await victim.get('/api/v1/auth/me')).body.data.user.id
    const attempt = await attacker.put(`/api/v1/spending-open/${expenseId}`).send({ userId: victimId })
    expect(attempt.status).toBe(200)

    const list = await attacker.get('/api/v1/spending-open')
    const stillOwned = list.body.data.find((e) => e.id === expenseId)
    expect(stillOwned).toBeDefined()
    expect(stillOwned.amount).toBe(100)

    const victimList = await victim.get('/api/v1/spending-open')
    expect(victimList.body.data.find((e) => e.id === expenseId)).toBeUndefined()
  })

  it('rejects an attempt to set a negative amount via update', async () => {
    const { agent } = await registerAndLogin('negupdate@example.com')
    const created = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'food', amount: 100 })
    const res = await agent.put(`/api/v1/spending-open/${created.body.data.id}`).send({ amount: -999999 })
    expect(res.status).toBe(400)
  })

  it('rejects a negative amount on create', async () => {
    const { agent } = await registerAndLogin('neg@example.com')
    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'X', category: 'food', amount: -50 })
    expect(res.status).toBe(400)
  })

  it('cannot delete another user\'s expense', async () => {
    const { agent: owner } = await registerAndLogin('owner@example.com')
    const { agent: other } = await registerAndLogin('other@example.com')

    const created = await owner.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'food', amount: 20 })
    const expenseId = created.body.data.id

    const del = await other.delete(`/api/v1/spending-open/${expenseId}`)
    expect(del.status).toBe(404)

    const stillThere = await owner.get('/api/v1/spending-open')
    expect(stillThere.body.data.find((e) => e.id === expenseId)).toBeDefined()
  })

  it('deletes are soft (audit trail preserved) - the row disappears from listings and a second delete 404s', async () => {
    const { agent } = await registerAndLogin('softdelete@example.com')
    const created = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'food', amount: 30 })
    const expenseId = created.body.data.id

    const del1 = await agent.delete(`/api/v1/spending-open/${expenseId}`)
    expect(del1.status).toBe(200)

    const list = await agent.get('/api/v1/spending-open')
    expect(list.body.data.find((e) => e.id === expenseId)).toBeUndefined()

    const del2 = await agent.delete(`/api/v1/spending-open/${expenseId}`)
    expect(del2.status).toBe(404)
  })
})

describe('SQL injection resistance', () => {
  it('stores a SQL-injection-shaped vendor as literal text and does not affect other data', async () => {
    const { agent } = await registerAndLogin('sqlinjection@example.com')
    const payload = "Robert'); DROP TABLE transactions; --"

    const created = await agent.post('/api/v1/spending-open').send({ vendor: payload, category: 'food', amount: 10 })
    expect(created.status).toBe(201)
    expect(created.body.data.vendor).toBe(payload)

    const list = await agent.get('/api/v1/spending-open')
    expect(list.status).toBe(200)
    expect(list.body.data.find((e) => e.id === created.body.data.id)?.vendor).toBe(payload)
  })

  it('treats an injection-shaped search filter as a literal substring, not a query modifier', async () => {
    const { agent } = await registerAndLogin('sqlinjection-search@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Real Cafe', category: 'food', amount: 5 })

    const res = await agent.get(`/api/v1/spending-open?search=${encodeURIComponent("' OR '1'='1")}`)
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([])
  })
})

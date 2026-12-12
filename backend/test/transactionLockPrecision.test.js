import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let app
let pool

beforeAll(async () => {
  app = await startTestEnv()
  ;({ pool } = await import('../src/config/postgres.js'))
})
afterAll(async () => {
  await stopTestEnv()
})
afterEach(async () => {
  await clearCollections()
})

// PGlite's now() is millisecond-only, so the tests alone never see what real Postgres does:
// updated_at carries microseconds, but a JS Date (and the JSON the browser sends back) cannot.
describe('optimistic lock on transaction edit', () => {
  it('accepts the updatedAt the client was given even when Postgres stored microseconds', async () => {
    const agent = request.agent(app)
    await agent.post('/api/v1/auth/register').send({ email: 'lock@example.com', password: 'Password1!', name: 'Lock' })
    const created = await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 100 })
    expect(created.status).toBe(201)
    const id = created.body.data.id

    await pool.query(`update public.transactions set updated_at = '2026-10-30 12:00:00.123456+00' where id = $1`, [id])
    const seen = (await agent.get('/api/v1/spending-open')).body.data.find((e) => e.id === id)
    expect(seen.updatedAt).toBe('2026-10-30T12:00:00.123Z')

    const edit = await agent.put(`/api/v1/spending-open/${id}`).send({ amount: 150, expectedUpdatedAt: seen.updatedAt })
    expect(edit.status).toBe(200)
    expect(edit.body.data.amount).toBe(150)
  })

  it('still rejects a stale updatedAt with a 409', async () => {
    const agent = request.agent(app)
    await agent.post('/api/v1/auth/register').send({ email: 'stale@example.com', password: 'Password1!', name: 'Stale' })
    const created = await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 100 })
    const id = created.body.data.id

    const edit = await agent.put(`/api/v1/spending-open/${id}`).send({ amount: 150, expectedUpdatedAt: '2020-01-01T00:00:00.000Z' })
    expect(edit.status).toBe(409)
  })
})

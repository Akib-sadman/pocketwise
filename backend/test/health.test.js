import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv } from './setup.js'

let app
let postgres

beforeAll(async () => {
  app = await startTestEnv()
  postgres = await import('../src/config/postgres.js')
})

afterAll(async () => {
  await stopTestEnv()
})

describe('health probe', () => {
  it('reports healthy when the database answers', async () => {
    const res = await request(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true, dbConnected: true })
  })

  it('gives up on a database that hangs instead of waiting for it', async () => {
    const started = Date.now()
    const healthy = await postgres.probeWithTimeout(() => new Promise(() => {}), 50)
    expect(healthy).toBe(false)
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('treats a failing query as unhealthy', async () => {
    expect(await postgres.probeWithTimeout(() => Promise.reject(new Error('connection refused')), 50)).toBe(false)
  })

  it('treats a query that answers in time as healthy', async () => {
    expect(await postgres.probeWithTimeout(() => Promise.resolve({ rows: [] }), 50)).toBe(true)
  })

  it('puts a statement timeout on every authenticated request transaction', async () => {
    const client = await postgres.beginRequestDbContext('00000000-0000-0000-0000-000000000001')
    try {
      const { rows } = await client.query("select current_setting('statement_timeout') as v")
      expect(rows[0].v).toMatch(/^(30000ms|30s)$/)
    } finally {
      await client.query('ROLLBACK')
      client.release()
    }
  })
})

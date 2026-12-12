import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let app
let logger

beforeAll(async () => {
  app = await startTestEnv()
  ;({ logger } = await import('../src/lib/logger.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await clearCollections()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

const event = (outcome, extra = {}) => ({
  at: '2026-12-02T10:00:00.000Z',
  entity: 'transaction',
  entityId: 'srv-1',
  localId: 'tmp-1',
  outcome,
  detail: 'edit',
  ...extra,
})

describe('POST /api/v1/sync-events', () => {
  it('needs a signed-in user', async () => {
    const res = await request(app).post('/api/v1/sync-events').send({ events: [event('pushed')] })
    expect(res.status).toBe(401)
  })

  it('accepts a batch, logs conflicts and drops one per line, and only counts routine pushes', async () => {
    const { agent, userId } = await registerAndLogin('sync1@example.com')
    const info = vi.spyOn(logger, 'info')

    const res = await agent
      .post('/api/v1/sync-events')
      .send({ events: [event('pushed'), event('pushed'), event('server_won'), event('dropped', { entityId: null })] })

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ accepted: 4 })
    const lines = info.mock.calls.filter(([msg]) => msg === 'sync_event').map(([, data]) => data)
    expect(lines.map((l) => l.outcome)).toEqual(['server_won', 'dropped'])
    expect(lines.every((l) => l.userId === userId)).toBe(true)
    const report = info.mock.calls.find(([msg]) => msg === 'sync_report')[1]
    expect(report.counts).toEqual({ pushed: 2, server_won: 1, dropped: 1 })
  })

  it('rejects more than 100 events, an unknown outcome, or an over-long detail', async () => {
    const { agent } = await registerAndLogin('sync2@example.com')
    const tooMany = Array.from({ length: 101 }, () => event('pushed'))
    expect((await agent.post('/api/v1/sync-events').send({ events: tooMany })).status).toBe(400)
    expect((await agent.post('/api/v1/sync-events').send({ events: [event('maybe')] })).status).toBe(400)
    expect((await agent.post('/api/v1/sync-events').send({ events: [event('error', { detail: 'x'.repeat(501) })] })).status).toBe(400)
    expect((await agent.post('/api/v1/sync-events').send({ events: [] })).status).toBe(400)
  })
})

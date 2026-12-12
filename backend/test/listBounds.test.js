import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv } from './setup.js'

let app
let pool

beforeAll(async () => {
  app = await startTestEnv()
  ;({ pool } = await import('../src/config/postgres.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

describe('list endpoints stay bounded', () => {
  it('returns only the newest AI conversations once there are very many', async () => {
    const { agent, userId } = await registerAndLogin('many-chats@example.com')
    await pool.query(
      `insert into public.ai_conversations (user_id, title, updated_at)
       select $1, 'chat ' || n, now() - make_interval(secs => n) from generate_series(1, 250) n`,
      [userId]
    )
    const res = await agent.get('/api/v1/ai/conversations')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(200)
    expect(res.body.data[0].title).toBe('chat 1')
  })

  it('returns only the newest proactive alerts once there are very many', async () => {
    const { agent, userId } = await registerAndLogin('many-alerts@example.com')
    await pool.query(
      `insert into public.proactive_alerts (user_id, type, severity, subject_id, dedupe_key, title, summary, status, created_at)
       select $1, 'overspending', 'info', 's' || n, 'overspending:s' || n, 'Alert ' || n, 'x', 'resolved', now() - make_interval(secs => n)
       from generate_series(1, 520) n`,
      [userId]
    )
    const res = await agent.get('/api/v1/proactive-alerts')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(500)
    expect(res.body.data[0].title).toBe('Alert 1')
  })
})

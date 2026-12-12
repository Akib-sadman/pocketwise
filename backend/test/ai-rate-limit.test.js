import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import request from 'supertest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')

vi.mock('../src/lib/groqClient.js', async () => {
  const actual = await vi.importActual('../src/lib/groqClient.js')
  return { ...actual, createChatCompletion: vi.fn().mockResolvedValue({ content: 'ok', tool_calls: [] }) }
})

let app

beforeAll(async () => {
  process.env.JWT_SECRET = 'test_only_secret_do_not_use_in_real_env_1234567890'
  process.env.TOTP_ENCRYPTION_KEY = '10efe676f74b82be509d382d665ed73fcb3215c7aaea6fb674939bc723df9703'
  process.env.NODE_ENV = 'test'
  process.env.FRONTEND_ORIGIN = 'http://localhost:3000'
  process.env.USE_PGLITE = 'true'
  delete process.env.AI_CHAT_RATE_LIMIT

  const { createApp } = await import('../src/app.js')
  const { pool } = await import('../src/config/postgres.js')
  app = createApp()

  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    await pool.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
  }
}, 60000)

afterAll(async () => {
  const { pool } = await import('../src/config/postgres.js')
  await pool.end()
})

describe('AI chat rate limiting', () => {
  it('eventually throttles repeated messages from the same authenticated user (real default: 30/15min)', async () => {
    const agent = request.agent(app)
    await agent.post('/api/v1/auth/register').send({ email: 'aiflood@example.com', password: 'a-strong-enough-password', name: 'Flood' })
    const conv = await agent.post('/api/v1/ai/conversations')

    let sawTooMany = false
    for (let i = 0; i < 35; i++) {
      const res = await agent.post(`/api/v1/ai/conversations/${conv.body.data.id}/messages`).send({ message: `msg ${i}` })
      if (res.status === 429) {
        sawTooMany = true
        break
      }
    }
    expect(sawTooMany).toBe(true)
  })
})

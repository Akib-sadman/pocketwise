import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')

let app

beforeAll(async () => {
  process.env.JWT_SECRET = 'test_only_secret_do_not_use_in_real_env_1234567890'
  process.env.TOTP_ENCRYPTION_KEY = '10efe676f74b82be509d382d665ed73fcb3215c7aaea6fb674939bc723df9703'
  process.env.NODE_ENV = 'test'
  process.env.FRONTEND_ORIGIN = 'http://localhost:3000'
  process.env.USE_PGLITE = 'true'
  delete process.env.EXPORT_RATE_LIMIT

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

describe('export rate limiting', () => {
  it('eventually throttles repeated export requests from the same authenticated user (real default: 20/15min)', async () => {
    const agent = request.agent(app)
    await agent.post('/api/v1/auth/register').send({ email: 'exportflood@example.com', password: 'a-strong-enough-password', name: 'Flood' })

    let sawTooMany = false
    for (let i = 0; i < 25; i++) {
      const res = await agent.get('/api/v1/export/transactions?format=csv')
      if (res.status === 429) {
        sawTooMany = true
        break
      }
    }
    expect(sawTooMany).toBe(true)
  })
})

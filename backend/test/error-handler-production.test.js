import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')

let app
let authCookie

beforeAll(async () => {
  process.env.JWT_SECRET = 'test_only_secret_do_not_use_in_real_env_1234567890'
  process.env.TOTP_ENCRYPTION_KEY = '10efe676f74b82be509d382d665ed73fcb3215c7aaea6fb674939bc723df9703'
  process.env.NODE_ENV = 'production'
  process.env.FRONTEND_ORIGIN = 'http://localhost:3000'
  process.env.USE_PGLITE = 'true'

  const { createApp } = await import('../src/app.js')
  const { pool } = await import('../src/config/postgres.js')
  app = createApp()

  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    await pool.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
  }

  const registerRes = await request(app).post('/api/v1/auth/register').send({
    email: 'prod@example.com',
    password: 'a-strong-enough-password',
    name: 'Prod User',
  })
  const token = jwt.sign({ tv: 0 }, process.env.JWT_SECRET, { subject: registerRes.body.data.user.id, expiresIn: '1d' })
  authCookie = `token=${token}`
}, 60000)

afterAll(async () => {
  const { pool } = await import('../src/config/postgres.js')
  await pool.end()
})

describe('global error handler in production mode', () => {
  it('reclassifies a malformed-uuid Postgres error as 400, not 500, with no stack/message leak', async () => {
    const res = await request(app)
      .put('/api/v1/spending-open/not-a-valid-uuid')
      .set('Cookie', authCookie)
      .send({ amount: 10 })
    expect(res.status).toBe(400)
    expect(res.body.error.details).toBeUndefined()
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\(.*:\d+:\d+\)/) 
    expect(JSON.stringify(res.body)).not.toContain('invalid input syntax')
  })

  it('never leaks a stack trace or raw error message for a genuine 500', async () => {
    const { errorHandler } = await import('../src/middleware/errorHandler.js')
    const err = new Error('some internal implementation detail leaked here')
    const req = { requestId: 'test-request-id', method: 'GET', originalUrl: '/api/whatever' }
    let statusCode
    let jsonBody
    const res = {
      status(code) {
        statusCode = code
        return this
      },
      json(body) {
        jsonBody = body
        return this
      },
    }

    errorHandler(err, req, res, () => {})

    expect(statusCode).toBe(500)
    expect(jsonBody.error.message).toBe('Internal server error')
    expect(jsonBody.error.details).toBeUndefined()
    expect(JSON.stringify(jsonBody)).not.toContain('some internal implementation detail')
  })
})

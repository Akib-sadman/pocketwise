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

describe('POST /api/auth/register', () => {
  it('rejects a weak/short password instead of accepting it', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'weak@example.com',
      password: '123',
      name: 'Weak Pw',
    })
    expect(res.status).toBe(400)
  })

  it('rejects a NoSQL-operator email payload instead of treating it as a query filter', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: { $gt: '' },
      password: 'a-strong-enough-password',
      name: 'Attacker',
    })
    expect(res.status).toBe(400)
  })

  it('registers a valid user and sets an auth cookie', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'real@example.com',
      password: 'a-strong-enough-password',
      name: 'Real User',
    })
    expect(res.status).toBe(201)
    expect(res.body.data.user.email).toBe('real@example.com')
    expect(res.body.data.user.passwordHash).toBeUndefined()
    expect(res.headers['set-cookie']?.[0]).toMatch(/token=/)
  })

  it('returns the raw token in the body only for a caller that asks for it, and it works as a Bearer token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Client-Platform', 'mobile')
      .send({
        email: 'bearer@example.com',
        password: 'a-strong-enough-password',
        name: 'Bearer User',
      })
    expect(typeof res.body.data.token).toBe('string')
    expect(res.body.data.token.length).toBeGreaterThan(10)

    const meRes = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.data.token}`)
    expect(meRes.status).toBe(200)
    expect(meRes.body.data.user.email).toBe('bearer@example.com')
  })

  it('omits the token from the body for a normal (non-mobile) caller', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'webonly@example.com',
      password: 'a-strong-enough-password',
      name: 'Web User',
    })
    expect(res.body.data.token).toBeUndefined()
  })

  it('does not reveal via a distinct status/message that an email is already registered', async () => {
    await request(app).post('/api/v1/auth/register').send({
      email: 'dup@example.com',
      password: 'a-strong-enough-password',
      name: 'First',
    })
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'dup@example.com',
      password: 'a-different-password',
      name: 'Second',
    })
    expect(res.status).toBe(400)
    expect(res.body.error.message.toLowerCase()).not.toContain('already')
  })
})

describe('POST /api/auth/login', () => {
  it('rejects a NoSQL-operator email payload', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: { $ne: null },
      password: 'anything',
    })
    expect(res.status).toBe(400)
  })

  it('logs in with correct credentials and /me reflects the session', async () => {
    const agent = request.agent(app)
    await agent.post('/api/v1/auth/register').send({
      email: 'login@example.com',
      password: 'a-strong-enough-password',
      name: 'Login User',
    })
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .set('X-Client-Platform', 'mobile')
      .send({
        email: 'login@example.com',
        password: 'a-strong-enough-password',
      })
    expect(loginRes.status).toBe(200)
    expect(typeof loginRes.body.data.token).toBe('string')

    const meRes = await agent.get('/api/v1/auth/me')
    expect(meRes.status).toBe(200)
    expect(meRes.body.data.user.email).toBe('login@example.com')
  })

  it('returns 401 for a nonexistent user without leaking which check failed', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@example.com',
      password: 'whatever123',
    })
    expect(res.status).toBe(401)
  })
})

describe('GET /api/auth/me', () => {
  it('returns 401 with no session cookie', async () => {
    const res = await request(app).get('/api/v1/auth/me')
    expect(res.status).toBe(401)
  })

  it('rejects an expired token even though it is otherwise perfectly valid', async () => {
    const jwt = (await import('jsonwebtoken')).default
    const agent = request.agent(app)
    const registerRes = await agent.post('/api/v1/auth/register').send({
      email: 'expiredtoken@example.com',
      password: 'a-strong-enough-password',
      name: 'Expired Token User',
    })
    const expiredToken = jwt.sign(
      { tv: 0 },
      process.env.JWT_SECRET,
      { subject: registerRes.body.data.user.id, expiresIn: '-1s' }
    )
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `token=${expiredToken}`)
    expect(res.status).toBe(401)
  })
})


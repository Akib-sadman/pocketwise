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

const register = (origin) => {
  const r = request(app).post('/api/v1/auth/register')
  if (origin) r.set('Origin', origin)
  return r.send({ email: `csrf${Math.random().toString(36).slice(2)}@example.com`, password: 'a-strong-enough-password', name: 'T' })
}

describe('cross-site state-changing requests', () => {
  it('refuses a POST whose Origin is a foreign site', async () => {
    const res = await register('https://evil.example')
    expect(res.status).toBe(403)
  })

  it('refuses an opaque "null" origin', async () => {
    expect((await register('null')).status).toBe(403)
  })

  it('allows the configured frontend origin', async () => {
    expect((await register('http://localhost:3000')).status).toBe(201)
  })

  it('allows requests with no Origin header (native app, curl)', async () => {
    expect((await register()).status).toBe(201)
  })

  it('allows the frontend reaching us through its own rewrite (Origin matches x-forwarded-host)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', 'https://app.example.com')
      .set('X-Forwarded-Host', 'app.example.com')
      .send({ email: 'viarewrite@example.com', password: 'a-strong-enough-password', name: 'T' })
    expect(res.status).toBe(201)
  })

  it('never blocks reads, whatever the Origin', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example')
    expect([200, 503]).toContain(res.status)
  })
})

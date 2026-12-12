import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com'

let app

beforeAll(async () => {
  app = await startTestEnv()
})
afterAll(async () => {
  await stopTestEnv()
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await clearCollections()
})

function stubGoogle(claims, ok = true) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => claims })))
}
const goodClaims = {
  iss: 'https://accounts.google.com',
  aud: 'test-client-id.apps.googleusercontent.com',
  email: 'Gina@Example.com',
  email_verified: 'true',
  name: 'Gina Google',
}
const signIn = () => request(app).post('/api/v1/auth/google').send({ credential: 'fake-id-token' })

describe('POST /api/v1/auth/google', () => {
  it('creates a verified account on first sign-in and sets the auth cookie', async () => {
    stubGoogle(goodClaims)
    const res = await signIn()
    expect(res.status).toBe(200)
    expect(res.body.data.user.email).toBe('gina@example.com')
    expect(res.body.data.user.emailVerified).toBe(true)
    expect(res.headers['set-cookie']?.[0]).toMatch(/token=/)
  })

  it('signs in to the existing account on a second sign-in instead of creating a duplicate', async () => {
    stubGoogle(goodClaims)
    const first = await signIn()
    const second = await signIn()
    expect(second.status).toBe(200)
    expect(second.body.data.user.id).toBe(first.body.data.user.id)
  })

  it('rejects a token issued for a different Google client', async () => {
    stubGoogle({ ...goodClaims, aud: 'someone-elses-client' })
    expect((await signIn()).status).toBe(401)
  })

  it('rejects an unverified Google email', async () => {
    stubGoogle({ ...goodClaims, email_verified: 'false' })
    expect((await signIn()).status).toBe(401)
  })

  it('rejects a token Google itself refuses', async () => {
    stubGoogle({ error: 'invalid_token' }, false)
    expect((await signIn()).status).toBe(401)
  })
})

describe('POST /api/v1/auth/google onto an unverified password account', () => {
  it('invalidates the registrant\'s password and session so they cannot keep the account', async () => {
    const attacker = request.agent(app)
    const reg = await attacker
      .post('/api/v1/auth/register')
      .send({ email: 'gina@example.com', password: 'AttackerPass1!', name: 'Mallory' })
    expect(reg.status).toBe(201)
    expect((await attacker.get('/api/v1/auth/me')).status).toBe(200)

    stubGoogle(goodClaims)
    const victim = await signIn()
    expect(victim.status).toBe(200)
    expect(victim.body.data.user.emailVerified).toBe(true)

    expect((await attacker.get('/api/v1/auth/me')).status).toBe(401)
    const relogin = await request(app).post('/api/v1/auth/login').send({ email: 'gina@example.com', password: 'AttackerPass1!' })
    expect(relogin.status).toBe(401)
  })
})

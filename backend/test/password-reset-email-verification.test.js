import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'
import { sendEmail } from '../src/lib/emailClient.js'

let app

beforeAll(async () => {
  app = await startTestEnv()
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
  vi.clearAllMocks()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

function extractToken(mockCall) {
  const text = mockCall[0].text
  const match = text.match(/token=([a-f0-9]+)/)
  return match?.[1]
}

describe('POST /api/v1/auth/forgot-password', () => {
  it('responds identically whether or not the email exists (no enumeration)', async () => {
    const known = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody-knows@example.com' })
    await registerAndLogin('resetflow1@example.com')
    const unknown = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'resetflow1@example.com' })
    expect(known.status).toBe(unknown.status)
    expect(known.body.data.message).toBe(unknown.body.data.message)
  })

  it('sends a real reset email only when the account exists', async () => {
    await registerAndLogin('resetflow2@example.com')
    vi.mocked(sendEmail).mockClear() 
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'resetflow2@example.com' })
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'resetflow2@example.com', subject: expect.stringContaining('Reset') }))

    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody-real@example.com' })
    expect(sendEmail).toHaveBeenCalledTimes(1) 
  })
})

describe('POST /api/v1/auth/reset-password', () => {
  it('resets the password with a valid token, and the new password works to log in', async () => {
    await registerAndLogin('resetflow3@example.com')
    vi.mocked(sendEmail).mockClear()
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'resetflow3@example.com' })
    const token = extractToken(vi.mocked(sendEmail).mock.calls[0])
    expect(token).toBeTruthy()

    const reset = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'a-brand-new-password' })
    expect(reset.status).toBe(200)

    const loginOld = await request(app).post('/api/v1/auth/login').send({ email: 'resetflow3@example.com', password: 'a-strong-enough-password' })
    expect(loginOld.status).toBe(401)
    const loginNew = await request(app).post('/api/v1/auth/login').send({ email: 'resetflow3@example.com', password: 'a-brand-new-password' })
    expect(loginNew.status).toBe(200)
  })

  it('revokes every existing session on reset (bumps token_version)', async () => {
    const agent = await registerAndLogin('resetflow4@example.com')
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200)

    vi.mocked(sendEmail).mockClear()
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'resetflow4@example.com' })
    const token = extractToken(vi.mocked(sendEmail).mock.calls[0])
    await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'a-brand-new-password' })

    expect((await agent.get('/api/v1/auth/me')).status).toBe(401)
  })

  it('rejects an invalid token', async () => {
    const res = await request(app).post('/api/v1/auth/reset-password').send({ token: 'not-a-real-token', newPassword: 'a-brand-new-password' })
    expect(res.status).toBe(400)
  })

  it('rejects reusing an already-consumed token (single-use)', async () => {
    await registerAndLogin('resetflow5@example.com')
    vi.mocked(sendEmail).mockClear()
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'resetflow5@example.com' })
    const token = extractToken(vi.mocked(sendEmail).mock.calls[0])

    const first = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'first-new-password' })
    expect(first.status).toBe(200)
    const second = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'second-new-password' })
    expect(second.status).toBe(400)
  })
})

describe('email verification', () => {
  it('a new registration sends a verification email, and the account starts unverified', async () => {
    vi.mocked(sendEmail).mockClear()
    const agent = await registerAndLogin('verifyflow1@example.com')
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'verifyflow1@example.com', subject: expect.stringContaining('Verify') }))
    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.emailVerified).toBe(false)
  })

  it('POST /auth/verify-email marks the account verified with a valid token', async () => {
    vi.mocked(sendEmail).mockClear()
    const agent = await registerAndLogin('verifyflow2@example.com')
    const token = extractToken(vi.mocked(sendEmail).mock.calls[0])

    const verify = await request(app).post('/api/v1/auth/verify-email').send({ token })
    expect(verify.status).toBe(200)
    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.emailVerified).toBe(true)
  })

  it('rejects an invalid verification token', async () => {
    const res = await request(app).post('/api/v1/auth/verify-email').send({ token: 'not-a-real-token' })
    expect(res.status).toBe(400)
  })

  it('a password-reset token cannot be used to verify email (purpose is enforced)', async () => {
    await registerAndLogin('verifyflow3@example.com')
    vi.mocked(sendEmail).mockClear()
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'verifyflow3@example.com' })
    const resetToken = extractToken(vi.mocked(sendEmail).mock.calls[0])

    const res = await request(app).post('/api/v1/auth/verify-email').send({ token: resetToken })
    expect(res.status).toBe(400)
  })

  it('POST /auth/resend-verification sends a fresh email, but only while unverified', async () => {
    vi.mocked(sendEmail).mockClear()
    const agent = await registerAndLogin('verifyflow4@example.com')
    vi.mocked(sendEmail).mockClear()

    const resend = await agent.post('/api/v1/auth/resend-verification')
    expect(resend.status).toBe(200)
    expect(sendEmail).toHaveBeenCalledTimes(1)

    const token = extractToken(vi.mocked(sendEmail).mock.calls[0])
    await request(app).post('/api/v1/auth/verify-email').send({ token })

    const resendAgain = await agent.post('/api/v1/auth/resend-verification')
    expect(resendAgain.status).toBe(400)
  })

  it('resend-verification requires authentication', async () => {
    const res = await request(app).post('/api/v1/auth/resend-verification')
    expect(res.status).toBe(401)
  })
})

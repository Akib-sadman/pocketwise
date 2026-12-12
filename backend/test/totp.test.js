import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import { generate } from 'otplib'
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

async function registerAndLogin(email) {
  const agent = request.agent(app)
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

async function setUpAndEnable(agent, userId) {
  const setup = await agent.post(`/api/v1/users/${userId}/2fa/setup`)
  const code = await generate({ secret: setup.body.data.secret })
  const enableRes = await agent.post(`/api/v1/users/${userId}/2fa/enable`).send({ code })
  return { setup, enableRes, secret: setup.body.data.secret, recoveryCodes: setup.body.data.recoveryCodes }
}

describe('2FA setup and enable', () => {
  it('refuses to re-run setup while 2FA is on, so a stolen session cannot swap in its own authenticator', async () => {
    const { agent, userId } = await registerAndLogin('resetup@example.com')
    const { enableRes } = await setUpAndEnable(agent, userId)
    expect(enableRes.status).toBe(200)

    const again = await agent.post(`/api/v1/users/${userId}/2fa/setup`)
    expect(again.status).toBe(400)

    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.twoFactorEnabled).toBe(true)
  })

  it('rejects setup/enable/disable for another user (IDOR)', async () => {
    const { agent: attacker } = await registerAndLogin('totp-attacker@example.com')
    const { userId: victimId } = await registerAndLogin('totp-victim@example.com')
    expect((await attacker.post(`/api/v1/users/${victimId}/2fa/setup`)).status).toBe(403)
    expect((await attacker.post(`/api/v1/users/${victimId}/2fa/enable`).send({ code: '123456' })).status).toBe(403)
    expect((await attacker.post(`/api/v1/users/${victimId}/2fa/disable`).send({ password: 'x', code: '123456' })).status).toBe(403)
  })

  it('setup returns a secret, QR code, and recovery codes, but does not enable 2FA yet', async () => {
    const { agent, userId } = await registerAndLogin('totp-setup@example.com')
    const res = await agent.post(`/api/v1/users/${userId}/2fa/setup`)
    expect(res.status).toBe(200)
    expect(res.body.data.secret).toBeTruthy()
    expect(res.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/)
    expect(res.body.data.recoveryCodes).toHaveLength(10)

    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.twoFactorEnabled).toBe(false)
  })

  it('rejects enabling with a wrong code, leaving 2FA disabled', async () => {
    const { agent, userId } = await registerAndLogin('totp-wrongcode@example.com')
    await agent.post(`/api/v1/users/${userId}/2fa/setup`)
    const res = await agent.post(`/api/v1/users/${userId}/2fa/enable`).send({ code: '000000' })
    expect(res.status).toBe(401)

    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.twoFactorEnabled).toBe(false)
  })

  it('enables 2FA with a real, correctly-generated TOTP code', async () => {
    const { agent, userId } = await registerAndLogin('totp-enable@example.com')
    const { enableRes } = await setUpAndEnable(agent, userId)
    expect(enableRes.status).toBe(200)

    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.twoFactorEnabled).toBe(true)
  })
})

describe('login with 2FA enabled', () => {
  it('login returns a challenge instead of a session when 2FA is enabled, and does not grant access', async () => {
    const email = 'totp-login@example.com'
    const { agent, userId } = await registerAndLogin(email)
    await setUpAndEnable(agent, userId)

    const freshAgent = request.agent(app)
    const loginRes = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    expect(loginRes.status).toBe(200)
    expect(loginRes.body.data.requiresTwoFactor).toBe(true)
    expect(loginRes.body.data.challengeToken).toBeTruthy()
    expect(loginRes.body.data.user).toBeUndefined()

    const me = await freshAgent.get('/api/v1/auth/me')
    expect(me.status).toBe(401)
  })

  it('a raw challenge token cannot be used as a session token against a normal authenticated route', async () => {
    const email = 'totp-challenge-misuse@example.com'
    const { agent, userId } = await registerAndLogin(email)
    await setUpAndEnable(agent, userId)

    const freshAgent = request.agent(app)
    const loginRes = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    const { challengeToken } = loginRes.body.data

    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${challengeToken}`)
    expect(res.status).toBe(401)
  })

  it('completes login with a valid TOTP code', async () => {
    const email = 'totp-complete@example.com'
    const { agent, userId } = await registerAndLogin(email)
    const { secret } = await setUpAndEnable(agent, userId)

    const freshAgent = request.agent(app)
    const loginRes = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    const code = await generate({ secret })
    const verifyRes = await freshAgent.post('/api/v1/auth/login/2fa').send({ challengeToken: loginRes.body.data.challengeToken, code })
    expect(verifyRes.status).toBe(200)
    expect(verifyRes.body.data.user.email).toBe(email)

    const me = await freshAgent.get('/api/v1/auth/me')
    expect(me.status).toBe(200)
  })

  it('rejects completing login with a wrong TOTP code', async () => {
    const email = 'totp-complete-wrong@example.com'
    const { agent, userId } = await registerAndLogin(email)
    await setUpAndEnable(agent, userId)

    const freshAgent = request.agent(app)
    const loginRes = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    const verifyRes = await freshAgent
      .post('/api/v1/auth/login/2fa')
      .send({ challengeToken: loginRes.body.data.challengeToken, code: '000000' })
    expect(verifyRes.status).toBe(401)
  })

  it('completes login with a recovery code, which is then single-use', async () => {
    const email = 'totp-recovery@example.com'
    const { agent, userId } = await registerAndLogin(email)
    const { recoveryCodes } = await setUpAndEnable(agent, userId)
    const recoveryCode = recoveryCodes[0]

    const freshAgent = request.agent(app)
    const loginRes = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    const verifyRes = await freshAgent
      .post('/api/v1/auth/login/2fa')
      .send({ challengeToken: loginRes.body.data.challengeToken, code: recoveryCode })
    expect(verifyRes.status).toBe(200)

    const secondAgent = request.agent(app)
    const secondLogin = await secondAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    const secondVerify = await secondAgent
      .post('/api/v1/auth/login/2fa')
      .send({ challengeToken: secondLogin.body.data.challengeToken, code: recoveryCode })
    expect(secondVerify.status).toBe(401)
  })
})

describe('regenerating recovery codes', () => {
  it('rejects regeneration for another user (IDOR)', async () => {
    const { agent: attacker } = await registerAndLogin('totp-recovery-attacker@example.com')
    const { userId: victimId } = await registerAndLogin('totp-recovery-victim@example.com')
    const res = await attacker.post(`/api/v1/users/${victimId}/2fa/recovery-codes/regenerate`).send({ password: 'x', code: '123456' })
    expect(res.status).toBe(403)
  })

  it('rejects regeneration when 2FA is not enabled', async () => {
    const { agent, userId } = await registerAndLogin('totp-recovery-not-enabled@example.com')
    const res = await agent
      .post(`/api/v1/users/${userId}/2fa/recovery-codes/regenerate`)
      .send({ password: 'a-strong-enough-password', code: '000000' })
    expect(res.status).toBe(400)
  })

  it('requires the correct password and a valid code', async () => {
    const { agent, userId } = await registerAndLogin('totp-recovery-regen@example.com')
    await setUpAndEnable(agent, userId)

    const wrongPassword = await agent
      .post(`/api/v1/users/${userId}/2fa/recovery-codes/regenerate`)
      .send({ password: 'nope', code: '000000' })
    expect(wrongPassword.status).toBe(401)

    const wrongCode = await agent
      .post(`/api/v1/users/${userId}/2fa/recovery-codes/regenerate`)
      .send({ password: 'a-strong-enough-password', code: '000000' })
    expect(wrongCode.status).toBe(401)
  })

  it('issues 10 fresh codes and invalidates every old one', async () => {
    const email = 'totp-recovery-fresh@example.com'
    const { agent, userId } = await registerAndLogin(email)
    const { secret, recoveryCodes: oldCodes } = await setUpAndEnable(agent, userId)

    const code = await generate({ secret })
    const res = await agent
      .post(`/api/v1/users/${userId}/2fa/recovery-codes/regenerate`)
      .send({ password: 'a-strong-enough-password', code })
    expect(res.status).toBe(200)
    expect(res.body.data.recoveryCodes).toHaveLength(10)
    expect(res.body.data.recoveryCodes).not.toEqual(oldCodes)

    const freshAgent = request.agent(app)
    const loginRes = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    const oldCodeVerify = await freshAgent
      .post('/api/v1/auth/login/2fa')
      .send({ challengeToken: loginRes.body.data.challengeToken, code: oldCodes[0] })
    expect(oldCodeVerify.status).toBe(401)

    const secondLogin = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    const newCodeVerify = await freshAgent
      .post('/api/v1/auth/login/2fa')
      .send({ challengeToken: secondLogin.body.data.challengeToken, code: res.body.data.recoveryCodes[0] })
    expect(newCodeVerify.status).toBe(200)
  })
})

describe('disabling 2FA', () => {
  it('requires the correct password and a valid code', async () => {
    const { agent, userId } = await registerAndLogin('totp-disable@example.com')
    const { secret } = await setUpAndEnable(agent, userId)

    const wrongPassword = await agent.post(`/api/v1/users/${userId}/2fa/disable`).send({ password: 'nope', code: '000000' })
    expect(wrongPassword.status).toBe(401)

    const code = await generate({ secret })
    const res = await agent.post(`/api/v1/users/${userId}/2fa/disable`).send({ password: 'a-strong-enough-password', code })
    expect(res.status).toBe(200)

    const me = await agent.get('/api/v1/auth/me')
    expect(me.body.data.user.twoFactorEnabled).toBe(false)
  })

  it('login no longer requires a challenge after disabling', async () => {
    const email = 'totp-disable-login@example.com'
    const { agent, userId } = await registerAndLogin(email)
    const { secret } = await setUpAndEnable(agent, userId)
    const code = await generate({ secret })
    await agent.post(`/api/v1/users/${userId}/2fa/disable`).send({ password: 'a-strong-enough-password', code })

    const freshAgent = request.agent(app)
    const loginRes = await freshAgent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    expect(loginRes.body.data.requiresTwoFactor).toBeUndefined()
    expect(loginRes.body.data.user.email).toBe(email)
  })
})

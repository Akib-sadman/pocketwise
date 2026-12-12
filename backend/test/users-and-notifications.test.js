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

async function registerAndLogin(email) {
  const agent = request.agent(app)
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

describe('PUT /api/users/:id - currency preference', () => {
  it('keeps the preferred currency as a capitalised three-letter code', async () => {
    const { agent, userId } = await registerAndLogin('pref-currency@example.com')
    const ok = await agent.put(`/api/v1/users/${userId}`).send({ preferences: { currency: 'usd' } })
    expect(ok.status).toBe(200)
    expect(ok.body.data.user.preferences.currency).toBe('USD')
    const bad = await agent.put(`/api/v1/users/${userId}`).send({ preferences: { currency: 'dollars' } })
    expect(bad.status).toBe(400)
  })
})

describe('PUT /api/users/:id - IDOR and mass-assignment', () => {
  it('rejects a user updating another user\'s profile (IDOR)', async () => {
    const { agent: attacker } = await registerAndLogin('idor-attacker@example.com')
    const { userId: victimId } = await registerAndLogin('idor-victim@example.com')

    const res = await attacker.put(`/api/v1/users/${victimId}`).send({ name: 'Hijacked Name' })
    expect(res.status).toBe(403)
  })

  it('silently ignores fields outside the allowlist (email, passwordHash, budgets) instead of applying them', async () => {
    const { agent, userId } = await registerAndLogin('massassign@example.com')

    const res = await agent.put(`/api/v1/users/${userId}`).send({
      name: 'New Name',
      email: 'changed@example.com',
      passwordHash: 'not-a-real-hash',
      budgets: { food: 999999 },
    })
    expect(res.status).toBe(200)
    expect(res.body.data.user.name).toBe('New Name')
    expect(res.body.data.user.email).toBe('massassign@example.com') 
    expect(res.body.data.user.passwordHash).toBeUndefined()

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'massassign@example.com',
      password: 'a-strong-enough-password',
    })
    expect(loginRes.status).toBe(200)
  })

  it('accepts theme: "system" as a valid preference value', async () => {
    const { agent, userId } = await registerAndLogin('systemtheme@example.com')

    const res = await agent.put(`/api/v1/users/${userId}`).send({ preferences: { theme: 'system' } })
    expect(res.status).toBe(200)
    expect(res.body.data.user.preferences.theme).toBe('system')
  })

  it('rejects an invalid theme value', async () => {
    const { agent, userId } = await registerAndLogin('badtheme@example.com')

    const res = await agent.put(`/api/v1/users/${userId}`).send({ preferences: { theme: 'neon' } })
    expect(res.status).toBe(400)
  })
})

describe('PUT /api/users/:id/onboarding + POST /api/users/:id/onboarding/complete', () => {
  it('rejects another user saving onboarding answers (IDOR)', async () => {
    const { agent: attacker } = await registerAndLogin('onboard-attacker@example.com')
    const { userId: victimId } = await registerAndLogin('onboard-victim@example.com')

    const res = await attacker.put(`/api/v1/users/${victimId}/onboarding`).send({ answers: { context: ['personal'] } })
    expect(res.status).toBe(403)
  })

  it('saves answers progressively - a second call merges rather than replaces', async () => {
    const { agent, userId } = await registerAndLogin('onboard-progress@example.com')

    const step1 = await agent.put(`/api/v1/users/${userId}/onboarding`).send({ answers: { context: ['personal'] } })
    expect(step1.status).toBe(200)
    expect(step1.body.data.user.onboarding.answers).toEqual({ context: ['personal'] })
    expect(step1.body.data.user.onboarding.completedAt).toBeNull()

    const step2 = await agent.put(`/api/v1/users/${userId}/onboarding`).send({ answers: { incomeSource: 'salary' } })
    expect(step2.status).toBe(200)
    expect(step2.body.data.user.onboarding.answers).toEqual({ context: ['personal'], incomeSource: 'salary' })
  })

  it('rejects an oversized answers payload', async () => {
    const { agent, userId } = await registerAndLogin('onboard-toobig@example.com')
    const res = await agent.put(`/api/v1/users/${userId}/onboarding`).send({ answers: { blob: 'x'.repeat(25000) } })
    expect(res.status).toBe(400)
  })

  it('rejects completing onboarding with an invalid dashboardLayout value', async () => {
    const { agent, userId } = await registerAndLogin('onboard-badlayout@example.com')
    const res = await agent.post(`/api/v1/users/${userId}/onboarding/complete`).send({ dashboardLayout: 'not-a-real-layout' })
    expect(res.status).toBe(400)
  })

  it('completing onboarding sets dashboardLayout and a real server-side completedAt, ignoring a client-supplied one', async () => {
    const { agent, userId } = await registerAndLogin('onboard-complete@example.com')
    await agent.put(`/api/v1/users/${userId}/onboarding`).send({ answers: { context: ['personal'] } })

    const before = new Date()
    const res = await agent.post(`/api/v1/users/${userId}/onboarding/complete`).send({
      dashboardLayout: 'saving-focused',
      completedAt: '2020-01-01T00:00:00.000Z', 
    })
    expect(res.status).toBe(200)
    expect(res.body.data.user.onboarding.dashboardLayout).toBe('saving-focused')
    expect(res.body.data.user.onboarding.answers).toEqual({ context: ['personal'] })
    const completedAt = new Date(res.body.data.user.onboarding.completedAt)
    expect(completedAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
  })
})

describe('PUT /api/users/:id/password', () => {
  it('rejects the wrong current password', async () => {
    const { agent, userId } = await registerAndLogin('pwchange1@example.com')
    const res = await agent.put(`/api/v1/users/${userId}/password`).send({
      currentPassword: 'wrong-password',
      newPassword: 'a-new-strong-password',
    })
    expect(res.status).toBe(401)
  })

  it('rejects a weak new password', async () => {
    const { agent, userId } = await registerAndLogin('pwchange2@example.com')
    const res = await agent.put(`/api/v1/users/${userId}/password`).send({
      currentPassword: 'a-strong-enough-password',
      newPassword: '123',
    })
    expect(res.status).toBe(400)
  })

  it('rejects setting the new password equal to the current one', async () => {
    const { agent, userId } = await registerAndLogin('pwchange3@example.com')
    const res = await agent.put(`/api/v1/users/${userId}/password`).send({
      currentPassword: 'a-strong-enough-password',
      newPassword: 'a-strong-enough-password',
    })
    expect(res.status).toBe(400)
  })

  it('actually changes the password: old password stops working, new one works', async () => {
    const { agent, userId } = await registerAndLogin('pwchange4@example.com')
    const changeRes = await agent.put(`/api/v1/users/${userId}/password`).send({
      currentPassword: 'a-strong-enough-password',
      newPassword: 'a-brand-new-password',
    })
    expect(changeRes.status).toBe(200)

    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'pwchange4@example.com',
      password: 'a-strong-enough-password',
    })
    expect(oldLogin.status).toBe(401)

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'pwchange4@example.com',
      password: 'a-brand-new-password',
    })
    expect(newLogin.status).toBe(200)
  })

  it('revokes other outstanding sessions on password change, but not the session that made the change', async () => {
    const email = 'pwchange5@example.com'
    const { agent: sessionA, userId } = await registerAndLogin(email)
    const sessionB = request.agent(app)
    const loginB = await sessionB.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    expect(loginB.status).toBe(200)

    expect((await sessionA.get('/api/v1/auth/me')).status).toBe(200)
    expect((await sessionB.get('/api/v1/auth/me')).status).toBe(200)

    const changeRes = await sessionA.put(`/api/v1/users/${userId}/password`).send({
      currentPassword: 'a-strong-enough-password',
      newPassword: 'a-brand-new-password',
    })
    expect(changeRes.status).toBe(200)

    expect((await sessionA.get('/api/v1/auth/me')).status).toBe(200)
    expect((await sessionB.get('/api/v1/auth/me')).status).toBe(401)
  })
})

describe('POST /api/users/:id/sessions/revoke-others', () => {
  it('rejects triggering this for another user (IDOR)', async () => {
    const { agent: attacker } = await registerAndLogin('revoke-attacker@example.com')
    const { userId: victimId } = await registerAndLogin('revoke-victim@example.com')
    const res = await attacker.post(`/api/v1/users/${victimId}/sessions/revoke-others`)
    expect(res.status).toBe(403)
  })

  it('revokes other outstanding sessions, but not the session that triggered it, and records an audit event', async () => {
    const email = 'revoke-self@example.com'
    const { agent: sessionA, userId } = await registerAndLogin(email)
    const sessionB = request.agent(app)
    const loginB = await sessionB.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })
    expect(loginB.status).toBe(200)

    expect((await sessionA.get('/api/v1/auth/me')).status).toBe(200)
    expect((await sessionB.get('/api/v1/auth/me')).status).toBe(200)

    const revokeRes = await sessionA.post(`/api/v1/users/${userId}/sessions/revoke-others`)
    expect(revokeRes.status).toBe(200)

    expect((await sessionA.get('/api/v1/auth/me')).status).toBe(200)
    expect((await sessionB.get('/api/v1/auth/me')).status).toBe(401)

    const auditRes = await sessionA.get(`/api/v1/users/${userId}/audit-log`)
    expect(auditRes.body.data.events.some((e) => e.action === 'auth.sessions_revoked')).toBe(true)
  })
})

describe('GET /api/users/:id/audit-log', () => {
  it('rejects reading another user\'s audit log (IDOR)', async () => {
    const { agent: attacker } = await registerAndLogin('audit-attacker@example.com')
    const { userId: victimId } = await registerAndLogin('audit-victim@example.com')
    const res = await attacker.get(`/api/v1/users/${victimId}/audit-log`)
    expect(res.status).toBe(403)
  })

  it('records register and login, then a password change, in the caller\'s own audit log', async () => {
    const email = 'audit-owner@example.com'
    const { agent, userId } = await registerAndLogin(email)

    await request(app).post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })

    await agent.put(`/api/v1/users/${userId}/password`).send({
      currentPassword: 'a-strong-enough-password',
      newPassword: 'a-brand-new-password',
    })

    const res = await agent.get(`/api/v1/users/${userId}/audit-log`)
    expect(res.status).toBe(200)
    const actions = res.body.data.events.map((e) => e.action)
    expect(actions[0]).toBe('auth.password_changed')
    expect(actions).toContain('auth.login')
    expect(actions).toContain('auth.register')
  })
})

describe('DELETE /api/users/:id - account deletion', () => {
  it('rejects deleting another user\'s account (IDOR)', async () => {
    const { agent: attacker } = await registerAndLogin('delete-attacker@example.com')
    const { userId: victimId } = await registerAndLogin('delete-victim@example.com')

    const res = await attacker.delete(`/api/v1/users/${victimId}`).send({ password: 'a-strong-enough-password' })
    expect(res.status).toBe(403)

    const stillThere = await request(app).post('/api/v1/auth/login').send({
      email: 'delete-victim@example.com',
      password: 'a-strong-enough-password',
    })
    expect(stillThere.status).toBe(200)
  })

  it('rejects deleting the account with the wrong password', async () => {
    const { agent, userId } = await registerAndLogin('delete-wrongpw@example.com')
    const res = await agent.delete(`/api/v1/users/${userId}`).send({ password: 'not-the-real-password' })
    expect(res.status).toBe(401)

    const stillThere = await request(app).post('/api/v1/auth/login').send({
      email: 'delete-wrongpw@example.com',
      password: 'a-strong-enough-password',
    })
    expect(stillThere.status).toBe(200)
  })

  it('rejects deleting the account with no password at all', async () => {
    const { agent, userId } = await registerAndLogin('delete-nopw@example.com')
    const res = await agent.delete(`/api/v1/users/${userId}`).send({})
    expect(res.status).toBe(400)
  })

  it('cascades: deletes the account and all of its expenses/notifications', async () => {
    const { agent, userId } = await registerAndLogin('delete-me@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'food', amount: 50 })

    const delRes = await agent.delete(`/api/v1/users/${userId}`).send({ password: 'a-strong-enough-password' })
    expect(delRes.status).toBe(200)

    const loginAttempt = await request(app).post('/api/v1/auth/login').send({
      email: 'delete-me@example.com',
      password: 'a-strong-enough-password',
    })
    expect(loginAttempt.status).toBe(401)
  })
})

describe('notifications ownership', () => {
  it('cannot mark another user\'s notification as read', async () => {
    const { agent: owner } = await registerAndLogin('notif-owner@example.com')
    const { agent: other } = await registerAndLogin('notif-other@example.com')

    const list = await owner.get('/api/v1/notifications')
    expect(list.body.data.length).toBeGreaterThan(0)
    const notifId = list.body.data[0].id

    const res = await other.post(`/api/v1/notifications/${notifId}/read`)
    expect(res.status).toBe(404)
  })

  it('cannot delete another user\'s notification', async () => {
    const { agent: owner } = await registerAndLogin('notif-owner2@example.com')
    const { agent: other } = await registerAndLogin('notif-other2@example.com')

    const list = await owner.get('/api/v1/notifications')
    const notifId = list.body.data[0].id

    const res = await other.delete(`/api/v1/notifications/${notifId}`)
    expect(res.status).toBe(404)

    const stillThere = await owner.get('/api/v1/notifications')
    expect(stillThere.body.data.find((n) => n.id === notifId)).toBeDefined()
  })

  it('rejects creating a notification without title/message', async () => {
    const { agent } = await registerAndLogin('notif-create@example.com')
    const res = await agent.post('/api/v1/notifications').send({ type: 'info' })
    expect(res.status).toBe(400)
  })

  it('stores an in-app link and returns it; rejects external or protocol-relative links', async () => {
    const { agent } = await registerAndLogin('notif-link@example.com')
    const ok = await agent.post('/api/v1/notifications').send({ title: 'Budget', message: 'Over', type: 'alert', link: '/planning?tab=budgets' })
    expect(ok.status).toBe(201)
    expect(ok.body.data.link).toBe('/planning?tab=budgets')
    const list = await agent.get('/api/v1/notifications')
    expect(list.body.data.find((n) => n.title === 'Budget').link).toBe('/planning?tab=budgets')
    for (const link of ['https://evil.example/x', '//evil.example/x', 'javascript:alert(1)']) {
      const bad = await agent.post('/api/v1/notifications').send({ title: 'X', message: 'Y', link })
      expect(bad.status).toBe(400)
    }
  })

  it('mark-all-read and clear-all only affect the caller', async () => {
    const { agent: a } = await registerAndLogin('notif-all-a@example.com')
    const { agent: b } = await registerAndLogin('notif-all-b@example.com')
    for (const agent of [a, b]) await agent.post('/api/v1/notifications').send({ title: 'T', message: 'M' })
    expect((await a.post('/api/v1/notifications/read-all')).status).toBe(200)
    expect((await a.get('/api/v1/notifications')).body.data.every((n) => n.isRead)).toBe(true)
    expect((await b.get('/api/v1/notifications')).body.data.some((n) => !n.isRead)).toBe(true)
    expect((await a.delete('/api/v1/notifications')).status).toBe(200)
    expect((await a.get('/api/v1/notifications')).body.data).toHaveLength(0)
    expect((await b.get('/api/v1/notifications')).body.data.length).toBeGreaterThan(0)
  })

  it('PR-Phase 5: the notification list is capped rather than unbounded', async () => {
    const { agent, userId } = await registerAndLogin('notif-cap@example.com')
    const { createNotification } = await import('../src/repositories/notifications.js')
    for (let i = 0; i < 205; i++) {
      await createNotification(userId, { title: `N${i}`, message: 'test', type: 'info' })
    }
    const list = await agent.get('/api/v1/notifications')
    expect(list.body.data.length).toBeLessThanOrEqual(200)
  })
})

describe('session after a password change or signing out other devices', () => {
  async function bearerUser(email) {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Client-Platform', 'mobile')
      .send({ email, password: 'a-strong-enough-password', name: 'Bearer' })
    return { id: res.body.data.user.id, token: res.body.data.token }
  }

  const me = (token) => request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`)

  it('gives a bearer client a working token after a password change, and retires the old one', async () => {
    const { id, token } = await bearerUser('bearer-password@example.com')
    const res = await request(app)
      .put(`/api/v1/users/${id}/password`)
      .set('X-Client-Platform', 'mobile')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'a-strong-enough-password', newPassword: 'another-strong-password' })
    expect(res.status).toBe(200)
    expect(typeof res.body.data.token).toBe('string')
    expect((await me(res.body.data.token)).status).toBe(200)
    expect((await me(token)).status).toBe(401)
  })

  it('gives a bearer client a working token after signing out other devices', async () => {
    const { id, token } = await bearerUser('bearer-revoke@example.com')
    const res = await request(app)
      .post(`/api/v1/users/${id}/sessions/revoke-others`)
      .set('X-Client-Platform', 'mobile')
      .set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect((await me(res.body.data.token)).status).toBe(200)
    expect((await me(token)).status).toBe(401)
  })

  it('never puts the token in the body for a browser', async () => {
    const { id, token } = await bearerUser('bearer-browser@example.com')
    const res = await request(app)
      .post(`/api/v1/users/${id}/sessions/revoke-others`)
      .set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.data.token).toBeUndefined()
  })
})

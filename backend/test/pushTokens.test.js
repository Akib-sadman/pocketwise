import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let app
let listTokensForUser

beforeAll(async () => {
  app = await startTestEnv()
  ;({ listTokensForUser } = await import('../src/repositories/pushTokens.js'))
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

describe('POST /api/v1/push-tokens', () => {
  it('registers a device token', async () => {
    const { agent } = await registerAndLogin('pt1@example.com')
    const res = await agent.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[a]', platform: 'ios' })
    expect(res.status).toBe(201)
    expect(res.body.data.platform).toBe('ios')
  })

  it('re-registering the same token upserts rather than duplicating', async () => {
    const { agent, userId } = await registerAndLogin('pt2@example.com')
    await agent.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[b]', platform: 'ios' })
    const second = await agent.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[b]', platform: 'android' })
    expect(second.status).toBe(201)
    expect(second.body.data.platform).toBe('android')
    expect(second.body.data.userId).toBe(userId)
  })

  it('re-registering a token under a different user reassigns it (a shared/re-logged-in device)', async () => {
    const { agent: userA } = await registerAndLogin('pt3a@example.com')
    const { agent: userB, userId: userBId } = await registerAndLogin('pt3b@example.com')
    await userA.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[shared]', platform: 'ios' })
    const res = await userB.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[shared]', platform: 'ios' })
    expect(res.body.data.userId).toBe(userBId)
  })

  it('rejects an invalid platform', async () => {
    const { agent } = await registerAndLogin('pt4@example.com')
    const res = await agent.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[c]', platform: 'windows-phone' })
    expect(res.status).toBe(400)
  })
})

describe('DELETE /api/v1/push-tokens', () => {
  it('unregisters the caller\'s own token', async () => {
    const { agent } = await registerAndLogin('pt5@example.com')
    await agent.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[d]', platform: 'ios' })
    const res = await agent.delete('/api/v1/push-tokens').send({ token: 'ExponentPushToken[d]' })
    expect(res.status).toBe(200)
  })

  it('never lets a user remove another user\'s token', async () => {
    const { agent: userA, userId: userAId } = await registerAndLogin('pt6a@example.com')
    const { agent: userB } = await registerAndLogin('pt6b@example.com')
    await userA.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[e]', platform: 'ios' })

    await userB.delete('/api/v1/push-tokens').send({ token: 'ExponentPushToken[e]' })
    const survivingTokens = await listTokensForUser(userAId)
    expect(survivingTokens.map((t) => t.token)).toContain('ExponentPushToken[e]')
  })
})

// The test database connects as a superuser, which skips row-level security. Production does not, so this switches to
// the same role the API runs as, to see what a real request would hit.
describe('POST /api/v1/push-tokens under row-level security', () => {
  it('lets a second account take over a token the first account registered on the same device', async () => {
    const { pool } = await import('../src/config/postgres.js')
    const { agent: userA } = await registerAndLogin('pt-rls-a@example.com')
    const { agent: userB, userId: userBId } = await registerAndLogin('pt-rls-b@example.com')
    await userA.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[rls]', platform: 'ios' })
    await pool.query('set role app_runtime')
    let res
    try {
      res = await userB.post('/api/v1/push-tokens').send({ token: 'ExponentPushToken[rls]', platform: 'android' })
    } finally {
      await pool.query('reset role')
    }
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ userId: userBId, platform: 'android' })
  })
})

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

async function registerAndLogin(email, name = 'Test User') {
  const agent = request.agent(app)
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name })
  return agent
}

async function setupGroupWithPlaceholder(email) {
  const agent = await registerAndLogin(email, 'Creator')
  const create = await agent.post('/api/v1/groups').send({ name: 'Trip', groupType: 'trip' })
  const groupId = create.body.data.id
  const get = await agent.get(`/api/v1/groups/${groupId}`)
  const creatorMemberId = get.body.data.members[0].id
  const addMember = await agent.post(`/api/v1/groups/${groupId}/members`).send({ displayName: 'Placeholder Pat' })
  const placeholderMemberId = addMember.body.data.id
  await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
    description: 'Dinner',
    amount: 20.0,
    paidBy: creatorMemberId,
    splitType: 'equal',
    shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
  })
  return { agent, groupId, creatorMemberId, placeholderMemberId }
}

function tokenFromUrl(url) {
  return url.split('/').pop()
}

describe('POST /api/v1/groups/:id/members/:memberId/share-link', () => {
  it('rejects a non-creator member', async () => {
    const { groupId, placeholderMemberId } = await setupGroupWithPlaceholder('share1@example.com')
    const other = await registerAndLogin('share1-other@example.com')
    const res = await other.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    expect(res.status).toBe(403)
  })

  it('generates a link exposing only that member\'s scoped balance and expenses', async () => {
    const { agent, groupId, placeholderMemberId } = await setupGroupWithPlaceholder('share2@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    expect(res.status).toBe(201)
    expect(res.body.data.url).toMatch(/^https?:\/\/.+\/splitly\/view\/[0-9a-f]{64}$/)
    expect(res.body.data.memberName).toBe('Placeholder Pat')
    expect(res.body.data.groupName).toBe('Trip')

    const token = tokenFromUrl(res.body.data.url)
    const view = await request(app).get(`/api/v1/public/splitly/${token}`)
    expect(view.status).toBe(200)
    expect(view.body.data.memberName).toBe('Placeholder Pat')
    expect(view.body.data.groupName).toBe('Trip')
    expect(view.body.data.netBalance).toBe(-10)
    expect(view.body.data.expenses).toHaveLength(1)
    expect(view.body.data.expenses[0]).toMatchObject({ description: 'Dinner', yourShare: 10, totalAmount: 20 })
    expect(view.body.data.settlementPlan).toHaveLength(1)
    expect(view.body.data.settlementPlan[0]).toMatchObject({ youOwe: true, amount: 10 })
  })

  it('regenerating invalidates the previous link', async () => {
    const { agent, groupId, placeholderMemberId } = await setupGroupWithPlaceholder('share3@example.com')
    const first = await agent.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    const oldToken = tokenFromUrl(first.body.data.url)

    const second = await agent.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    const newToken = tokenFromUrl(second.body.data.url)
    expect(newToken).not.toBe(oldToken)

    const oldView = await request(app).get(`/api/v1/public/splitly/${oldToken}`)
    expect(oldView.status).toBe(404)

    const newView = await request(app).get(`/api/v1/public/splitly/${newToken}`)
    expect(newView.status).toBe(200)
  })
})

describe('DELETE /api/v1/groups/:id/members/:memberId/share-link', () => {
  it('rejects a non-creator member', async () => {
    const { agent, groupId, placeholderMemberId } = await setupGroupWithPlaceholder('share4@example.com')
    await agent.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    const other = await registerAndLogin('share4-other@example.com')
    const res = await other.delete(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    expect(res.status).toBe(403)
  })

  it('revokes the link so the public view 404s', async () => {
    const { agent, groupId, placeholderMemberId } = await setupGroupWithPlaceholder('share5@example.com')
    const created = await agent.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    const token = tokenFromUrl(created.body.data.url)

    const revoke = await agent.delete(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    expect(revoke.status).toBe(200)

    const view = await request(app).get(`/api/v1/public/splitly/${token}`)
    expect(view.status).toBe(404)
  })
})

describe('DELETE /api/v1/groups/:id/members/:memberId (member removal)', () => {
  it('revokes that member\'s share link too, so it stops working after removal', async () => {
    const { agent, groupId, placeholderMemberId } = await setupGroupWithPlaceholder('share6@example.com')
    const created = await agent.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    const token = tokenFromUrl(created.body.data.url)

    const remove = await agent.delete(`/api/v1/groups/${groupId}/members/${placeholderMemberId}`)
    expect(remove.status).toBe(200)

    const view = await request(app).get(`/api/v1/public/splitly/${token}`)
    expect(view.status).toBe(404)
  })
})

describe('GET /api/v1/public/splitly/:token', () => {
  it('returns 404 for a token that never existed', async () => {
    const res = await request(app).get('/api/v1/public/splitly/not-a-real-token')
    expect(res.status).toBe(404)
  })
})

// The test database connects as a superuser, which skips table permissions and row-level security. Production runs
// the API as app_runtime, so this switches to that role to see what a real request would hit.
describe('generating a share link as the API role', () => {
  it('lets the group creator create a link', async () => {
    const { pool } = await import('../src/config/postgres.js')
    const { agent, groupId, placeholderMemberId } = await setupGroupWithPlaceholder('sharelink-role@example.com')
    await pool.query('set role app_runtime')
    let res
    try {
      res = await agent.post(`/api/v1/groups/${groupId}/members/${placeholderMemberId}/share-link`)
    } finally {
      await pool.query('reset role')
    }
    expect(res.status).toBe(201)
  })
})

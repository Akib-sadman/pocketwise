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

const baseGroupInput = { name: 'Bali Trip 2026', groupType: 'trip' }

describe('POST /api/v1/groups validation', () => {
  it('rejects an unknown groupType', async () => {
    const agent = await registerAndLogin('group1@example.com')
    const res = await agent.post('/api/v1/groups').send({ ...baseGroupInput, groupType: 'space_mission' })
    expect(res.status).toBe(400)
  })

  it('rejects an empty name', async () => {
    const agent = await registerAndLogin('group2@example.com')
    const res = await agent.post('/api/v1/groups').send({ ...baseGroupInput, name: '' })
    expect(res.status).toBe(400)
  })

  it('creates a group and auto-adds the creator as its first member', async () => {
    const agent = await registerAndLogin('group3@example.com', 'Alice')
    const res = await agent.post('/api/v1/groups').send(baseGroupInput)
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Bali Trip 2026', groupType: 'trip', currency: 'BDT', isActive: true })

    const get = await agent.get(`/api/v1/groups/${res.body.data.id}`)
    expect(get.body.data.members).toHaveLength(1)
    expect(get.body.data.members[0]).toMatchObject({ displayName: 'Alice', isActive: true })
    expect(get.body.data.members[0].userId).not.toBeNull()
  })

  it('defaults currency to BDT but accepts an explicit one, uppercased', async () => {
    const agent = await registerAndLogin('group4@example.com')
    const res = await agent.post('/api/v1/groups').send({ ...baseGroupInput, currency: 'usd' })
    expect(res.body.data.currency).toBe('USD')
  })
})

describe('GET /api/v1/groups', () => {
  it('lists a group the caller created', async () => {
    const agent = await registerAndLogin('group5@example.com')
    await agent.post('/api/v1/groups').send(baseGroupInput)
    const res = await agent.get('/api/v1/groups')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].members).toHaveLength(1)
  })

  it('does not list a group the caller has no relationship to', async () => {
    const owner = await registerAndLogin('groupowner1@example.com')
    const other = await registerAndLogin('groupother1@example.com')
    await owner.post('/api/v1/groups').send(baseGroupInput)
    const res = await other.get('/api/v1/groups')
    expect(res.body.data).toHaveLength(0)
  })

  it('lists a group for a linked (non-creator) member', async () => {
    const owner = await registerAndLogin('groupowner2@example.com')
    const friend = await registerAndLogin('groupfriend2@example.com', 'Bob')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend2@example.com' })

    const res = await friend.get('/api/v1/groups')
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].id).toBe(create.body.data.id)
  })
})

describe('GET /api/v1/groups/:id authorization', () => {
  it('403s for a user with no relationship to the group', async () => {
    const owner = await registerAndLogin('groupowner3@example.com')
    const other = await registerAndLogin('groupother3@example.com')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    const res = await other.get(`/api/v1/groups/${create.body.data.id}`)
    expect(res.status).toBe(403)
  })
})

describe('PUT /api/v1/groups/:id', () => {
  it('updates group settings as the creator', async () => {
    const agent = await registerAndLogin('groupupdate1@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const res = await agent.put(`/api/v1/groups/${create.body.data.id}`).send({ name: 'Cox\'s Bazar Trip' })
    expect(res.status).toBe(200)
    expect(res.body.data.name).toBe('Cox\'s Bazar Trip')
  })

  it('403s a non-creator member trying to update settings', async () => {
    const owner = await registerAndLogin('groupowner4@example.com')
    const friend = await registerAndLogin('groupfriend4@example.com')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend4@example.com' })
    const res = await friend.put(`/api/v1/groups/${create.body.data.id}`).send({ name: 'Hijacked' })
    expect(res.status).toBe(403)
  })
})

describe('DELETE /api/v1/groups/:id', () => {
  it('deletes a group as the creator, cascading members', async () => {
    const agent = await registerAndLogin('groupdelete1@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const del = await agent.delete(`/api/v1/groups/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get('/api/v1/groups')
    expect(list.body.data).toHaveLength(0)
  })

  it('403s a non-creator trying to delete', async () => {
    const owner = await registerAndLogin('groupowner5@example.com')
    const friend = await registerAndLogin('groupfriend5@example.com')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend5@example.com' })
    const res = await friend.delete(`/api/v1/groups/${create.body.data.id}`)
    expect(res.status).toBe(403)
  })
})

describe('POST /api/v1/groups/:id/members', () => {
  it('adds a placeholder member by displayName alone', async () => {
    const agent = await registerAndLogin('groupmember1@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const res = await agent.post(`/api/v1/groups/${create.body.data.id}/members`).send({ displayName: 'Rakib' })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ displayName: 'Rakib', userId: null, isActive: true })
  })

  it('links a real account by email', async () => {
    const owner = await registerAndLogin('groupmember2@example.com')
    const friend = await registerAndLogin('groupfriend6@example.com', 'Carol')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    const res = await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend6@example.com' })
    expect(res.status).toBe(201)
    expect(res.body.data.displayName).toBe('Carol')
    expect(res.body.data.userId).not.toBeNull()
  })

  it('rejects an email with no matching account rather than silently creating a placeholder', async () => {
    const agent = await registerAndLogin('groupmember3@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const res = await agent.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'nobody@example.com' })
    expect(res.status).toBe(400)
  })

  it('rejects adding the same account twice', async () => {
    const owner = await registerAndLogin('groupmember4@example.com')
    await registerAndLogin('groupfriend7@example.com')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend7@example.com' })
    const res = await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend7@example.com' })
    expect(res.status).toBe(400)
  })

  it('brings back a removed member when the same account is added again, keeping their history', async () => {
    const owner = await registerAndLogin('groupowner-readd@example.com')
    await registerAndLogin('groupfriend-readd@example.com')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    const groupId = create.body.data.id
    const added = await owner.post(`/api/v1/groups/${groupId}/members`).send({ email: 'groupfriend-readd@example.com' })
    await owner.delete(`/api/v1/groups/${groupId}/members/${added.body.data.id}`)
    const again = await owner.post(`/api/v1/groups/${groupId}/members`).send({ email: 'groupfriend-readd@example.com' })
    expect(again.status).toBe(201)
    expect(again.body.data).toMatchObject({ id: added.body.data.id, isActive: true })
    const group = await owner.get(`/api/v1/groups/${groupId}`)
    expect(group.body.data.members.filter((m) => m.isActive)).toHaveLength(2)
  })

  it('403s a non-creator member trying to add a member', async () => {
    const owner = await registerAndLogin('groupowner6@example.com')
    const friend = await registerAndLogin('groupfriend8@example.com')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend8@example.com' })
    const res = await friend.post(`/api/v1/groups/${create.body.data.id}/members`).send({ displayName: 'Someone else' })
    expect(res.status).toBe(403)
  })

  it('rejects a request with neither displayName nor email', async () => {
    const agent = await registerAndLogin('groupmember5@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const res = await agent.post(`/api/v1/groups/${create.body.data.id}/members`).send({})
    expect(res.status).toBe(400)
  })
})

describe('PUT /api/v1/groups/:id/members/:memberId', () => {
  it('renames a placeholder member', async () => {
    const agent = await registerAndLogin('grouprename1@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const member = await agent.post(`/api/v1/groups/${create.body.data.id}/members`).send({ displayName: 'Typo Name' })
    const res = await agent.put(`/api/v1/groups/${create.body.data.id}/members/${member.body.data.id}`).send({ displayName: 'Fixed Name' })
    expect(res.status).toBe(200)
    expect(res.body.data.displayName).toBe('Fixed Name')
  })

  it('404s renaming a member that belongs to a different group', async () => {
    const agent = await registerAndLogin('grouprename2@example.com')
    const groupA = await agent.post('/api/v1/groups').send(baseGroupInput)
    const groupB = await agent.post('/api/v1/groups').send(baseGroupInput)
    const member = await agent.post(`/api/v1/groups/${groupA.body.data.id}/members`).send({ displayName: 'X' })
    const res = await agent.put(`/api/v1/groups/${groupB.body.data.id}/members/${member.body.data.id}`).send({ displayName: 'Y' })
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/v1/groups/:id/members/:memberId', () => {
  it('soft-removes a member (is_active false, not gone from the list)', async () => {
    const agent = await registerAndLogin('groupremove1@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const member = await agent.post(`/api/v1/groups/${create.body.data.id}/members`).send({ displayName: 'Leaving' })
    const del = await agent.delete(`/api/v1/groups/${create.body.data.id}/members/${member.body.data.id}`)
    expect(del.status).toBe(200)
    const get = await agent.get(`/api/v1/groups/${create.body.data.id}`)
    const found = get.body.data.members.find((m) => m.id === member.body.data.id)
    expect(found.isActive).toBe(false)
  })

  it('rejects removing the group creator', async () => {
    const agent = await registerAndLogin('groupremove2@example.com')
    const create = await agent.post('/api/v1/groups').send(baseGroupInput)
    const get = await agent.get(`/api/v1/groups/${create.body.data.id}`)
    const creatorMember = get.body.data.members[0]
    const res = await agent.delete(`/api/v1/groups/${create.body.data.id}/members/${creatorMember.id}`)
    expect(res.status).toBe(400)
  })

  it('a removed linked member no longer sees the group in their list', async () => {
    const owner = await registerAndLogin('groupowner7@example.com')
    const friend = await registerAndLogin('groupfriend9@example.com')
    const create = await owner.post('/api/v1/groups').send(baseGroupInput)
    const member = await owner.post(`/api/v1/groups/${create.body.data.id}/members`).send({ email: 'groupfriend9@example.com' })
    await owner.delete(`/api/v1/groups/${create.body.data.id}/members/${member.body.data.id}`)
    const res = await friend.get('/api/v1/groups')
    expect(res.body.data).toHaveLength(0)
  })
})

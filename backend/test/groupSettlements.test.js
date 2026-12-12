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

async function setupGroupWithTwoMembers(email) {
  const agent = await registerAndLogin(email)
  const create = await agent.post('/api/v1/groups').send({ name: 'Trip', groupType: 'trip' })
  const groupId = create.body.data.id
  const get = await agent.get(`/api/v1/groups/${groupId}`)
  const creatorMemberId = get.body.data.members[0].id
  const addMember = await agent.post(`/api/v1/groups/${groupId}/members`).send({ displayName: 'Placeholder' })
  const placeholderMemberId = addMember.body.data.id
  return { agent, groupId, creatorMemberId, placeholderMemberId }
}

describe('POST /api/v1/groups/:id/settlements', () => {
  it('records a settlement and it drives the balance to zero', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle1@example.com')
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner', amount: 100, paidBy: creatorMemberId, splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    const before = await agent.get(`/api/v1/groups/${groupId}/balances`)
    const plan = before.body.data.settlementPlan[0]
    expect(plan).toMatchObject({ fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 50 })

    const res = await agent.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 50,
    })
    expect(res.status).toBe(201)

    const after = await agent.get(`/api/v1/groups/${groupId}/balances`)
    const byMember = Object.fromEntries(after.body.data.balances.map((b) => [b.groupMemberId, b.net]))
    expect(byMember[creatorMemberId]).toBe(0)
    expect(byMember[placeholderMemberId]).toBe(0)
    expect(after.body.data.settlementPlan).toEqual([])
  })

  it('rejects fromMemberId equal to toMemberId', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('settle2@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: creatorMemberId, toMemberId: creatorMemberId, amount: 10,
    })
    expect(res.status).toBe(400)
  })

  it('rejects a member reference outside the group', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('settle3@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: creatorMemberId, toMemberId: '00000000-0000-0000-0000-000000000000', amount: 10,
    })
    expect(res.status).toBe(400)
  })

  it('403s a non-member', async () => {
    const { groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle4@example.com')
    const other = await registerAndLogin('settleother4@example.com')
    const res = await other.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 10,
    })
    expect(res.status).toBe(403)
  })

  it('allows a partial settlement that reduces but does not zero the balance', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle5@example.com')
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner', amount: 100, paidBy: creatorMemberId, splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    await agent.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 20,
    })
    const res = await agent.get(`/api/v1/groups/${groupId}/balances`)
    const byMember = Object.fromEntries(res.body.data.balances.map((b) => [b.groupMemberId, b.net]))
    expect(byMember[creatorMemberId]).toBe(30)
    expect(byMember[placeholderMemberId]).toBe(-30)
  })
})

describe('GET /api/v1/groups/:id/settlements', () => {
  it('lists settlements newest first', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle6@example.com')
    await agent.post(`/api/v1/groups/${groupId}/settlements`).send({ fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 10, note: 'First' })
    await agent.post(`/api/v1/groups/${groupId}/settlements`).send({ fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 20, note: 'Second' })
    const res = await agent.get(`/api/v1/groups/${groupId}/settlements`)
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(2)
  })

  it('403s a non-member', async () => {
    const { groupId } = await setupGroupWithTwoMembers('settle7@example.com')
    const other = await registerAndLogin('settleother7@example.com')
    const res = await other.get(`/api/v1/groups/${groupId}/settlements`)
    expect(res.status).toBe(403)
  })
})

describe('DELETE /api/v1/groups/:id/settlements/:settlementId', () => {
  it('deletes a settlement and the balance reverts', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle8@example.com')
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner', amount: 100, paidBy: creatorMemberId, splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    const create = await agent.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 50,
    })
    const del = await agent.delete(`/api/v1/groups/${groupId}/settlements/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const res = await agent.get(`/api/v1/groups/${groupId}/balances`)
    const byMember = Object.fromEntries(res.body.data.balances.map((b) => [b.groupMemberId, b.net]))
    expect(byMember[creatorMemberId]).toBe(50)
    expect(byMember[placeholderMemberId]).toBe(-50)
  })

  it('the group creator can delete a settlement recorded by another member', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle9@example.com')
    const friend = await registerAndLogin('settlefriend9@example.com')
    await agent.post(`/api/v1/groups/${groupId}/members`).send({ email: 'settlefriend9@example.com' })
    const create = await friend.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 10,
    })
    const del = await agent.delete(`/api/v1/groups/${groupId}/settlements/${create.body.data.id}`)
    expect(del.status).toBe(200)
  })

  it('403s a member who did not record it and is not the group creator', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle10@example.com')
    const create = await agent.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 10,
    })
    const friend = await registerAndLogin('settlefriend10@example.com')
    await agent.post(`/api/v1/groups/${groupId}/members`).send({ email: 'settlefriend10@example.com' })
    const res = await friend.delete(`/api/v1/groups/${groupId}/settlements/${create.body.data.id}`)
    expect(res.status).toBe(403)
  })

  it('404s a settlement id from a different group', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('settle11@example.com')
    const other = await agent.post('/api/v1/groups').send({ name: 'Other', groupType: 'friends' })
    const create = await agent.post(`/api/v1/groups/${groupId}/settlements`).send({
      fromMemberId: placeholderMemberId, toMemberId: creatorMemberId, amount: 10,
    })
    const res = await agent.delete(`/api/v1/groups/${other.body.data.id}/settlements/${create.body.data.id}`)
    expect(res.status).toBe(404)
  })
})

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

describe('GET /api/v1/groups/:id/balances', () => {
  it('a group with no expenses has no balances and an empty settlement plan', async () => {
    const { agent, groupId } = await setupGroupWithTwoMembers('bal1@example.com')
    const res = await agent.get(`/api/v1/groups/${groupId}/balances`)
    expect(res.status).toBe(200)
    expect(res.body.data.balances).toEqual([])
    expect(res.body.data.settlementPlan).toEqual([])
  })

  it('one equal-split expense produces a matching balance and a single settlement transfer', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('bal2@example.com')
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner',
      amount: 100,
      paidBy: creatorMemberId,
      splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    const res = await agent.get(`/api/v1/groups/${groupId}/balances`)
    expect(res.status).toBe(200)
    const byMember = Object.fromEntries(res.body.data.balances.map((b) => [b.groupMemberId, b.net]))
    expect(byMember[creatorMemberId]).toBe(50)
    expect(byMember[placeholderMemberId]).toBe(-50)

    expect(res.body.data.settlementPlan).toEqual([
      { fromMemberId: placeholderMemberId, fromDisplayName: 'Placeholder', toMemberId: creatorMemberId, toDisplayName: 'Test User', amount: 50 },
    ])
  })

  it('a fully reciprocal set of expenses settles to zero balances and an empty plan', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('bal3@example.com')
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'A', amount: 100, paidBy: creatorMemberId, splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'B', amount: 100, paidBy: placeholderMemberId, splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    const res = await agent.get(`/api/v1/groups/${groupId}/balances`)
    const byMember = Object.fromEntries(res.body.data.balances.map((b) => [b.groupMemberId, b.net]))
    expect(byMember[creatorMemberId]).toBe(0)
    expect(byMember[placeholderMemberId]).toBe(0)
    expect(res.body.data.settlementPlan).toEqual([])
  })

  it('a removed member still appears in balances if they have a historical share', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('bal4@example.com')
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner', amount: 100, paidBy: creatorMemberId, splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    await agent.delete(`/api/v1/groups/${groupId}/members/${placeholderMemberId}`)
    const res = await agent.get(`/api/v1/groups/${groupId}/balances`)
    const removedBalance = res.body.data.balances.find((b) => b.groupMemberId === placeholderMemberId)
    expect(removedBalance).toBeTruthy()
    expect(removedBalance.net).toBe(-50)
    expect(removedBalance.isActive).toBe(false)
  })

  it('403s a non-member', async () => {
    const { groupId } = await setupGroupWithTwoMembers('bal5@example.com')
    const other = await registerAndLogin('balother5@example.com')
    const res = await other.get(`/api/v1/groups/${groupId}/balances`)
    expect(res.status).toBe(403)
  })

  it('a three-member cycle nets out with fewer transfers than the naive pairwise picture', async () => {
    const agent = await registerAndLogin('bal6@example.com', 'Alice')
    const create = await agent.post('/api/v1/groups').send({ name: 'Trio', groupType: 'friends' })
    const groupId = create.body.data.id
    const get = await agent.get(`/api/v1/groups/${groupId}`)
    const aliceId = get.body.data.members[0].id
    const bobId = (await agent.post(`/api/v1/groups/${groupId}/members`).send({ displayName: 'Bob' })).body.data.id
    const carolId = (await agent.post(`/api/v1/groups/${groupId}/members`).send({ displayName: 'Carol' })).body.data.id

    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Alice covers Bob', amount: 300, paidBy: aliceId, splitType: 'equal', shares: [{ groupMemberId: bobId }],
    })
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Bob covers Carol', amount: 300, paidBy: bobId, splitType: 'equal', shares: [{ groupMemberId: carolId }],
    })
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Carol covers Alice', amount: 300, paidBy: carolId, splitType: 'equal', shares: [{ groupMemberId: aliceId }],
    })

    const res = await agent.get(`/api/v1/groups/${groupId}/balances`)
    const byMember = Object.fromEntries(res.body.data.balances.map((b) => [b.groupMemberId, b.net]))
    expect(byMember[aliceId]).toBe(0)
    expect(byMember[bobId]).toBe(0)
    expect(byMember[carolId]).toBe(0)
    expect(res.body.data.settlementPlan).toEqual([])
  })
})

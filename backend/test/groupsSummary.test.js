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

describe('GET /api/v1/groups/summary', () => {
  it('a user with no groups gets an all-zero summary', async () => {
    const agent = await registerAndLogin('summary1@example.com')
    const res = await agent.get('/api/v1/groups/summary')
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({
      activeGroupCount: 0,
      totalOwedToMe: 0,
      totalIOwe: 0,
      recentSplits: [],
      pendingSettlements: [],
    })
  })

  it('aggregates the caller\'s own balance correctly across two separate groups', async () => {
    const agent = await registerAndLogin('summary2@example.com', 'Alice')

    const groupA = (await agent.post('/api/v1/groups').send({ name: 'Trip', groupType: 'trip' })).body.data.id
    const aliceInA = (await agent.get(`/api/v1/groups/${groupA}`)).body.data.members[0].id
    const bobInA = (await agent.post(`/api/v1/groups/${groupA}/members`).send({ displayName: 'Bob' })).body.data.id
    await agent.post(`/api/v1/groups/${groupA}/expenses`).send({
      description: 'Dinner', amount: 100, paidBy: aliceInA, splitType: 'equal',
      shares: [{ groupMemberId: aliceInA }, { groupMemberId: bobInA }],
    })

    const groupB = (await agent.post('/api/v1/groups').send({ name: 'Apartment', groupType: 'apartment' })).body.data.id
    const aliceInB = (await agent.get(`/api/v1/groups/${groupB}`)).body.data.members[0].id
    const carolInB = (await agent.post(`/api/v1/groups/${groupB}/members`).send({ displayName: 'Carol' })).body.data.id
    await agent.post(`/api/v1/groups/${groupB}/expenses`).send({
      description: 'Rent', amount: 60, paidBy: carolInB, splitType: 'equal',
      shares: [{ groupMemberId: aliceInB }, { groupMemberId: carolInB }],
    })

    const res = await agent.get('/api/v1/groups/summary')
    expect(res.status).toBe(200)
    expect(res.body.data.activeGroupCount).toBe(2)
    expect(res.body.data.totalOwedToMe).toBe(50)
    expect(res.body.data.totalIOwe).toBe(30)
    expect(res.body.data.totalOwedToMe).toBeGreaterThan(0)
    expect(res.body.data.totalIOwe).toBeGreaterThan(0)
  })

  it('pendingSettlements includes only transfers involving the caller, with youOwe set correctly', async () => {
    const agent = await registerAndLogin('summary3@example.com', 'Alice')
    const groupId = (await agent.post('/api/v1/groups').send({ name: 'Trio', groupType: 'friends' })).body.data.id
    const aliceId = (await agent.get(`/api/v1/groups/${groupId}`)).body.data.members[0].id
    const bobId = (await agent.post(`/api/v1/groups/${groupId}/members`).send({ displayName: 'Bob' })).body.data.id

    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner', amount: 100, paidBy: bobId, splitType: 'equal',
      shares: [{ groupMemberId: aliceId }, { groupMemberId: bobId }],
    })

    const res = await agent.get('/api/v1/groups/summary')
    expect(res.body.data.pendingSettlements).toEqual([
      { groupId, groupName: 'Trio', currency: 'BDT', youOwe: true, otherDisplayName: 'Bob', amount: 50 },
    ])
  })

  it('recentSplits is capped at 8 and sorted newest-first across groups', async () => {
    const agent = await registerAndLogin('summary4@example.com')
    const groupId = (await agent.post('/api/v1/groups').send({ name: 'Trip', groupType: 'trip' })).body.data.id
    const memberId = (await agent.get(`/api/v1/groups/${groupId}`)).body.data.members[0].id

    for (let i = 0; i < 10; i++) {
      await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
        description: `Expense ${i}`,
        amount: 10,
        paidBy: memberId,
        splitType: 'equal',
        shares: [{ groupMemberId: memberId }],
        expenseDate: `2026-01-${String(i + 1).padStart(2, '0')}`,
      })
    }

    const res = await agent.get('/api/v1/groups/summary')
    expect(res.body.data.recentSplits).toHaveLength(8)
    expect(res.body.data.recentSplits[0].description).toBe('Expense 9')
    expect(res.body.data.recentSplits[0].groupName).toBe('Trip')
    const dates = res.body.data.recentSplits.map((s) => s.expenseDate)
    const sorted = [...dates].sort().reverse()
    expect(dates).toEqual(sorted)
  })

  it('an inactive (deleted) group is excluded entirely', async () => {
    const agent = await registerAndLogin('summary5@example.com')
    const groupId = (await agent.post('/api/v1/groups').send({ name: 'Dead Trip', groupType: 'trip' })).body.data.id
    const memberId = (await agent.get(`/api/v1/groups/${groupId}`)).body.data.members[0].id
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner', amount: 100, paidBy: memberId, splitType: 'equal', shares: [{ groupMemberId: memberId }],
    })
    await agent.delete(`/api/v1/groups/${groupId}`)

    const res = await agent.get('/api/v1/groups/summary')
    expect(res.body.data).toEqual({
      activeGroupCount: 0,
      totalOwedToMe: 0,
      totalIOwe: 0,
      recentSplits: [],
      pendingSettlements: [],
    })
  })
  it('lists only the eight newest splits, newest first, across groups with many expenses', async () => {
    const agent = await registerAndLogin('summary-recent@example.com', 'Alice')
    const makeGroup = async (name) => {
      const id = (await agent.post('/api/v1/groups').send({ name, groupType: 'friends' })).body.data.id
      const me = (await agent.get(`/api/v1/groups/${id}`)).body.data.members[0].id
      return { id, me }
    }
    const a = await makeGroup('A')
    const b = await makeGroup('B')
    for (let day = 1; day <= 6; day++) {
      for (const [group, label] of [[a, 'A'], [b, 'B']]) {
        const res = await agent.post(`/api/v1/groups/${group.id}/expenses`).send({
          description: `${label}${day}`, amount: 10, paidBy: group.me, splitType: 'equal',
          shares: [{ groupMemberId: group.me }], expenseDate: `2026-03-${String(day).padStart(2, '0')}`,
        })
        expect(res.status).toBe(201)
      }
    }
    const res = await agent.get('/api/v1/groups/summary')
    expect(res.status).toBe(200)
    const descriptions = res.body.data.recentSplits.map((s) => s.description)
    expect(descriptions).toHaveLength(8)
    expect(descriptions.slice(0, 4).sort()).toEqual(['A5', 'A6', 'B5', 'B6'])
    expect(descriptions.slice(4).sort()).toEqual(['A3', 'A4', 'B3', 'B4'].sort())
  })
})

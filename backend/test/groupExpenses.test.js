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

describe('POST /api/v1/groups/:id/expenses - equal split', () => {
  it('splits evenly between two members, distributing the remainder to the first', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('exp1@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner',
      amount: 10.0,
      paidBy: creatorMemberId,
      splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.amount).toBe(10)
    expect(res.body.data.shares).toHaveLength(2)
    const total = res.body.data.shares.reduce((s, sh) => s + sh.amount, 0)
    expect(total).toBe(10)
  })

  it('rejects an expense with paidBy referencing an unknown member', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp2@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner',
      amount: 10,
      paidBy: '00000000-0000-0000-0000-000000000000',
      splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }],
    })
    expect(res.status).toBe(400)
  })

  it('rejects a share referencing a member outside the group', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp3@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner',
      amount: 10,
      paidBy: creatorMemberId,
      splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: '00000000-0000-0000-0000-000000000000' }],
    })
    expect(res.status).toBe(400)
  })

  it('403s a non-member trying to log an expense', async () => {
    const { groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp4@example.com')
    const other = await registerAndLogin('expother4@example.com')
    const res = await other.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner',
      amount: 10,
      paidBy: creatorMemberId,
      splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }],
    })
    expect(res.status).toBe(403)
  })
})

describe('POST /api/v1/groups/:id/expenses - exact split', () => {
  it('accepts exact amounts that sum to the total', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('exp5@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Groceries',
      amount: 50,
      paidBy: creatorMemberId,
      splitType: 'exact',
      shares: [
        { groupMemberId: creatorMemberId, amount: 30 },
        { groupMemberId: placeholderMemberId, amount: 20 },
      ],
    })
    expect(res.status).toBe(201)
    const byMember = Object.fromEntries(res.body.data.shares.map((s) => [s.groupMemberId, s.amount]))
    expect(byMember[creatorMemberId]).toBe(30)
    expect(byMember[placeholderMemberId]).toBe(20)
  })

  it('rejects exact amounts that do not sum to the total', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('exp6@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Groceries',
      amount: 50,
      paidBy: creatorMemberId,
      splitType: 'exact',
      shares: [
        { groupMemberId: creatorMemberId, amount: 30 },
        { groupMemberId: placeholderMemberId, amount: 30 },
      ],
    })
    expect(res.status).toBe(400)
  })
})

describe('POST /api/v1/groups/:id/expenses - percentage split', () => {
  it('accepts percentages that sum to 100', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('exp7@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Rent',
      amount: 1000,
      paidBy: creatorMemberId,
      splitType: 'percentage',
      shares: [
        { groupMemberId: creatorMemberId, percentage: 60 },
        { groupMemberId: placeholderMemberId, percentage: 40 },
      ],
    })
    expect(res.status).toBe(201)
    const byMember = Object.fromEntries(res.body.data.shares.map((s) => [s.groupMemberId, s.amount]))
    expect(byMember[creatorMemberId]).toBe(600)
    expect(byMember[placeholderMemberId]).toBe(400)
  })

  it('rejects percentages that do not sum to 100', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('exp8@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Rent',
      amount: 1000,
      paidBy: creatorMemberId,
      splitType: 'percentage',
      shares: [
        { groupMemberId: creatorMemberId, percentage: 60 },
        { groupMemberId: placeholderMemberId, percentage: 30 },
      ],
    })
    expect(res.status).toBe(400)
  })
})

describe('GET /api/v1/groups/:id/expenses', () => {
  it('lists expenses newest first with shares attached', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp9@example.com')
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'First', amount: 10, paidBy: creatorMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Second', amount: 20, paidBy: creatorMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    const res = await agent.get(`/api/v1/groups/${groupId}/expenses`)
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(2)
    expect(res.body.data[0].shares).toHaveLength(1)
  })

  it('403s a non-member listing expenses', async () => {
    const { groupId } = await setupGroupWithTwoMembers('exp10@example.com')
    const other = await registerAndLogin('expother10@example.com')
    const res = await other.get(`/api/v1/groups/${groupId}/expenses`)
    expect(res.status).toBe(403)
  })
})

describe('PUT /api/v1/groups/:id/expenses/:expenseId', () => {
  it('updates description/category/date but not amount or split', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp11@example.com')
    const create = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Original', amount: 10, paidBy: creatorMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    const res = await agent.put(`/api/v1/groups/${groupId}/expenses/${create.body.data.id}`).send({ description: 'Updated', category: 'food' })
    expect(res.status).toBe(200)
    expect(res.body.data.description).toBe('Updated')
    expect(res.body.data.category).toBe('food')
    expect(res.body.data.amount).toBe(10)
  })

  it('403s a member who did not log the expense and is not the group creator', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp12@example.com')
    const create = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Original', amount: 10, paidBy: creatorMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    const friend = await registerAndLogin('expfriend12@example.com')
    await agent.post(`/api/v1/groups/${groupId}/members`).send({ email: 'expfriend12@example.com' })
    const res = await friend.put(`/api/v1/groups/${groupId}/expenses/${create.body.data.id}`).send({ description: 'Hijacked' })
    expect(res.status).toBe(403)
  })

  it('404s an expense id that belongs to a different group', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp13@example.com')
    const other = await agent.post('/api/v1/groups').send({ name: 'Other', groupType: 'friends' })
    const create = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'X', amount: 10, paidBy: creatorMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    const res = await agent.put(`/api/v1/groups/${other.body.data.id}/expenses/${create.body.data.id}`).send({ description: 'Y' })
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/v1/groups/:id/expenses/:expenseId', () => {
  it('deletes an expense and its shares', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('exp14@example.com')
    const create = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'X', amount: 10, paidBy: creatorMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    const del = await agent.delete(`/api/v1/groups/${groupId}/expenses/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get(`/api/v1/groups/${groupId}/expenses`)
    expect(list.body.data).toHaveLength(0)
  })

  it('the group creator can delete an expense logged by another member', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('exp15@example.com')
    const friend = await registerAndLogin('expfriend15@example.com')
    await agent.post(`/api/v1/groups/${groupId}/members`).send({ email: 'expfriend15@example.com' })
    const create = await friend.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Friend paid', amount: 10, paidBy: placeholderMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    const del = await agent.delete(`/api/v1/groups/${groupId}/expenses/${create.body.data.id}`)
    expect(del.status).toBe(200)
  })
})

describe('POST /api/v1/groups/:id/expenses - item split (Phase 9 Slice 3)', () => {
  it('splits each item among only its assigned members and sums per member across items', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('expitem1@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Restaurant',
      amount: 30,
      paidBy: creatorMemberId,
      splitType: 'item',
      items: [
        { name: 'Pizza', amount: 20, memberIds: [creatorMemberId, placeholderMemberId] },
        { name: 'Soda', amount: 10, memberIds: [placeholderMemberId] },
      ],
    })
    expect(res.status).toBe(201)
    const byMember = Object.fromEntries(res.body.data.shares.map((s) => [s.groupMemberId, s.amount]))
    expect(byMember[creatorMemberId]).toBe(10)
    expect(byMember[placeholderMemberId]).toBe(20)
    expect(res.body.data.items).toHaveLength(2)
    const pizza = res.body.data.items.find((i) => i.name === 'Pizza')
    expect(pizza.memberIds.sort()).toEqual([creatorMemberId, placeholderMemberId].sort())
  })

  it('rejects item amounts that do not sum to the total', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('expitem2@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Restaurant',
      amount: 30,
      paidBy: creatorMemberId,
      splitType: 'item',
      items: [{ name: 'Pizza', amount: 20, memberIds: [creatorMemberId] }],
    })
    expect(res.status).toBe(400)
  })

  it('rejects an item assigned to a member outside the group', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('expitem3@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Restaurant',
      amount: 20,
      paidBy: creatorMemberId,
      splitType: 'item',
      items: [{ name: 'Pizza', amount: 20, memberIds: ['00000000-0000-0000-0000-000000000000'] }],
    })
    expect(res.status).toBe(400)
  })

  it('rejects sending `shares` for an item-split expense', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('expitem4@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Restaurant',
      amount: 20,
      paidBy: creatorMemberId,
      splitType: 'item',
      shares: [{ groupMemberId: creatorMemberId }],
    })
    expect(res.status).toBe(400)
  })

  it('rejects sending `items` for a non-item split', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('expitem5@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner',
      amount: 20,
      paidBy: creatorMemberId,
      splitType: 'equal',
      items: [{ name: 'Pizza', amount: 20, memberIds: [creatorMemberId] }],
    })
    expect(res.status).toBe(400)
  })

  it('rejects an item that lists the same member twice', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('expitem7@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Restaurant',
      amount: 20,
      paidBy: creatorMemberId,
      splitType: 'item',
      items: [{ name: 'Pizza', amount: 20, memberIds: [creatorMemberId, creatorMemberId] }],
    })
    expect(res.status).toBe(400)
  })

  it('an equal/exact/percentage expense has no items array', async () => {
    const { agent, groupId, creatorMemberId } = await setupGroupWithTwoMembers('expitem6@example.com')
    const create = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner', amount: 20, paidBy: creatorMemberId, splitType: 'equal', shares: [{ groupMemberId: creatorMemberId }],
    })
    expect(create.body.data.items).toBeUndefined()
    const list = await agent.get(`/api/v1/groups/${groupId}/expenses`)
    expect(list.body.data[0].items).toBeUndefined()
  })
})

describe('Splitly expenses are mirrored into the logging member\'s own books', () => {
  it('records only the logging member\'s share as a personal expense, linked to the group expense', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('mirror1@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Cash', type: 'cash', startingBalance: 1000 })
    const accountId = account.body.data.id

    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Dinner',
      amount: 1000,
      category: 'food',
      paidBy: creatorMemberId,
      accountId,
      splitType: 'equal',
      shares: [{ groupMemberId: creatorMemberId }, { groupMemberId: placeholderMemberId }],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.myShare).toBe(500)

    const list = await agent.get('/api/v1/spending-open')
    const mirrored = list.body.data.filter((t) => t.groupExpenseId === res.body.data.id)
    expect(mirrored).toHaveLength(1)
    expect(mirrored[0]).toMatchObject({ amount: 500, type: 'expense', category: 'food', accountId })

    await agent.put(`/api/v1/groups/${groupId}/expenses/${res.body.data.id}`).send({ description: 'Team dinner' })
    const afterEdit = await agent.get('/api/v1/spending-open')
    expect(afterEdit.body.data.find((t) => t.groupExpenseId === res.body.data.id).vendor).toBe('Team dinner')

    await agent.delete(`/api/v1/groups/${groupId}/expenses/${res.body.data.id}`)
    const afterDelete = await agent.get('/api/v1/spending-open')
    expect(afterDelete.body.data.filter((t) => t.groupExpenseId === res.body.data.id)).toHaveLength(0)
  })

  it('records nothing when the logging member has no share in the expense', async () => {
    const { agent, groupId, creatorMemberId, placeholderMemberId } = await setupGroupWithTwoMembers('mirror2@example.com')
    const res = await agent.post(`/api/v1/groups/${groupId}/expenses`).send({
      description: 'Their lunch',
      amount: 40,
      paidBy: creatorMemberId,
      splitType: 'equal',
      shares: [{ groupMemberId: placeholderMemberId }],
    })
    expect(res.status).toBe(201)
    const list = await agent.get('/api/v1/spending-open')
    expect(list.body.data.filter((t) => t.groupExpenseId)).toHaveLength(0)
  })
})

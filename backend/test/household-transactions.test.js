import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections, verifyAllEmails } from './setup.js'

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

async function makeHouseholdWithMember(ownerEmail, memberEmail, role) {
  const { agent: owner } = await registerAndLogin(ownerEmail)
  const { agent: member, userId: memberId } = await registerAndLogin(memberEmail)
  const create = await owner.post('/api/v1/households').send({ name: 'Tx Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, member, memberId, householdId }
}

describe('private vs shared transactions', () => {
  it('a private expense is invisible to household members', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('privowner@example.com', 'privmember@example.com', 'adult_member')
    await owner.post('/api/v1/spending-open').send({ vendor: 'Personal Shop', category: 'shopping', amount: 50 })

    const householdFeed = await member.get(`/api/v1/households/${householdId}/transactions`)
    expect(householdFeed.body.data).toHaveLength(0)

    const ownerPersonalList = await owner.get('/api/v1/spending-open')
    expect(ownerPersonalList.body.data).toHaveLength(1)
  })

  it('a shared expense appears in the household feed for all members', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('shrowner@example.com', 'shrmember@example.com', 'adult_member')
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'groceries', amount: 100, householdId })
    expect(create.status).toBe(201)
    expect(create.body.data.householdId).toBe(householdId)

    const feed = await member.get(`/api/v1/households/${householdId}/transactions`)
    expect(feed.body.data).toHaveLength(1)
    expect(feed.body.data[0].vendor).toBe('Groceries')
  })

  it('cannot create a shared expense in a household you do not belong to', async () => {
    const { agent: owner } = await registerAndLogin('outsider-owner@example.com')
    const { agent: outsider } = await registerAndLogin('tx-outsider@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family N' })

    const res = await outsider.post('/api/v1/spending-open').send({
      vendor: 'Sneaky', category: 'food', amount: 10, householdId: create.body.data.id,
    })
    expect(res.status).toBe(403)
  })

  it('a read_only_member cannot create a shared expense', async () => {
    const { member, householdId } = await makeHouseholdWithMember('rowowner@example.com', 'rowmember@example.com', 'read_only_member')
    const res = await member.post('/api/v1/spending-open').send({
      vendor: 'Should Fail', category: 'food', amount: 10, householdId,
    })
    expect(res.status).toBe(403)
  })

  it('an adult_member can edit a shared expense another member created', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('editowner@example.com', 'editmember@example.com', 'adult_member')
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Utilities', category: 'bills', amount: 200, householdId })
    const expenseId = create.body.data.id

    const edit = await member.put(`/api/v1/spending-open/${expenseId}`).send({ amount: 250 })
    expect(edit.status).toBe(200)
    expect(edit.body.data.amount).toBe(250)
  })

  it('PR-Phase 3/4: two members editing the same shared expense at once - the second, opted-in save gets a 409 conflict, not a silent overwrite', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('conflictowner@example.com', 'conflictmember@example.com', 'adult_member')
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Shared Bill', category: 'bills', amount: 200, householdId })
    const expenseId = create.body.data.id
    const originalUpdatedAt = create.body.data.updatedAt

    const ownerEdit = await owner.put(`/api/v1/spending-open/${expenseId}`).send({ amount: 250 })
    expect(ownerEdit.status).toBe(200)

    const memberEdit = await member.put(`/api/v1/spending-open/${expenseId}`).send({
      amount: 999, expectedUpdatedAt: originalUpdatedAt,
    })
    expect(memberEdit.status).toBe(409)
    expect(memberEdit.body.error.details.currentTransaction.amount).toBe(250)

    const final = await owner.get('/api/v1/spending-open')
    expect(final.body.data.find((e) => e.id === expenseId).amount).toBe(250)
  })

  it('PR-Phase 3/4: a caller that does not send expectedUpdatedAt keeps today\'s unconditional last-write-wins behavior', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('noconflictowner@example.com', 'noconflictmember@example.com', 'adult_member')
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Shared Bill', category: 'bills', amount: 200, householdId })
    const expenseId = create.body.data.id

    await owner.put(`/api/v1/spending-open/${expenseId}`).send({ amount: 250 })
    const memberEdit = await member.put(`/api/v1/spending-open/${expenseId}`).send({ amount: 999 })
    expect(memberEdit.status).toBe(200)
    expect(memberEdit.body.data.amount).toBe(999)
  })

  it('a limited_member cannot edit a shared expense someone else created', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('limeditowner@example.com', 'limeditmember@example.com', 'limited_member')
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 500, householdId })

    const edit = await member.put(`/api/v1/spending-open/${create.body.data.id}`).send({ amount: 600 })
    expect(edit.status).toBe(404) 
  })

  it('a limited_member cannot delete a shared expense someone else created', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('limdelowner@example.com', 'limdelmember@example.com', 'limited_member')
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Insurance', category: 'bills', amount: 300, householdId })

    const del = await member.delete(`/api/v1/spending-open/${create.body.data.id}`)
    expect(del.status).toBe(404)

    const stillThere = await owner.get('/api/v1/spending-open')
    expect(stillThere.body.data.find((e) => e.id === create.body.data.id)).toBeDefined()
  })

  it('an adult_member of household A cannot edit or delete a transaction shared to household B', async () => {
    const { owner: ownerA, member: memberA, householdId: householdAId } = await makeHouseholdWithMember('crossowner-a@example.com', 'crossmember-a@example.com', 'adult_member')
    const { agent: ownerB } = await registerAndLogin('crossowner-b@example.com')
    const householdB = await ownerB.post('/api/v1/households').send({ name: 'Household B' })
    const create = await ownerB.post('/api/v1/spending-open').send({ vendor: 'Household B Expense', category: 'food', amount: 60, householdId: householdB.body.data.id })

    const edit = await memberA.put(`/api/v1/spending-open/${create.body.data.id}`).send({ amount: 999 })
    expect(edit.status).toBe(404)

    const del = await memberA.delete(`/api/v1/spending-open/${create.body.data.id}`)
    expect(del.status).toBe(404)

    void ownerA
    void householdAId
  })

  it('a limited_member can still create and edit their own shared expense', async () => {
    const { member, householdId } = await makeHouseholdWithMember('limownowner@example.com', 'limownmember@example.com', 'limited_member')
    const create = await member.post('/api/v1/spending-open').send({ vendor: 'My Contribution', category: 'groceries', amount: 30, householdId })
    expect(create.status).toBe(201)

    const edit = await member.put(`/api/v1/spending-open/${create.body.data.id}`).send({ amount: 35 })
    expect(edit.status).toBe(200)
  })

  it('a non-member cannot view the household transaction feed', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('feedowner@example.com', 'feedmember@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('feed-outsider@example.com')
    await owner.post('/api/v1/spending-open').send({ vendor: 'Shared Thing', category: 'food', amount: 20, householdId })

    const res = await outsider.get(`/api/v1/households/${householdId}/transactions`)
    expect(res.status).toBe(403)
  })

  it('cannot re-share an expense to a household you do not belong to via update', async () => {
    const { agent: owner } = await registerAndLogin('resharowner@example.com')
    const { agent: otherOwner } = await registerAndLogin('otherhousehold@example.com')
    const otherHousehold = await otherOwner.post('/api/v1/households').send({ name: 'Not Yours' })
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Mine', category: 'food', amount: 15 })

    const res = await owner.put(`/api/v1/spending-open/${create.body.data.id}`).send({ householdId: otherHousehold.body.data.id })
    expect(res.status).toBe(403)
  })

  it('unsharing (setting householdId back to null) works for the creator', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('unshareowner@example.com', 'unsharemember@example.com', 'adult_member')
    const create = await owner.post('/api/v1/spending-open').send({ vendor: 'Temp Shared', category: 'food', amount: 40, householdId })

    const unshare = await owner.put(`/api/v1/spending-open/${create.body.data.id}`).send({ householdId: null })
    expect(unshare.status).toBe(200)
    expect(unshare.body.data.householdId).toBeUndefined()
  })
})

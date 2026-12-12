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
  const create = await owner.post('/api/v1/households').send({ name: 'Subscriptions Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, member, memberId, householdId }
}

async function createSubscription(agent, householdId, overrides = {}) {
  return agent.post(`/api/v1/households/${householdId}/subscriptions`).send({
    name: 'Netflix',
    provider: 'Netflix Inc.',
    category: 'entertainment',
    amount: 15.99,
    billingCycle: 'monthly',
    nextBillingDate: '2026-10-01',
    ...overrides,
  })
}

describe('household subscriptions', () => {
  it('undo does not move a renewal date that the payment left alone', async () => {
    const { agent: owner } = await registerAndLogin('subearly-owner@example.com')
    const created = await owner.post('/api/v1/households').send({ name: 'Early Payers' })
    const householdId = created.body.data.id
    const now = new Date()
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 5))
    const renewal = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, '0')}-05`
    const sub = await owner.post(`/api/v1/households/${householdId}/subscriptions`).send({ name: 'Bongo', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: renewal })
    const id = sub.body.data.id

    await owner.post(`/api/v1/households/${householdId}/subscriptions/${id}/pay`).send({})
    await owner.delete(`/api/v1/households/${householdId}/subscriptions/${id}/payments`)
    const list = await owner.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.body.data.find((x) => x.id === id).nextBillingDate).toBe(renewal)
  })

  it('an adult_member (owner) can create a subscription and any member can view it', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('subowner1@example.com', 'submember1@example.com', 'read_only_member')
    const create = await createSubscription(owner, householdId)
    expect(create.status).toBe(201)
    expect(create.body.data.name).toBe('Netflix')
    expect(create.body.data.provider).toBe('Netflix Inc.')
    expect(create.body.data.nextBillingDate).toBe('2026-10-01')

    const list = await member.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.status).toBe(200)
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].paidForCurrentCycle).toBe(false)
  })

  it('a limited_member cannot create a subscription', async () => {
    const { member, householdId } = await makeHouseholdWithMember('subowner2@example.com', 'submember2@example.com', 'limited_member')
    const res = await createSubscription(member, householdId)
    expect(res.status).toBe(403)
  })

  it('a non-member cannot view, create, or pay subscriptions', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('subowner3@example.com', 'submember3@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('suboutsider3@example.com')
    const create = await createSubscription(owner, householdId)

    const list = await outsider.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.status).toBe(403)
    const createAttempt = await createSubscription(outsider, householdId)
    expect(createAttempt.status).toBe(403)
    const payAttempt = await outsider.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})
    expect(payAttempt.status).toBe(403)
  })

  it('a limited_member can mark a subscription paid for its current cycle', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('subowner4@example.com', 'submember4@example.com', 'limited_member')
    const create = await createSubscription(owner, householdId)

    const pay = await member.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(201)
    expect(pay.body.data.amount).toBe(15.99)

    const list = await owner.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.body.data[0].paidForCurrentCycle).toBe(true)
    expect(list.body.data[0].currentPayment.amount).toBe(15.99)
  })

  it('a read_only_member cannot mark a subscription paid', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('subowner5@example.com', 'submember5@example.com', 'read_only_member')
    const create = await createSubscription(owner, householdId)
    const pay = await member.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(403)
  })

  it('paying the same subscription twice for the same cycle is rejected', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('subowner6@example.com', 'submember6@example.com', 'adult_member')
    const create = await createSubscription(owner, householdId)
    const first = await owner.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})
    expect(first.status).toBe(201)
    const second = await owner.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})
    expect(second.status).toBe(400)
  })

  it('a member can undo their own payment', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('subowner7@example.com', 'submember7@example.com', 'limited_member')
    const create = await createSubscription(owner, householdId)
    await member.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})

    const undo = await member.delete(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/payments`)
    expect(undo.status).toBe(200)

    const list = await owner.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.body.data[0].paidForCurrentCycle).toBe(false)
  })

  it('a limited_member cannot undo another member\'s payment, but an adult_member can', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('subowner8@example.com', 'submember8@example.com', 'limited_member')
    const create = await createSubscription(owner, householdId)
    await owner.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})

    const deniedUndo = await member.delete(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/payments`)
    expect(deniedUndo.status).toBe(403)

    const allowedUndo = await owner.delete(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/payments`)
    expect(allowedUndo.status).toBe(200)
  })

  it('an adult_member can update a subscription (including clearing provider); a limited_member cannot update at all', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('subowner9@example.com', 'submember9@example.com', 'limited_member')
    const create = await createSubscription(owner, householdId)

    const deniedUpdate = await member.put(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}`).send({ amount: 20 })
    expect(deniedUpdate.status).toBe(403)

    const update = await owner.put(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}`).send({ amount: 20, provider: null, isActive: false })
    expect(update.status).toBe(200)
    expect(update.body.data.amount).toBe(20)
    expect(update.body.data.provider).toBeUndefined()
    expect(update.body.data.isActive).toBe(false)
  })

  it('an adult_member can delete a subscription', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('subowner10@example.com', 'submember10@example.com', 'adult_member')
    const create = await createSubscription(owner, householdId)
    const del = await owner.delete(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await owner.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.body.data).toHaveLength(0)
  })

  it('a subscription from household A cannot be updated, paid, undone, or deleted via household B\'s URL', async () => {
    const { owner: ownerA, householdId: householdAId } = await makeHouseholdWithMember('subowner11a@example.com', 'submember11a@example.com', 'adult_member')
    const { agent: ownerB } = await registerAndLogin('subowner11b@example.com')
    const householdB = await ownerB.post('/api/v1/households').send({ name: 'Household B' })
    const subscription = await createSubscription(ownerA, householdAId)

    const update = await ownerB.put(`/api/v1/households/${householdB.body.data.id}/subscriptions/${subscription.body.data.id}`).send({ amount: 1 })
    expect(update.status).toBe(404)
    const pay = await ownerB.post(`/api/v1/households/${householdB.body.data.id}/subscriptions/${subscription.body.data.id}/pay`).send({})
    expect(pay.status).toBe(404)
    const undo = await ownerB.delete(`/api/v1/households/${householdB.body.data.id}/subscriptions/${subscription.body.data.id}/payments`)
    expect(undo.status).toBe(404)
    const del = await ownerB.delete(`/api/v1/households/${householdB.body.data.id}/subscriptions/${subscription.body.data.id}`)
    expect(del.status).toBe(404)
  })

  it('rejects an unknown category, an invalid billing cycle, and a calendar-invalid next billing date', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('subowner12@example.com', 'submember12@example.com', 'adult_member')
    const badCategory = await createSubscription(owner, householdId, { category: 'crypto' })
    expect(badCategory.status).toBe(400)
    const badCycle = await createSubscription(owner, householdId, { billingCycle: 'weekly' })
    expect(badCycle.status).toBe(400)
    const badDate = await createSubscription(owner, householdId, { nextBillingDate: '2026-02-30' })
    expect(badDate.status).toBe(400)
  })

  it('a yearly subscription tracks its current cycle at year granularity', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('subowner13@example.com', 'submember13@example.com', 'adult_member')
    const create = await createSubscription(owner, householdId, { name: 'Amazon Prime', billingCycle: 'yearly', nextBillingDate: '2027-03-15' })

    const pay = await owner.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(201)

    const list = await owner.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.body.data[0].paidForCurrentCycle).toBe(true)

    const second = await owner.post(`/api/v1/households/${householdId}/subscriptions/${create.body.data.id}/pay`).send({})
    expect(second.status).toBe(400)
  })

  it('nextBillingDate round-trips exactly as given (date-parsing regression guard)', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('subowner14@example.com', 'submember14@example.com', 'adult_member')
    const create = await createSubscription(owner, householdId, { nextBillingDate: '2027-01-01' })
    expect(create.body.data.nextBillingDate).toBe('2027-01-01')
    const list = await owner.get(`/api/v1/households/${householdId}/subscriptions`)
    expect(list.body.data[0].nextBillingDate).toBe('2027-01-01')
  })
})

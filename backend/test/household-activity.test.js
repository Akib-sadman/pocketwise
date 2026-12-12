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
  const { agent: owner, userId: ownerId } = await registerAndLogin(ownerEmail)
  const { agent: member, userId: memberId } = await registerAndLogin(memberEmail)
  const create = await owner.post('/api/v1/households').send({ name: 'Activity Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, ownerId, member, memberId, householdId }
}

describe('GET /api/v1/households/:id/activity', () => {
  it('a read_only_member can view it; a non-member cannot', async () => {
    const { member, householdId } = await makeHouseholdWithMember('actowner1@example.com', 'actmember1@example.com', 'read_only_member')
    const view = await member.get(`/api/v1/households/${householdId}/activity`)
    expect(view.status).toBe(200)
    expect(view.body.data).toEqual([])

    const { agent: outsider } = await registerAndLogin('actoutsider1@example.com')
    const denied = await outsider.get(`/api/v1/households/${householdId}/activity`)
    expect(denied.status).toBe(403)
  })

  it('merges a transaction, a paid bill, a paid subscription, and a contribution into one sorted feed', async () => {
    const { owner, ownerId, householdId } = await makeHouseholdWithMember('actowner2@example.com', 'actmember2@example.com', 'adult_member')

    await owner.post('/api/v1/spending-open').send({ vendor: 'Groceries run', category: 'groceries', amount: 150, householdId })

    const bill = await owner.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Internet', category: 'bills', amount: 60, dueDay: 5 })
    await owner.post(`/api/v1/households/${householdId}/bills/${bill.body.data.id}/pay`).send({})

    const sub = await owner.post(`/api/v1/households/${householdId}/subscriptions`).send({
      name: 'Streaming Service', category: 'entertainment', amount: 15, billingCycle: 'monthly', nextBillingDate: '2026-10-01',
    })
    await owner.post(`/api/v1/households/${householdId}/subscriptions/${sub.body.data.id}/pay`).send({})

    await owner.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 400 })

    const res = await owner.get(`/api/v1/households/${householdId}/activity`)
    expect(res.status).toBe(200)
    const types = res.body.data.map((e) => e.type).sort()
    expect(types).toEqual(['bill_payment', 'contribution', 'subscription_payment', 'transaction'])

    const transactionEvent = res.body.data.find((e) => e.type === 'transaction')
    expect(transactionEvent.description).toBe('Groceries run')
    expect(transactionEvent.amount).toBe(150)
    expect(transactionEvent.actorName).toBe('Test User')

    const billEvent = res.body.data.find((e) => e.type === 'bill_payment')
    expect(billEvent.description).toBe('Internet paid')
    expect(billEvent.amount).toBe(60)

    const subEvent = res.body.data.find((e) => e.type === 'subscription_payment')
    expect(subEvent.description).toBe('Streaming Service paid')
    expect(subEvent.amount).toBe(15)

    const contributionEvent = res.body.data.find((e) => e.type === 'contribution')
    expect(contributionEvent.amount).toBe(400)
    expect(contributionEvent.actorName).toBe('Test User')

    const timestamps = res.body.data.map((e) => new Date(e.occurredAt).getTime())
    expect(timestamps).toEqual([...timestamps].sort((a, b) => b - a))
  })

  it('a contribution recorded for another member attributes actorName to that member, not the recorder', async () => {
    const { owner, member, memberId, householdId } = await makeHouseholdWithMember('actowner3@example.com', 'actmember3@example.com', 'admin')
    await owner.post(`/api/v1/households/${householdId}/contributions`).send({ userId: memberId, amount: 100 })

    const res = await member.get(`/api/v1/households/${householdId}/activity`)
    const contributionEvent = res.body.data.find((e) => e.type === 'contribution')
    expect(contributionEvent.actorName).toBe('Test User')
  })

  it("an inactive bill's past payment history still appears", async () => {
    const { owner, householdId } = await makeHouseholdWithMember('actowner4@example.com', 'actmember4@example.com', 'adult_member')
    const bill = await owner.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Old Gym', category: 'other', amount: 40, dueDay: 1 })
    await owner.post(`/api/v1/households/${householdId}/bills/${bill.body.data.id}/pay`).send({})
    await owner.put(`/api/v1/households/${householdId}/bills/${bill.body.data.id}`).send({ isActive: false })

    const res = await owner.get(`/api/v1/households/${householdId}/activity`)
    const billEvent = res.body.data.find((e) => e.type === 'bill_payment')
    expect(billEvent).toBeTruthy()
    expect(billEvent.description).toBe('Old Gym paid')
  })
})

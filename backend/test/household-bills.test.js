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
  const create = await owner.post('/api/v1/households').send({ name: 'Bills Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, member, memberId, householdId }
}

async function createBill(agent, householdId, overrides = {}) {
  return agent.post(`/api/v1/households/${householdId}/bills`).send({
    name: 'Rent',
    category: 'bills',
    amount: 1200,
    dueDay: 1,
    ...overrides,
  })
}

describe('household bills', () => {
  it('an adult_member (owner) can create a bill and any member can view it', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('billowner1@example.com', 'billmember1@example.com', 'read_only_member')
    const create = await createBill(owner, householdId)
    expect(create.status).toBe(201)
    expect(create.body.data.name).toBe('Rent')
    expect(create.body.data.amount).toBe(1200)

    const list = await member.get(`/api/v1/households/${householdId}/bills`)
    expect(list.status).toBe(200)
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].paidThisPeriod).toBe(false)
  })

  it('a limited_member cannot create a bill', async () => {
    const { member, householdId } = await makeHouseholdWithMember('billowner2@example.com', 'billmember2@example.com', 'limited_member')
    const res = await createBill(member, householdId)
    expect(res.status).toBe(403)
  })

  it('a non-member cannot view, create, or pay bills', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('billowner3@example.com', 'billmember3@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('billoutsider3@example.com')
    const create = await createBill(owner, householdId)

    const list = await outsider.get(`/api/v1/households/${householdId}/bills`)
    expect(list.status).toBe(403)
    const createAttempt = await createBill(outsider, householdId)
    expect(createAttempt.status).toBe(403)
    const payAttempt = await outsider.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({})
    expect(payAttempt.status).toBe(403)
  })

  it('a limited_member can mark a bill paid, and it shows up as paid for the current period', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('billowner4@example.com', 'billmember4@example.com', 'limited_member')
    const create = await createBill(owner, householdId)

    const pay = await member.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(201)
    expect(pay.body.data.amount).toBe(1200)

    const list = await owner.get(`/api/v1/households/${householdId}/bills`)
    expect(list.body.data[0].paidThisPeriod).toBe(true)
    expect(list.body.data[0].currentPayment.amount).toBe(1200)
  })

  it('a read_only_member cannot mark a bill paid', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('billowner5@example.com', 'billmember5@example.com', 'read_only_member')
    const create = await createBill(owner, householdId)
    const pay = await member.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(403)
  })

  it('paying the same bill twice for the same period is rejected', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('billowner6@example.com', 'billmember6@example.com', 'adult_member')
    const create = await createBill(owner, householdId)
    const first = await owner.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({})
    expect(first.status).toBe(201)
    const second = await owner.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({})
    expect(second.status).toBe(400)
  })

  it('a member can undo their own payment', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('billowner7@example.com', 'billmember7@example.com', 'limited_member')
    const create = await createBill(owner, householdId)
    await member.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({})

    const undo = await member.delete(`/api/v1/households/${householdId}/bills/${create.body.data.id}/payments`)
    expect(undo.status).toBe(200)

    const list = await owner.get(`/api/v1/households/${householdId}/bills`)
    expect(list.body.data[0].paidThisPeriod).toBe(false)
  })

  it('a limited_member cannot undo another member\'s payment, but an adult_member can', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('billowner8@example.com', 'billmember8@example.com', 'limited_member')
    const create = await createBill(owner, householdId)
    await owner.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({})

    const deniedUndo = await member.delete(`/api/v1/households/${householdId}/bills/${create.body.data.id}/payments`)
    expect(deniedUndo.status).toBe(403)

    const allowedUndo = await owner.delete(`/api/v1/households/${householdId}/bills/${create.body.data.id}/payments`)
    expect(allowedUndo.status).toBe(200)
  })

  it('an adult_member can update a bill; a limited_member cannot', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('billowner9@example.com', 'billmember9@example.com', 'limited_member')
    const create = await createBill(owner, householdId)

    const deniedUpdate = await member.put(`/api/v1/households/${householdId}/bills/${create.body.data.id}`).send({ amount: 1500 })
    expect(deniedUpdate.status).toBe(403)

    const update = await owner.put(`/api/v1/households/${householdId}/bills/${create.body.data.id}`).send({ amount: 1500, isActive: false })
    expect(update.status).toBe(200)
    expect(update.body.data.amount).toBe(1500)
    expect(update.body.data.isActive).toBe(false)
  })

  it('an adult_member can delete a bill', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('billowner10@example.com', 'billmember10@example.com', 'adult_member')
    const create = await createBill(owner, householdId)
    const del = await owner.delete(`/api/v1/households/${householdId}/bills/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await owner.get(`/api/v1/households/${householdId}/bills`)
    expect(list.body.data).toHaveLength(0)
  })

  it('a bill from household A cannot be updated, paid, or deleted via household B\'s URL', async () => {
    const { owner: ownerA, householdId: householdAId } = await makeHouseholdWithMember('billowner11a@example.com', 'billmember11a@example.com', 'adult_member')
    const { agent: ownerB } = await registerAndLogin('billowner11b@example.com')
    const householdB = await ownerB.post('/api/v1/households').send({ name: 'Household B' })
    const bill = await createBill(ownerA, householdAId)

    const update = await ownerB.put(`/api/v1/households/${householdB.body.data.id}/bills/${bill.body.data.id}`).send({ amount: 1 })
    expect(update.status).toBe(404)
    const pay = await ownerB.post(`/api/v1/households/${householdB.body.data.id}/bills/${bill.body.data.id}/pay`).send({})
    expect(pay.status).toBe(404)
    const del = await ownerB.delete(`/api/v1/households/${householdB.body.data.id}/bills/${bill.body.data.id}`)
    expect(del.status).toBe(404)

    const undo = await ownerB.delete(`/api/v1/households/${householdB.body.data.id}/bills/${bill.body.data.id}/payments`)
    expect(undo.status).toBe(404)
  })

  it('rejects an unknown category and an out-of-range due day', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('billowner12@example.com', 'billmember12@example.com', 'adult_member')
    const badCategory = await createBill(owner, householdId, { category: 'crypto' })
    expect(badCategory.status).toBe(400)
    const badDueDay = await createBill(owner, householdId, { dueDay: 32 })
    expect(badDueDay.status).toBe(400)
  })

  it('rejects a regex-shaped but calendar-invalid period instead of erroring', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('billowner13@example.com', 'billmember13@example.com', 'adult_member')
    const create = await createBill(owner, householdId)

    const badMonth = await owner.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({ period: '2026-13-01' })
    expect(badMonth.status).toBe(400)
    const badDay = await owner.post(`/api/v1/households/${householdId}/bills/${create.body.data.id}/pay`).send({ period: '2026-02-30' })
    expect(badDay.status).toBe(400)
  })
})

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
  const create = await owner.post('/api/v1/households').send({ name: 'Budget Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, member, memberId, householdId }
}

describe('household budgets', () => {
  it('a fresh household reports all-zero budgets to any member', async () => {
    const { member, householdId } = await makeHouseholdWithMember('bowner1@example.com', 'bmember1@example.com', 'read_only_member')
    const res = await member.get(`/api/v1/households/${householdId}/budgets`)
    expect(res.status).toBe(200)
    expect(res.body.data.totalBudget).toBe(0)
    expect(res.body.data.budgets.food).toBe(0)
  })

  it('the owner can set budgets and they persist', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('bowner2@example.com', 'bmember2@example.com', 'adult_member')
    const put = await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 300, groceries: 150 } })
    expect(put.status).toBe(200)
    expect(put.body.data.budgets.food).toBe(300)
    expect(put.body.data.budgets.groceries).toBe(150)
    expect(put.body.data.totalBudget).toBe(450)

    const get = await member.get(`/api/v1/households/${householdId}/budgets`)
    expect(get.body.data.budgets.food).toBe(300)
  })

  it('an adult_member (not just the owner) can set budgets', async () => {
    const { member, householdId } = await makeHouseholdWithMember('bowner3@example.com', 'bmember3@example.com', 'adult_member')
    const put = await member.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { bills: 200 } })
    expect(put.status).toBe(200)
    expect(put.body.data.budgets.bills).toBe(200)
  })

  it('a limited_member cannot set budgets', async () => {
    const { member, householdId } = await makeHouseholdWithMember('bowner4@example.com', 'bmember4@example.com', 'limited_member')
    const res = await member.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 100 } })
    expect(res.status).toBe(403)
  })

  it('a read_only_member cannot set budgets', async () => {
    const { member, householdId } = await makeHouseholdWithMember('bowner5@example.com', 'bmember5@example.com', 'read_only_member')
    const res = await member.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 100 } })
    expect(res.status).toBe(403)
  })

  it('a read_only_member can still view budgets', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('bowner6@example.com', 'bmember6@example.com', 'read_only_member')
    await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 80 } })
    const res = await member.get(`/api/v1/households/${householdId}/budgets`)
    expect(res.status).toBe(200)
    expect(res.body.data.budgets.food).toBe(80)
  })

  it('a non-member cannot view or set household budgets', async () => {
    const { householdId } = await makeHouseholdWithMember('bowner7@example.com', 'bmember7@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('boutsider7@example.com')

    const get = await outsider.get(`/api/v1/households/${householdId}/budgets`)
    expect(get.status).toBe(403)

    const put = await outsider.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 50 } })
    expect(put.status).toBe(403)
  })

  it('rejects an unknown budget category', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('bowner8@example.com', 'bmember8@example.com', 'adult_member')
    const res = await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { crypto: 100 } })
    expect(res.status).toBe(400)
  })

  it('rejects a negative budget value', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('bowner9@example.com', 'bmember9@example.com', 'adult_member')
    const res = await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: -10 } })
    expect(res.status).toBe(400)
  })

  it('a partial update only changes the mentioned categories', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('bowner10@example.com', 'bmember10@example.com', 'adult_member')
    await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 300, bills: 200 } })
    const second = await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 350 } })
    expect(second.body.data.budgets.food).toBe(350)
    expect(second.body.data.budgets.bills).toBe(200)
  })

  it('budgets set on household A are isolated from household B', async () => {
    const { owner: ownerA, householdId: householdAId } = await makeHouseholdWithMember('bowner11a@example.com', 'bmember11a@example.com', 'adult_member')
    const { agent: ownerB } = await registerAndLogin('bowner11b@example.com')
    const householdB = await ownerB.post('/api/v1/households').send({ name: 'Other Family' })

    await ownerA.put(`/api/v1/households/${householdAId}/budgets`).send({ budgets: { food: 500 } })
    const getB = await ownerB.get(`/api/v1/households/${householdB.body.data.id}/budgets`)
    expect(getB.body.data.budgets.food).toBe(0)
  })
})

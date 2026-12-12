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
  const create = await owner.post('/api/v1/households').send({ name: 'Contributions Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, ownerId, member, memberId, householdId }
}

describe('household contribution targets', () => {
  it('an adult_member (owner) can set a member\'s target and any member can view the summary', async () => {
    const { owner, member, memberId, householdId } = await makeHouseholdWithMember('contribowner1@example.com', 'contribmember1@example.com', 'read_only_member')
    const setTarget = await owner.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: 25000 })
    expect(setTarget.status).toBe(200)
    expect(setTarget.body.data.amount).toBe(25000)

    const summary = await member.get(`/api/v1/households/${householdId}/contributions`)
    expect(summary.status).toBe(200)
    const memberEntry = summary.body.data.members.find((m) => m.userId === memberId)
    expect(memberEntry.target).toBe(25000)
    expect(memberEntry.actual).toBe(0)
    expect(summary.body.data.householdTarget).toBe(25000)
  })

  it('a limited_member cannot set a target', async () => {
    const { member, memberId, householdId } = await makeHouseholdWithMember('contribowner2@example.com', 'contribmember2@example.com', 'limited_member')
    const res = await member.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: 100 })
    expect(res.status).toBe(403)
  })

  it('setting a target for a non-member user id is rejected', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('contribowner3@example.com', 'contribmember3@example.com', 'adult_member')
    const { userId: outsiderId } = await registerAndLogin('contriboutsider3@example.com')
    const res = await owner.put(`/api/v1/households/${householdId}/contributions/targets/${outsiderId}`).send({ amount: 100 })
    expect(res.status).toBe(400)
  })

  it('a non-member cannot view the summary, record a contribution, or set a target', async () => {
    const { owner, memberId, householdId } = await makeHouseholdWithMember('contribowner4@example.com', 'contribmember4@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('contriboutsider4@example.com')

    const summary = await outsider.get(`/api/v1/households/${householdId}/contributions`)
    expect(summary.status).toBe(403)
    const setTarget = await outsider.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: 100 })
    expect(setTarget.status).toBe(403)
    const record = await outsider.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 100 })
    expect(record.status).toBe(403)
  })
})

describe('household contribution ledger', () => {
  it('a limited_member can record their own contribution, and the summary reflects it', async () => {
    const { owner, member, memberId, householdId } = await makeHouseholdWithMember('contribowner5@example.com', 'contribmember5@example.com', 'limited_member')
    await owner.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: 1000 })

    const record = await member.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 400 })
    expect(record.status).toBe(201)
    expect(record.body.data.userId).toBe(memberId)

    const summary = await owner.get(`/api/v1/households/${householdId}/contributions`)
    const entry = summary.body.data.members.find((m) => m.userId === memberId)
    expect(entry.actual).toBe(400)
    expect(entry.remaining).toBe(600)
    expect(entry.percentComplete).toBe(40)
  })

  it('a limited_member cannot record a contribution for another member; an adult_member can', async () => {
    const { owner, ownerId, member, memberId, householdId } = await makeHouseholdWithMember('contribowner6@example.com', 'contribmember6@example.com', 'limited_member')

    const denied = await member.post(`/api/v1/households/${householdId}/contributions`).send({ userId: ownerId, amount: 100 })
    expect(denied.status).toBe(403)

    const allowed = await owner.post(`/api/v1/households/${householdId}/contributions`).send({ userId: memberId, amount: 100 })
    expect(allowed.status).toBe(201)
    expect(allowed.body.data.userId).toBe(memberId)
    expect(allowed.body.data.recordedBy).toBe(ownerId)
  })

  it('a read_only_member cannot record any contribution', async () => {
    const { member, householdId } = await makeHouseholdWithMember('contribowner7@example.com', 'contribmember7@example.com', 'read_only_member')
    const res = await member.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 100 })
    expect(res.status).toBe(403)
  })

  it('recording a contribution for a non-member user id is rejected', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('contribowner8@example.com', 'contribmember8@example.com', 'adult_member')
    const { userId: outsiderId } = await registerAndLogin('contriboutsider8@example.com')
    const res = await owner.post(`/api/v1/households/${householdId}/contributions`).send({ userId: outsiderId, amount: 100 })
    expect(res.status).toBe(400)
  })

  it('a member can remove their own recorded contribution', async () => {
    const { owner, member, memberId, householdId } = await makeHouseholdWithMember('contribowner9@example.com', 'contribmember9@example.com', 'limited_member')
    const record = await member.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 200 })

    const remove = await member.delete(`/api/v1/households/${householdId}/contributions/${record.body.data.id}`)
    expect(remove.status).toBe(200)

    const summary = await owner.get(`/api/v1/households/${householdId}/contributions`)
    const entry = summary.body.data.members.find((m) => m.userId === memberId)
    expect(entry.actual).toBe(0)
  })

  it('a limited_member cannot remove a contribution recorded by someone else, but an adult_member can', async () => {
    const { owner, member, memberId, householdId } = await makeHouseholdWithMember('contribowner10@example.com', 'contribmember10@example.com', 'limited_member')
    const record = await owner.post(`/api/v1/households/${householdId}/contributions`).send({ userId: memberId, amount: 150 })

    const denied = await member.delete(`/api/v1/households/${householdId}/contributions/${record.body.data.id}`)
    expect(denied.status).toBe(403)

    const allowed = await owner.delete(`/api/v1/households/${householdId}/contributions/${record.body.data.id}`)
    expect(allowed.status).toBe(200)
  })

  it('a contribution from household A cannot be removed via household B\'s URL', async () => {
    const { owner: ownerA, householdId: householdAId } = await makeHouseholdWithMember('contribowner11a@example.com', 'contribmember11a@example.com', 'adult_member')
    const { agent: ownerB } = await registerAndLogin('contribowner11b@example.com')
    const householdB = await ownerB.post('/api/v1/households').send({ name: 'Household B' })
    const record = await ownerA.post(`/api/v1/households/${householdAId}/contributions`).send({ amount: 100 })

    const remove = await ownerB.delete(`/api/v1/households/${householdB.body.data.id}/contributions/${record.body.data.id}`)
    expect(remove.status).toBe(404)
  })

  it('household totals sum correctly across multiple members', async () => {
    const { owner, ownerId, member, memberId, householdId } = await makeHouseholdWithMember('contribowner12@example.com', 'contribmember12@example.com', 'adult_member')
    await owner.put(`/api/v1/households/${householdId}/contributions/targets/${ownerId}`).send({ amount: 40000 })
    await owner.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: 25000 })
    await owner.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 40000 })
    await member.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 10000 })

    const summary = await owner.get(`/api/v1/households/${householdId}/contributions`)
    expect(summary.body.data.householdTarget).toBe(65000)
    expect(summary.body.data.householdActual).toBe(50000)
  })

  it('sums many small contributions without floating-point drift (cents-based summation regression guard)', async () => {
    const { owner, memberId, householdId } = await makeHouseholdWithMember('contribowner14@example.com', 'contribmember14@example.com', 'adult_member')
    await owner.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: 100 })
    for (let i = 0; i < 5; i++) {
      await owner.post(`/api/v1/households/${householdId}/contributions`).send({ userId: memberId, amount: 0.01 })
    }
    const summary = await owner.get(`/api/v1/households/${householdId}/contributions`)
    const entry = summary.body.data.members.find((m) => m.userId === memberId)
    expect(entry.actual).toBe(0.05)
    expect(summary.body.data.householdActual).toBe(0.05)
  })

  it('rejects a negative target amount, a non-positive contribution amount, and a calendar-invalid period', async () => {
    const { owner, memberId, householdId } = await makeHouseholdWithMember('contribowner13@example.com', 'contribmember13@example.com', 'adult_member')
    const badTarget = await owner.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: -1 })
    expect(badTarget.status).toBe(400)
    const badAmount = await owner.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 0 })
    expect(badAmount.status).toBe(400)
    const badPeriod = await owner.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 100, period: '2026-02-30' })
    expect(badPeriod.status).toBe(400)
  })
})

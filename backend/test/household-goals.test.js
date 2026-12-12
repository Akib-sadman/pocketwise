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
  const create = await owner.post('/api/v1/households').send({ name: 'Goals Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, member, memberId, householdId }
}

async function createGoal(agent, householdId, overrides = {}) {
  return agent.post(`/api/v1/households/${householdId}/goals`).send({
    name: 'Vacation Fund',
    targetAmount: 2000,
    ...overrides,
  })
}

describe('household savings goals', () => {
  it('an adult_member (owner) can create a goal and any member can view it', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('goalowner1@example.com', 'goalmember1@example.com', 'read_only_member')
    const create = await createGoal(owner, householdId)
    expect(create.status).toBe(201)
    expect(create.body.data.name).toBe('Vacation Fund')
    expect(create.body.data.targetAmount).toBe(2000)
    expect(create.body.data.targetDate).toBeNull()

    const list = await member.get(`/api/v1/households/${householdId}/goals`)
    expect(list.status).toBe(200)
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].savedAmount).toBe(0)
    expect(list.body.data[0].percentComplete).toBe(0)
    expect(list.body.data[0].isAchieved).toBe(false)
  })

  it('a limited_member cannot create a goal', async () => {
    const { member, householdId } = await makeHouseholdWithMember('goalowner2@example.com', 'goalmember2@example.com', 'limited_member')
    const res = await createGoal(member, householdId)
    expect(res.status).toBe(403)
  })

  it('a non-member cannot view, create, or contribute to goals', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('goalowner3@example.com', 'goalmember3@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('goaloutsider3@example.com')
    const create = await createGoal(owner, householdId)

    const list = await outsider.get(`/api/v1/households/${householdId}/goals`)
    expect(list.status).toBe(403)
    const createAttempt = await createGoal(outsider, householdId)
    expect(createAttempt.status).toBe(403)
    const contributeAttempt = await outsider.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 100 })
    expect(contributeAttempt.status).toBe(403)
  })

  it('a limited_member can contribute, and progress accumulates across multiple contributions', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('goalowner4@example.com', 'goalmember4@example.com', 'limited_member')
    const create = await createGoal(owner, householdId, { targetAmount: 1000 })

    const first = await member.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 300 })
    expect(first.status).toBe(201)
    const second = await owner.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 200 })
    expect(second.status).toBe(201)

    const list = await owner.get(`/api/v1/households/${householdId}/goals`)
    expect(list.body.data[0].savedAmount).toBe(500)
    expect(list.body.data[0].percentComplete).toBe(50)
    expect(list.body.data[0].isAchieved).toBe(false)
    expect(list.body.data[0].contributions).toHaveLength(2)
  })

  it('a goal becomes achieved once contributions reach the target', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('goalowner5@example.com', 'goalmember5@example.com', 'adult_member')
    const create = await createGoal(owner, householdId, { targetAmount: 500 })
    await owner.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 500 })

    const list = await owner.get(`/api/v1/households/${householdId}/goals`)
    expect(list.body.data[0].isAchieved).toBe(true)
    expect(list.body.data[0].percentComplete).toBe(100)
  })

  it('a read_only_member cannot contribute', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('goalowner6@example.com', 'goalmember6@example.com', 'read_only_member')
    const create = await createGoal(owner, householdId)
    const res = await member.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 100 })
    expect(res.status).toBe(403)
  })

  it('a member can remove their own contribution', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('goalowner7@example.com', 'goalmember7@example.com', 'limited_member')
    const create = await createGoal(owner, householdId)
    const contribution = await member.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 100 })

    const remove = await member.delete(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions/${contribution.body.data.id}`)
    expect(remove.status).toBe(200)

    const list = await owner.get(`/api/v1/households/${householdId}/goals`)
    expect(list.body.data[0].savedAmount).toBe(0)
  })

  it('a limited_member cannot remove another member\'s contribution, but an adult_member can', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('goalowner8@example.com', 'goalmember8@example.com', 'limited_member')
    const create = await createGoal(owner, householdId)
    const contribution = await owner.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 100 })

    const denied = await member.delete(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions/${contribution.body.data.id}`)
    expect(denied.status).toBe(403)

    const allowed = await owner.delete(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions/${contribution.body.data.id}`)
    expect(allowed.status).toBe(200)
  })

  it('an adult_member can update a goal; a limited_member cannot', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('goalowner9@example.com', 'goalmember9@example.com', 'limited_member')
    const create = await createGoal(owner, householdId)

    const denied = await member.put(`/api/v1/households/${householdId}/goals/${create.body.data.id}`).send({ targetAmount: 5000 })
    expect(denied.status).toBe(403)

    const update = await owner.put(`/api/v1/households/${householdId}/goals/${create.body.data.id}`).send({ targetAmount: 5000, isActive: false })
    expect(update.status).toBe(200)
    expect(update.body.data.targetAmount).toBe(5000)
    expect(update.body.data.isActive).toBe(false)
  })

  it('an adult_member can delete a goal', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('goalowner10@example.com', 'goalmember10@example.com', 'adult_member')
    const create = await createGoal(owner, householdId)
    const del = await owner.delete(`/api/v1/households/${householdId}/goals/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await owner.get(`/api/v1/households/${householdId}/goals`)
    expect(list.body.data).toHaveLength(0)
  })

  it('a goal from household A cannot be updated, contributed to, deleted, or have a contribution removed via household B\'s URL', async () => {
    const { owner: ownerA, householdId: householdAId } = await makeHouseholdWithMember('goalowner11a@example.com', 'goalmember11a@example.com', 'adult_member')
    const { agent: ownerB } = await registerAndLogin('goalowner11b@example.com')
    const householdB = await ownerB.post('/api/v1/households').send({ name: 'Household B' })
    const goal = await createGoal(ownerA, householdAId)
    const contribution = await ownerA.post(`/api/v1/households/${householdAId}/goals/${goal.body.data.id}/contributions`).send({ amount: 50 })

    const update = await ownerB.put(`/api/v1/households/${householdB.body.data.id}/goals/${goal.body.data.id}`).send({ targetAmount: 1 })
    expect(update.status).toBe(404)
    const contribute = await ownerB.post(`/api/v1/households/${householdB.body.data.id}/goals/${goal.body.data.id}/contributions`).send({ amount: 1 })
    expect(contribute.status).toBe(404)
    const removeContribution = await ownerB.delete(`/api/v1/households/${householdB.body.data.id}/goals/${goal.body.data.id}/contributions/${contribution.body.data.id}`)
    expect(removeContribution.status).toBe(404)
    const del = await ownerB.delete(`/api/v1/households/${householdB.body.data.id}/goals/${goal.body.data.id}`)
    expect(del.status).toBe(404)
  })

  it('a targetDate round-trips exactly as given, never shifted by a day (date-parsing regression guard)', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('goalowner13@example.com', 'goalmember13@example.com', 'adult_member')
    const create = await createGoal(owner, householdId, { targetDate: '2027-06-01' })
    expect(create.body.data.targetDate).toBe('2027-06-01')

    const list = await owner.get(`/api/v1/households/${householdId}/goals`)
    expect(list.body.data[0].targetDate).toBe('2027-06-01')

    const update = await owner.put(`/api/v1/households/${householdId}/goals/${create.body.data.id}`).send({ targetDate: '2028-01-15' })
    expect(update.body.data.targetDate).toBe('2028-01-15')
  })

  it('an explicit null clears targetDate; omitting the field leaves it untouched', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('goalowner14@example.com', 'goalmember14@example.com', 'adult_member')
    const create = await createGoal(owner, householdId, { targetDate: '2027-06-01' })

    const untouched = await owner.put(`/api/v1/households/${householdId}/goals/${create.body.data.id}`).send({ name: 'Vacation Fund 2' })
    expect(untouched.body.data.targetDate).toBe('2027-06-01')

    const cleared = await owner.put(`/api/v1/households/${householdId}/goals/${create.body.data.id}`).send({ targetDate: null })
    expect(cleared.body.data.targetDate).toBeNull()
  })

  it('percentComplete never shows 100 unless the goal is actually achieved', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('goalowner15@example.com', 'goalmember15@example.com', 'adult_member')
    const create = await createGoal(owner, householdId, { targetAmount: 1000 })
    await owner.post(`/api/v1/households/${householdId}/goals/${create.body.data.id}/contributions`).send({ amount: 996 })

    const list = await owner.get(`/api/v1/households/${householdId}/goals`)
    expect(list.body.data[0].isAchieved).toBe(false)
    expect(list.body.data[0].percentComplete).toBe(99)
  })

  it('rejects a zero/negative target amount and a calendar-invalid target date', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('goalowner12@example.com', 'goalmember12@example.com', 'adult_member')
    const badAmount = await createGoal(owner, householdId, { targetAmount: 0 })
    expect(badAmount.status).toBe(400)
    const badDate = await createGoal(owner, householdId, { targetDate: '2026-02-30' })
    expect(badDate.status).toBe(400)
  })
})

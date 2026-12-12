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
  const create = await owner.post('/api/v1/households').send({ name: 'Insights Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, ownerId, member, memberId, householdId }
}

async function backdateGoal(goalId, createdAtDaysAgo) {
  const { pool } = await import('../src/config/postgres.js')
  await pool.query(
    `update public.household_goals set created_at = now() - ($1::text || ' days')::interval where id = $2`,
    [String(createdAtDaysAgo), goalId]
  )
}

describe('household insights', () => {
  it('a read_only_member can view insights; a non-member cannot', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('insightowner1@example.com', 'insightmember1@example.com', 'read_only_member')
    const view = await member.get(`/api/v1/households/${householdId}/insights`)
    expect(view.status).toBe(200)
    expect(view.body.data.period).toMatch(/^\d{4}-\d{2}-01$/)
    expect(Array.isArray(view.body.data.insights)).toBe(true)

    const { agent: outsider } = await registerAndLogin('insightoutsider1@example.com')
    const denied = await outsider.get(`/api/v1/households/${householdId}/insights`)
    expect(denied.status).toBe(403)
  })

  it('falls back to a steady-state pattern insight when nothing is triggered', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner2@example.com', 'insightmember2@example.com', 'adult_member')
    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    expect(res.body.data.insights).toHaveLength(1)
    expect(res.body.data.insights[0].type).toBe('pattern')
  })

  it('flags an exceeded shared budget as an alert and a nearing one as a suggestion', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner3@example.com', 'insightmember3@example.com', 'adult_member')
    await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { groceries: 100, bills: 100 } })
    await owner.post('/api/v1/spending-open').send({ vendor: 'Big shop', category: 'groceries', amount: 150, householdId })
    await owner.post('/api/v1/spending-open').send({ vendor: 'Utility', category: 'bills', amount: 85, householdId })

    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    const groceriesAlert = res.body.data.insights.find((i) => i.category === 'groceries')
    expect(groceriesAlert.type).toBe('alert')
    expect(groceriesAlert.message).toMatch(/exceeded/)
    const billsSuggestion = res.body.data.insights.find((i) => i.category === 'bills')
    expect(billsSuggestion.type).toBe('suggestion')
    expect(billsSuggestion.message).toMatch(/nearing/)
  })

  it('flags unpaid recurring bills/subscriptions this cycle', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner4@example.com', 'insightmember4@example.com', 'adult_member')
    await owner.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Internet', category: 'bills', amount: 60, dueDay: 5 })

    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    const unpaidAlert = res.body.data.insights.find((i) => i.message.includes('unpaid this cycle'))
    expect(unpaidAlert).toBeDefined()
    expect(unpaidAlert.type).toBe('alert')
    expect(unpaidAlert.message).toMatch(/^1 /)
  })

  it('flags unusually high category spending against a trailing 3-month average', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner5@example.com', 'insightmember5@example.com', 'adult_member')
    const now = new Date()
    for (let i = 1; i <= 3; i++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 10))
      await owner.post('/api/v1/spending-open').send({ vendor: `Past shop ${i}`, category: 'groceries', amount: 50, householdId, date: d.toISOString() })
    }
    await owner.post('/api/v1/spending-open').send({ vendor: 'Big spike', category: 'groceries', amount: 200, householdId })

    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    const spikeAlert = res.body.data.insights.find((i) => i.category === 'groceries' && i.message.includes('unusually high'))
    expect(spikeAlert).toBeDefined()
    expect(spikeAlert.type).toBe('alert')
  })

  it('flags a savings goal that is falling behind schedule', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner6@example.com', 'insightmember6@example.com', 'adult_member')
    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const goal = await owner.post(`/api/v1/households/${householdId}/goals`).send({ name: 'Vacation Fund', targetAmount: 1000, targetDate: future })
    await backdateGoal(goal.body.data.id, 20)

    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    const behindInsight = res.body.data.insights.find((i) => i.goalId === goal.body.data.id)
    expect(behindInsight).toBeDefined()
    expect(behindInsight.type).toBe('suggestion')
    expect(behindInsight.message).toMatch(/falling behind schedule/)
  })

  it('does not flag a goal with no target date, or one that is already achieved', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner7@example.com', 'insightmember7@example.com', 'adult_member')
    const openEnded = await owner.post(`/api/v1/households/${householdId}/goals`).send({ name: 'Rainy Day', targetAmount: 1000 })
    await backdateGoal(openEnded.body.data.id, 100)

    const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const achieved = await owner.post(`/api/v1/households/${householdId}/goals`).send({ name: 'Emergency Fund', targetAmount: 100, targetDate: future })
    await backdateGoal(achieved.body.data.id, 50)
    await owner.post(`/api/v1/households/${householdId}/goals/${achieved.body.data.id}/contributions`).send({ amount: 100 })

    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    expect(res.body.data.insights.find((i) => i.goalId === openEnded.body.data.id)).toBeUndefined()
    expect(res.body.data.insights.find((i) => i.goalId === achieved.body.data.id)).toBeUndefined()
  })

  it('does not flag a deactivated goal, even if it would otherwise be behind schedule', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner10@example.com', 'insightmember10@example.com', 'adult_member')
    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const goal = await owner.post(`/api/v1/households/${householdId}/goals`).send({ name: 'Paused Goal', targetAmount: 1000, targetDate: future })
    await backdateGoal(goal.body.data.id, 20)
    await owner.put(`/api/v1/households/${householdId}/goals/${goal.body.data.id}`).send({ isActive: false })

    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    expect(res.body.data.insights.find((i) => i.goalId === goal.body.data.id)).toBeUndefined()
  })

  it('flags a member who has a contribution target but has not contributed yet this month', async () => {
    const { owner, ownerId, householdId } = await makeHouseholdWithMember('insightowner8@example.com', 'insightmember8@example.com', 'adult_member')
    await owner.put(`/api/v1/households/${householdId}/contributions/targets/${ownerId}`).send({ amount: 40000 })

    const res = await owner.get(`/api/v1/households/${householdId}/insights`)
    const missingAlert = res.body.data.insights.find((i) => i.userId === ownerId)
    expect(missingAlert).toBeDefined()
    expect(missingAlert.type).toBe('alert')
    expect(missingAlert.message).toMatch(/hasn't recorded a contribution/)
  })

  it('rejects a calendar-invalid period', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('insightowner9@example.com', 'insightmember9@example.com', 'adult_member')
    const res = await owner.get(`/api/v1/households/${householdId}/insights?period=2026-02-30`)
    expect(res.status).toBe(400)
  })
})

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

async function achievementNotifications(agent) {
  const res = await agent.get('/api/v1/notifications')
  return res.body.data.filter((n) => n.type === 'achievement')
}

describe('personal goal milestone notifications', () => {
  it('fires a milestone notification the first time a contribution crosses 50%', async () => {
    const { agent } = await registerAndLogin('milestone1@example.com')
    const goal = await agent.post('/api/v1/goals').send({ name: 'Vacation', targetAmount: 1000 })
    const goalId = goal.body.data.id

    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 500 })
    const notifs = await achievementNotifications(agent)
    expect(notifs.some((n) => n.title.includes('50%'))).toBe(true)
  })

  it('does not announce "Goal reached" at 99.5% funded', async () => {
    const { agent } = await registerAndLogin('milestone-995@example.com')
    const goal = await agent.post('/api/v1/goals').send({ name: 'Almost There', targetAmount: 1000 })
    const goalId = goal.body.data.id

    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 995 })
    expect((await achievementNotifications(agent)).some((n) => n.title.includes('Goal reached'))).toBe(false)

    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 5 })
    expect((await achievementNotifications(agent)).some((n) => n.title.includes('Goal reached'))).toBe(true)
  })

  it('reports every threshold skipped by one large contribution', async () => {
    const { agent } = await registerAndLogin('milestone2@example.com')
    const goal = await agent.post('/api/v1/goals').send({ name: 'Emergency Fund', targetAmount: 1000 })
    const goalId = goal.body.data.id

    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 800 })
    const notifs = await achievementNotifications(agent)
    expect(notifs.some((n) => n.title.includes('25%'))).toBe(true)
    expect(notifs.some((n) => n.title.includes('50%'))).toBe(true)
    expect(notifs.some((n) => n.title.includes('75%'))).toBe(true)
  })

  it('fires a distinct "goal reached" notification at 100%, and never fires the same threshold twice', async () => {
    const { agent } = await registerAndLogin('milestone3@example.com')
    const goal = await agent.post('/api/v1/goals').send({ name: 'New Laptop', targetAmount: 1000 })
    const goalId = goal.body.data.id

    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 500 })
    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 500 })

    const notifs = await achievementNotifications(agent)
    const fiftyPercentNotifs = notifs.filter((n) => n.title.includes('50%'))
    expect(fiftyPercentNotifs).toHaveLength(1)
    expect(notifs.some((n) => n.title.includes('Goal reached'))).toBe(true)
  })

  it('does not fire a milestone notification for a contribution that stays within the same band', async () => {
    const { agent } = await registerAndLogin('milestone4@example.com')
    const goal = await agent.post('/api/v1/goals').send({ name: 'Small Goal', targetAmount: 1000 })
    const goalId = goal.body.data.id

    await agent.post(`/api/v1/goals/${goalId}/contributions`).send({ amount: 10 })
    const notifs = await achievementNotifications(agent)
    expect(notifs.some((n) => n.title.includes('%'))).toBe(false)
  })
})

describe('household goal milestone notifications', () => {
  async function makeHouseholdWithMember(ownerEmail, memberEmail, role) {
    const { agent: owner } = await registerAndLogin(ownerEmail)
    const { agent: member } = await registerAndLogin(memberEmail)
    const create = await owner.post('/api/v1/households').send({ name: 'Milestone Family' })
    const householdId = create.body.data.id
    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
    await verifyAllEmails()
    await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
    return { owner, member, householdId }
  }

  it('notifies every household member, not just the contributor', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('hmilestone1owner@example.com', 'hmilestone1member@example.com', 'adult_member')
    const goal = await owner.post(`/api/v1/households/${householdId}/goals`).send({ name: 'Family Trip', targetAmount: 1000 })
    const goalId = goal.body.data.id

    await member.post(`/api/v1/households/${householdId}/goals/${goalId}/contributions`).send({ amount: 500 })

    const ownerNotifs = await achievementNotifications(owner)
    const memberNotifs = await achievementNotifications(member)
    expect(ownerNotifs.some((n) => n.title.includes('50%'))).toBe(true)
    expect(memberNotifs.some((n) => n.title.includes('50%'))).toBe(true)
  })
})

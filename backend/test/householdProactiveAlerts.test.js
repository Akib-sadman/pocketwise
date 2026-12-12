import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections, verifyAllEmails } from './setup.js'

vi.mock('../src/lib/groqClient.js', async () => {
  const actual = await vi.importActual('../src/lib/groqClient.js')
  return { ...actual, createChatCompletion: vi.fn() }
})

let app
let createChatCompletion

beforeAll(async () => {
  app = await startTestEnv()
  ;({ createChatCompletion } = await import('../src/lib/groqClient.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
  vi.clearAllMocks()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

async function makeHouseholdWithMember(ownerEmail, memberEmail, role) {
  const { agent: owner, userId: ownerId } = await registerAndLogin(ownerEmail)
  const { agent: member, userId: memberId } = await registerAndLogin(memberEmail)
  const create = await owner.post('/api/v1/households').send({ name: 'Proactive Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, ownerId, member, memberId, householdId }
}

async function makeOverspentHouseholdFoodBudget(owner, householdId) {
  await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 100 } })
  await owner.post('/api/v1/spending-open').send({ vendor: 'Family Groceries', category: 'food', amount: 150, householdId })
}

describe('POST /api/v1/households/:id/proactive-alerts/run', () => {
  it('detects a household budget risk, creates an alert with an AI explanation, and notifies every member', async () => {
    createChatCompletion.mockResolvedValueOnce({ role: 'assistant', content: 'What happened: ...\nWhy it happened: ...\nWhat it affects: ...\nWhat to consider: ...\nWhat the app can do next: ...' })

    const { owner, member, householdId } = await makeHouseholdWithMember('hproactive1owner@example.com', 'hproactive1member@example.com', 'adult_member')
    await makeOverspentHouseholdFoodBudget(owner, householdId)

    const runRes = await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    expect(runRes.status).toBe(200)
    expect(runRes.body.data.newAlerts.some((a) => a.type === 'household_budget_risk')).toBe(true)

    const alertsRes = await owner.get(`/api/v1/households/${householdId}/proactive-alerts`)
    const alert = alertsRes.body.data.find((a) => a.type === 'household_budget_risk')
    expect(alert.aiExplanation).toMatch(/What happened/)

    const ownerNotifs = await owner.get('/api/v1/notifications')
    expect(ownerNotifs.body.data.some((n) => n.type === 'alert' && n.title.includes('food'))).toBe(true)
    const memberNotifs = await member.get('/api/v1/notifications')
    expect(memberNotifs.body.data.some((n) => n.type === 'alert' && n.title.includes('food'))).toBe(true)
  })

  it('detects a contribution gap', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const { owner, memberId, householdId } = await makeHouseholdWithMember('hproactive2owner@example.com', 'hproactive2member@example.com', 'adult_member')
    await owner.put(`/api/v1/households/${householdId}/contributions/targets/${memberId}`).send({ amount: 25000 })

    const runRes = await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    expect(runRes.body.data.newAlerts.some((a) => a.type === 'contribution_gap' && a.subjectId === memberId)).toBe(true)
  })

  it('does not create a second open alert for the same ongoing issue on a repeated run', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const { owner, householdId } = await makeHouseholdWithMember('hproactive3owner@example.com', 'hproactive3member@example.com', 'adult_member')
    await makeOverspentHouseholdFoodBudget(owner, householdId)

    await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    const second = await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    expect(second.body.data.newAlerts.some((a) => a.type === 'household_budget_risk')).toBe(false)

    const openRes = await owner.get(`/api/v1/households/${householdId}/proactive-alerts?status=open`)
    expect(openRes.body.data.filter((a) => a.type === 'household_budget_risk')).toHaveLength(1)
  })

  it('still creates the alert when the AI explanation call fails', async () => {
    createChatCompletion.mockRejectedValueOnce(new Error('provider outage'))

    const { owner, householdId } = await makeHouseholdWithMember('hproactive4owner@example.com', 'hproactive4member@example.com', 'adult_member')
    await makeOverspentHouseholdFoodBudget(owner, householdId)

    const runRes = await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    const alert = runRes.body.data.newAlerts.find((a) => a.type === 'household_budget_risk')
    expect(alert).toBeTruthy()
    expect(alert.aiExplanation).toBeUndefined()
  })

  it('auto-resolves an alert once the underlying issue is no longer detected', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const { owner, householdId } = await makeHouseholdWithMember('hproactive5owner@example.com', 'hproactive5member@example.com', 'adult_member')
    await makeOverspentHouseholdFoodBudget(owner, householdId)
    await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)

    await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { food: 10000 } })
    await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)

    const openRes = await owner.get(`/api/v1/households/${householdId}/proactive-alerts?status=open`)
    expect(openRes.body.data.some((a) => a.type === 'household_budget_risk')).toBe(false)
    const resolvedRes = await owner.get(`/api/v1/households/${householdId}/proactive-alerts?status=resolved`)
    expect(resolvedRes.body.data.some((a) => a.type === 'household_budget_risk')).toBe(true)
  })

  it('rejects a read_only_member from running a check', async () => {
    const { member, householdId } = await makeHouseholdWithMember('hproactive6owner@example.com', 'hproactive6member@example.com', 'read_only_member')
    const res = await member.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    expect(res.status).toBe(403)
  })
})

describe('GET /api/v1/households/:id/proactive-alerts', () => {
  it('a read_only_member can view alerts even though they cannot run a check', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const { owner, member, householdId } = await makeHouseholdWithMember('hproactive7owner@example.com', 'hproactive7member@example.com', 'read_only_member')
    await makeOverspentHouseholdFoodBudget(owner, householdId)
    await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)

    const res = await member.get(`/api/v1/households/${householdId}/proactive-alerts`)
    expect(res.status).toBe(200)
    expect(res.body.data.some((a) => a.type === 'household_budget_risk')).toBe(true)
  })

  it('a non-member is rejected', async () => {
    const { householdId } = await makeHouseholdWithMember('hproactive8owner@example.com', 'hproactive8member@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('hproactive8outsider@example.com')
    const res = await outsider.get(`/api/v1/households/${householdId}/proactive-alerts`)
    expect(res.status).toBe(403)
  })
})

describe('POST /api/v1/households/:id/proactive-alerts/:alertId/dismiss', () => {
  it('an adult_member can dismiss an open alert', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const { owner, householdId } = await makeHouseholdWithMember('hproactive9owner@example.com', 'hproactive9member@example.com', 'adult_member')
    await makeOverspentHouseholdFoodBudget(owner, householdId)
    const runRes = await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    const alertId = runRes.body.data.newAlerts.find((a) => a.type === 'household_budget_risk').id

    const dismissRes = await owner.post(`/api/v1/households/${householdId}/proactive-alerts/${alertId}/dismiss`)
    expect(dismissRes.status).toBe(200)
    expect(dismissRes.body.data.status).toBe('dismissed')
  })

  it('a read_only_member cannot dismiss', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const { owner, member, householdId } = await makeHouseholdWithMember('hproactive10owner@example.com', 'hproactive10member@example.com', 'read_only_member')
    await makeOverspentHouseholdFoodBudget(owner, householdId)
    const runRes = await owner.post(`/api/v1/households/${householdId}/proactive-alerts/run`)
    const alertId = runRes.body.data.newAlerts.find((a) => a.type === 'household_budget_risk').id

    const res = await member.post(`/api/v1/households/${householdId}/proactive-alerts/${alertId}/dismiss`)
    expect(res.status).toBe(403)
  })
})

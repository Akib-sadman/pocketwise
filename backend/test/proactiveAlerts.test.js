import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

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
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

async function makeOverspentFoodBudget(agent) {
  await agent.put('/api/v1/budgets').send({ budgets: { food: 100 } })
  await agent.post('/api/v1/spending-open').send({ vendor: 'Big Grocery Run', category: 'food', amount: 150 })
}

describe('POST /api/v1/proactive-alerts/run', () => {
  it('detects overspending, creates an alert with an AI explanation, and a matching notification', async () => {
    createChatCompletion.mockResolvedValueOnce({ role: 'assistant', content: 'What happened: ...\nWhy it happened: ...\nWhat it affects: ...\nWhat to consider: ...\nWhat the app can do next: ...' })

    const agent = await registerAndLogin('proactive1@example.com')
    await makeOverspentFoodBudget(agent)

    const runRes = await agent.post('/api/v1/proactive-alerts/run')
    expect(runRes.status).toBe(200)
    expect(runRes.body.data.findingsCount).toBeGreaterThanOrEqual(1)
    expect(runRes.body.data.newAlerts.some((a) => a.type === 'overspending')).toBe(true)

    const alertsRes = await agent.get('/api/v1/proactive-alerts')
    expect(alertsRes.status).toBe(200)
    const overspendAlert = alertsRes.body.data.find((a) => a.type === 'overspending')
    expect(overspendAlert).toBeTruthy()
    expect(overspendAlert.status).toBe('open')
    expect(overspendAlert.aiExplanation).toMatch(/What happened/)

    const notifRes = await agent.get('/api/v1/notifications')
    expect(notifRes.status).toBe(200)
    expect(notifRes.body.data.some((n) => n.type === 'alert' && n.title.includes('food'))).toBe(true)
  })

  it('does not create a second open alert for the same ongoing issue on a repeated run', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const agent = await registerAndLogin('proactive2@example.com')
    await makeOverspentFoodBudget(agent)

    await agent.post('/api/v1/proactive-alerts/run')
    const secondRun = await agent.post('/api/v1/proactive-alerts/run')
    expect(secondRun.body.data.newAlerts.some((a) => a.type === 'overspending')).toBe(false)

    const alertsRes = await agent.get('/api/v1/proactive-alerts?status=open')
    expect(alertsRes.body.data.filter((a) => a.type === 'overspending')).toHaveLength(1)
    expect(createChatCompletion).toHaveBeenCalledTimes(1)
  })

  it('still creates the alert when the AI explanation call fails', async () => {
    createChatCompletion.mockRejectedValueOnce(new Error('provider outage'))

    const agent = await registerAndLogin('proactive3@example.com')
    await makeOverspentFoodBudget(agent)

    const runRes = await agent.post('/api/v1/proactive-alerts/run')
    expect(runRes.status).toBe(200)
    const overspendAlert = runRes.body.data.newAlerts.find((a) => a.type === 'overspending')
    expect(overspendAlert).toBeTruthy()
    expect(overspendAlert.aiExplanation).toBeUndefined()
  })

  it('auto-resolves an alert once the underlying issue is no longer detected', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const agent = await registerAndLogin('proactive4@example.com')
    await makeOverspentFoodBudget(agent)
    await agent.post('/api/v1/proactive-alerts/run')

    await agent.put('/api/v1/budgets').send({ budgets: { food: 10000 } })
    await agent.post('/api/v1/proactive-alerts/run')

    const openRes = await agent.get('/api/v1/proactive-alerts?status=open')
    expect(openRes.body.data.some((a) => a.type === 'overspending')).toBe(false)
    const resolvedRes = await agent.get('/api/v1/proactive-alerts?status=resolved')
    expect(resolvedRes.body.data.some((a) => a.type === 'overspending')).toBe(true)
  })
})

describe('GET /api/v1/proactive-alerts', () => {
  it('never lists another user\'s alerts', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const agentA = await registerAndLogin('proactive5a@example.com')
    await makeOverspentFoodBudget(agentA)
    await agentA.post('/api/v1/proactive-alerts/run')

    const agentB = await registerAndLogin('proactive5b@example.com')
    const res = await agentB.get('/api/v1/proactive-alerts')
    expect(res.body.data).toEqual([])
  })
})

describe('cash-flow shortage and one-time bills', () => {
  it('does not count a one-time bill that is due months away as due soon', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })
    const agent = await registerAndLogin('proactive-onetime@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Annual fee', category: 'bills', amount: 5000, recurrence: 'one_time', dueDate: '2099-01-01' })

    const run = await agent.post('/api/v1/proactive-alerts/run')
    expect(run.body.data.newAlerts.some((a) => a.type === 'cash_flow_shortage')).toBe(false)
  })
})

describe('POST /api/v1/proactive-alerts/:id/dismiss', () => {
  it('dismisses an open alert', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const agent = await registerAndLogin('proactive6@example.com')
    await makeOverspentFoodBudget(agent)
    const runRes = await agent.post('/api/v1/proactive-alerts/run')
    const alertId = runRes.body.data.newAlerts.find((a) => a.type === 'overspending').id

    const dismissRes = await agent.post(`/api/v1/proactive-alerts/${alertId}/dismiss`)
    expect(dismissRes.status).toBe(200)
    expect(dismissRes.body.data.status).toBe('dismissed')

    const openRes = await agent.get('/api/v1/proactive-alerts?status=open')
    expect(openRes.body.data.some((a) => a.id === alertId)).toBe(false)
  })

  it('a dismissed alert does not come back on the next run', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const agent = await registerAndLogin('proactive6b@example.com')
    await makeOverspentFoodBudget(agent)
    const first = await agent.post('/api/v1/proactive-alerts/run')
    const alertId = first.body.data.newAlerts.find((a) => a.type === 'overspending').id
    await agent.post(`/api/v1/proactive-alerts/${alertId}/dismiss`)

    const second = await agent.post('/api/v1/proactive-alerts/run')
    expect(second.body.data.newAlerts.some((a) => a.type === 'overspending')).toBe(false)
  })

  it('404s dismissing another user\'s alert', async () => {
    createChatCompletion.mockResolvedValue({ role: 'assistant', content: 'explanation' })

    const agentA = await registerAndLogin('proactive7a@example.com')
    await makeOverspentFoodBudget(agentA)
    const runRes = await agentA.post('/api/v1/proactive-alerts/run')
    const alertId = runRes.body.data.newAlerts.find((a) => a.type === 'overspending').id

    const agentB = await registerAndLogin('proactive7b@example.com')
    const res = await agentB.post(`/api/v1/proactive-alerts/${alertId}/dismiss`)
    expect(res.status).toBe(404)
  })
})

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
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

describe('POST /api/v1/reports/what-if', () => {
  it('rejects a scenario with no fields set', async () => {
    const { agent } = await registerAndLogin('whatif1@example.com')
    const res = await agent.post('/api/v1/reports/what-if').send({})
    expect(res.status).toBe(400)
  })

  it('computes a real one-time-expense scenario and includes an AI explanation', async () => {
    createChatCompletion.mockResolvedValueOnce({ role: 'assistant', content: 'Buying this reduces your balance immediately, then it grows normally from a lower starting point.' })

    const { agent } = await registerAndLogin('whatif2@example.com')
    await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 100000 })

    const res = await agent.post('/api/v1/reports/what-if').send({ oneTimeExpense: 100000, monthsAhead: 1 })
    expect(res.status).toBe(200)
    expect(res.body.data.baseline.currentBalance).toBe(100000)
    expect(res.body.data.scenario.adjustedBalance).toBe(0)
    expect(res.body.data.aiExplanation).toMatch(/balance/)
  })

  it('still returns the full numeric result when the AI explanation call fails', async () => {
    createChatCompletion.mockRejectedValueOnce(new Error('provider outage'))

    const { agent } = await registerAndLogin('whatif3@example.com')
    const res = await agent.post('/api/v1/reports/what-if').send({ monthlyIncomeChangePct: 10 })
    expect(res.status).toBe(200)
    expect(res.body.data.aiExplanation).toBeNull()
    expect(res.body.data.scenario).toBeTruthy()
  })

  it('combines an income increase and expense increase in one scenario', async () => {
    createChatCompletion.mockResolvedValueOnce({ role: 'assistant', content: 'explanation' })

    const { agent } = await registerAndLogin('whatif4@example.com')
    const res = await agent.post('/api/v1/reports/what-if').send({ monthlyIncomeChangePct: 10, monthlyExpenseChangePct: 15 })
    expect(res.status).toBe(200)
    expect(res.body.data.assumptions.monthlyIncomeChangePct).toBe(10)
    expect(res.body.data.assumptions.monthlyExpenseChangePct).toBe(15)
  })

  it('rejects an out-of-range percentage', async () => {
    const { agent } = await registerAndLogin('whatif5@example.com')
    const res = await agent.post('/api/v1/reports/what-if').send({ monthlyIncomeChangePct: -500 })
    expect(res.status).toBe(400)
  })
})

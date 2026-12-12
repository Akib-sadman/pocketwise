import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections, verifyAllEmails } from './setup.js'

vi.mock('../src/lib/groqClient.js', async () => {
  const actual = await vi.importActual('../src/lib/groqClient.js')
  return { ...actual, createChatCompletion: vi.fn() }
})

vi.mock('../src/config/postgres.js', async () => {
  const actual = await vi.importActual('../src/config/postgres.js')
  return { ...actual, withUserDbContext: vi.fn(actual.withUserDbContext) }
})

let app
let createChatCompletion
let withUserDbContext

beforeAll(async () => {
  app = await startTestEnv()
  ;({ createChatCompletion } = await import('../src/lib/groqClient.js'))
  ;({ withUserDbContext } = await import('../src/config/postgres.js'))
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
  const create = await owner.post('/api/v1/households').send({ name: 'Forecast Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, ownerId, member, memberId, householdId }
}

describe('GET /api/v1/households/:id/forecast', () => {
  it('a read_only_member can view the forecast; a non-member cannot', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('hforecastowner1@example.com', 'hforecastmember1@example.com', 'read_only_member')
    const view = await member.get(`/api/v1/households/${householdId}/forecast`)
    expect(view.status).toBe(200)

    const { agent: outsider } = await registerAndLogin('hforecastoutsider1@example.com')
    const denied = await outsider.get(`/api/v1/households/${householdId}/forecast`)
    expect(denied.status).toBe(403)
  })

  it('a fresh household gets an honest zeroed-out forecast, not fabricated numbers', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('hforecastowner2@example.com', 'hforecastmember2@example.com', 'adult_member')
    const res = await owner.get(`/api/v1/households/${householdId}/forecast`)
    expect(res.status).toBe(200)
    expect(res.body.data.spendingForecast.averageMonthlyIncome).toBe(0)
    expect(res.body.data.cashFlowForecast.currentBalance).toBe(0)
    expect(res.body.data.cashFlowForecast.months).toHaveLength(3)
    expect(res.body.data.budgetOverrunRisk).toEqual([])
    expect(res.body.data.goalForecasts).toEqual([])
  })

  it('combines every member\'s own account balance into the combined balance projected forward', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('hforecastowner3@example.com', 'hforecastmember3@example.com', 'adult_member')
    await owner.post('/api/v1/accounts').send({ name: 'Owner Checking', type: 'bank', startingBalance: 3000 })
    await member.post('/api/v1/accounts').send({ name: 'Member Checking', type: 'bank', startingBalance: 2000 })

    const res = await owner.get(`/api/v1/households/${householdId}/forecast`)
    expect(res.body.data.cashFlowForecast.currentBalance).toBe(5000)
  })

  it('reads every member account as that member, because accounts are row-level-secured to their owner', async () => {
    const { owner, memberId, householdId } = await makeHouseholdWithMember('hforecastowner4@example.com', 'hforecastmember4@example.com', 'adult_member')
    withUserDbContext.mockClear()
    await owner.get(`/api/v1/households/${householdId}/forecast`)
    expect(withUserDbContext.mock.calls.map(([id]) => id)).toContain(memberId)
  })

  it('flags a shared category already over its shared budget as budget-overrun risk', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('hforecastowner4@example.com', 'hforecastmember4@example.com', 'adult_member')
    await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { groceries: 100 } })
    await owner.post('/api/v1/spending-open').send({ vendor: 'Big shared grocery run', category: 'groceries', amount: 150, householdId })

    const res = await owner.get(`/api/v1/households/${householdId}/forecast`)
    expect(res.body.data.budgetOverrunRisk.some((r) => r.subjectId === 'groceries')).toBe(true)
  })

  it('projects a real completion date for a shared goal from an actual recent contribution', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('hforecastowner5@example.com', 'hforecastmember5@example.com', 'adult_member')
    const goal = await owner.post(`/api/v1/households/${householdId}/goals`).send({ name: 'Shared Vacation Fund', targetAmount: 3000 })
    const goalId = goal.body.data.id
    await owner.post(`/api/v1/households/${householdId}/goals/${goalId}/contributions`).send({ amount: 1000 })

    const res = await owner.get(`/api/v1/households/${householdId}/forecast`)
    const goalForecast = res.body.data.goalForecasts.find((g) => g.goalId === goalId)
    expect(goalForecast.remaining).toBe(2000)
    expect(goalForecast.monthsToComplete).not.toBeNull()
    expect(goalForecast.projectedDate).not.toBeNull()
  })

  it('upcomingBills lists only unpaid active shared bills, soonest-due first', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('hforecastowner6@example.com', 'hforecastmember6@example.com', 'adult_member')
    const soon = await owner.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Shared Internet', category: 'bills', amount: 60, dueDay: 1 })
    const later = await owner.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Shared Insurance', category: 'bills', amount: 200, dueDay: 28 })
    await owner.post(`/api/v1/households/${householdId}/bills/${later.body.data.id}/pay`).send({})

    const res = await owner.get(`/api/v1/households/${householdId}/forecast`)
    const names = res.body.data.upcomingBills.map((b) => b.name)
    expect(names).toContain('Shared Internet')
    expect(names).not.toContain('Shared Insurance')
    expect(res.body.data.upcomingBills.find((b) => b.id === `bill:${soon.body.data.id}`)).toBeTruthy()
  })

  it('never includes another household\'s data', async () => {
    const { owner: ownerA } = await makeHouseholdWithMember('hforecastowner7a@example.com', 'hforecastmember7a@example.com', 'adult_member')
    await ownerA.post('/api/v1/accounts').send({ name: 'Private', type: 'bank', startingBalance: 99999 })

    const { owner: ownerB, householdId: householdB } = await makeHouseholdWithMember('hforecastowner7b@example.com', 'hforecastmember7b@example.com', 'adult_member')
    const res = await ownerB.get(`/api/v1/households/${householdB}/forecast`)
    expect(res.body.data.cashFlowForecast.currentBalance).toBe(0)
  })
})

describe('POST /api/v1/households/:id/what-if', () => {
  it('rejects a scenario with no fields set', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('hwhatifowner1@example.com', 'hwhatifmember1@example.com', 'adult_member')
    const res = await owner.post(`/api/v1/households/${householdId}/what-if`).send({})
    expect(res.status).toBe(400)
  })

  it('a non-member is rejected', async () => {
    const { householdId } = await makeHouseholdWithMember('hwhatifowner2@example.com', 'hwhatifmember2@example.com', 'adult_member')
    const { agent: outsider } = await registerAndLogin('hwhatifoutsider2@example.com')
    const res = await outsider.post(`/api/v1/households/${householdId}/what-if`).send({ monthlyIncomeChangePct: 10 })
    expect(res.status).toBe(403)
  })

  it('computes a real one-time-expense scenario over the combined household balance and includes an AI explanation', async () => {
    createChatCompletion.mockResolvedValueOnce({ role: 'assistant', content: 'This reduces the household\'s combined balance immediately, then it grows normally from a lower starting point.' })

    const { owner, member, householdId } = await makeHouseholdWithMember('hwhatifowner3@example.com', 'hwhatifmember3@example.com', 'adult_member')
    await owner.post('/api/v1/accounts').send({ name: 'Owner Checking', type: 'bank', startingBalance: 60000 })
    await member.post('/api/v1/accounts').send({ name: 'Member Checking', type: 'bank', startingBalance: 40000 })

    const res = await owner.post(`/api/v1/households/${householdId}/what-if`).send({ oneTimeExpense: 100000, monthsAhead: 1 })
    expect(res.status).toBe(200)
    expect(res.body.data.baseline.currentBalance).toBe(100000)
    expect(res.body.data.scenario.adjustedBalance).toBe(0)
    expect(res.body.data.aiExplanation).toMatch(/household/)
  })

  it('still returns the full numeric result when the AI explanation call fails', async () => {
    createChatCompletion.mockRejectedValueOnce(new Error('provider outage'))
    const { owner, householdId } = await makeHouseholdWithMember('hwhatifowner4@example.com', 'hwhatifmember4@example.com', 'adult_member')

    const res = await owner.post(`/api/v1/households/${householdId}/what-if`).send({ monthlyIncomeChangePct: 10 })
    expect(res.status).toBe(200)
    expect(res.body.data.aiExplanation).toBeNull()
    expect(res.body.data.scenario).toBeTruthy()
  })

  it('rejects an out-of-range percentage', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('hwhatifowner5@example.com', 'hwhatifmember5@example.com', 'adult_member')
    const res = await owner.post(`/api/v1/households/${householdId}/what-if`).send({ monthlyIncomeChangePct: -500 })
    expect(res.status).toBe(400)
  })
})

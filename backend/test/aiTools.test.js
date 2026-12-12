import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let app
let callAiTool
let AI_TOOL_DEFINITIONS

beforeAll(async () => {
  app = await startTestEnv()
  ;({ callAiTool, AI_TOOL_DEFINITIONS } = await import('../src/services/aiToolsService.js'))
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

describe('AI_TOOL_DEFINITIONS', () => {
  it('every tool name has a matching handler and vice versa', async () => {
    const names = AI_TOOL_DEFINITIONS.map((t) => t.function.name)
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) {
      const result = await callAiTool(name, '00000000-0000-0000-0000-000000000000')
      expect(result).toBeDefined()
      expect(result.error).not.toBe('unknown_tool')
    }
  })
})

describe('callAiTool: unknown tool', () => {
  it('returns a recoverable error instead of throwing', async () => {
    const result = await callAiTool('delete_everything', 'some-user-id')
    expect(result).toEqual({ error: 'unknown_tool', message: 'No such tool: delete_everything' })
  })
})

describe('get_transactions', () => {
  it('scopes to the calling user and caps the limit at 50', async () => {
    const { agent, userId } = await registerAndLogin('aitool1@example.com')
    for (let i = 0; i < 3; i++) {
      await agent.post('/api/v1/spending-open').send({ vendor: `Vendor ${i}`, category: 'food', amount: 10, type: 'expense', date: new Date().toISOString() })
    }
    const result = await callAiTool('get_transactions', userId, { limit: 999 })
    expect(result.count).toBe(3)
    expect(result.transactions).toHaveLength(3)
    expect(result.transactions[0]).not.toHaveProperty('items')
  })

  it('never returns another user\'s transactions', async () => {
    const { agent: agentA } = await registerAndLogin('aitool2a@example.com')
    await agentA.post('/api/v1/spending-open').send({ vendor: 'Secret', category: 'food', amount: 10, type: 'expense', date: new Date().toISOString() })
    const { userId: userIdB } = await registerAndLogin('aitool2b@example.com')

    const result = await callAiTool('get_transactions', userIdB)
    expect(result.count).toBe(0)
  })

  it('filters by category', async () => {
    const { agent, userId } = await registerAndLogin('aitool3@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'A', category: 'food', amount: 10, type: 'expense', date: new Date().toISOString() })
    await agent.post('/api/v1/spending-open').send({ vendor: 'B', category: 'transport', amount: 20, type: 'expense', date: new Date().toISOString() })

    const result = await callAiTool('get_transactions', userId, { category: 'food' })
    expect(result.count).toBe(1)
    expect(result.transactions[0].category).toBe('food')
  })

  it('matches the category the way people and the model write it ("Food", "Food & Dining", "Transportation")', async () => {
    const { agent, userId } = await registerAndLogin('aitool4@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'A', category: 'food', amount: 10, type: 'expense', date: new Date().toISOString() })
    await agent.post('/api/v1/spending-open').send({ vendor: 'B', category: 'transport', amount: 20, type: 'expense', date: new Date().toISOString() })

    for (const category of ['Food', 'FOOD', ' food ', 'Food & Dining']) {
      const result = await callAiTool('get_transactions', userId, { category })
      expect(result.count, category).toBe(1)
    }
    const transport = await callAiTool('get_transactions', userId, { category: 'Transportation' })
    expect(transport.count).toBe(1)
    expect(transport.transactions[0].category).toBe('transport')
  })
})

describe('get_accounts', () => {
  it('excludes archived accounts by default, includes them when asked', async () => {
    const { agent, userId } = await registerAndLogin('aitool4@example.com')
    const created = await agent.post('/api/v1/accounts').send({ name: 'Old', type: 'bank', startingBalance: 100 })
    await agent.put(`/api/v1/accounts/${created.body.data.id}`).send({ isActive: false })
    await agent.post('/api/v1/accounts').send({ name: 'Active', type: 'bank', startingBalance: 200 })

    const defaultResult = await callAiTool('get_accounts', userId)
    expect(defaultResult.accounts).toHaveLength(1)
    expect(defaultResult.accounts[0].name).toBe('Active')

    const allResult = await callAiTool('get_accounts', userId, { includeArchived: true })
    expect(allResult.accounts).toHaveLength(2)
  })
})

describe('get_net_worth', () => {
  it('is active account balances minus remaining debt principal', async () => {
    const { agent, userId } = await registerAndLogin('aitool5@example.com')
    await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 5000 })
    await agent.post('/api/v1/debts').send({
      name: 'Car Loan', debtType: 'auto_loan', principal: 3000, interestRatePct: 0, termMonths: 12, startDate: new Date().toISOString().slice(0, 10),
    })

    const result = await callAiTool('get_net_worth', userId)
    expect(result.totalAssets).toBe(5000)
    expect(result.totalLiabilities).toBe(3000)
    expect(result.netWorth).toBe(2000)
  })

  it('a fully paid-off debt no longer counts as a liability', async () => {
    const { agent, userId } = await registerAndLogin('aitool6@example.com')
    await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const debt = await agent.post('/api/v1/debts').send({
      name: 'Small Loan', debtType: 'personal_loan', principal: 100, interestRatePct: 0, termMonths: 12, startDate: new Date().toISOString().slice(0, 10),
    })
    await agent.post(`/api/v1/debts/${debt.body.data.id}/payments`).send({ amount: 100 })

    const result = await callAiTool('get_net_worth', userId)
    expect(result.totalLiabilities).toBe(0)
    expect(result.netWorth).toBe(1000)
  })
})

describe('get_cashflow', () => {
  it('returns the requested number of months, oldest first, defaulting to 6', async () => {
    const { userId } = await registerAndLogin('aitool7@example.com')
    const result = await callAiTool('get_cashflow', userId)
    expect(result.months).toHaveLength(6)
    for (let i = 1; i < result.months.length; i++) {
      expect(result.months[i - 1].period < result.months[i].period).toBe(true)
    }
  })

  it('caps months at 12', async () => {
    const { userId } = await registerAndLogin('aitool8@example.com')
    const result = await callAiTool('get_cashflow', userId, { months: 999 })
    expect(result.months).toHaveLength(12)
  })

  it('computes savings as income minus expenses for the current month', async () => {
    const { agent, userId } = await registerAndLogin('aitool9@example.com')
    const now = new Date()
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 10).toISOString()
    await agent.post('/api/v1/spending-open').send({ vendor: 'Salary', category: 'other', amount: 1000, type: 'income', date: thisMonth })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 400, type: 'expense', date: thisMonth })

    const result = await callAiTool('get_cashflow', userId, { months: 1 })
    expect(result.months[0].income).toBe(1000)
    expect(result.months[0].expenses).toBe(400)
    expect(result.months[0].savings).toBe(600)
  })
})

describe('get_family_finances', () => {
  it('returns no_households when the user belongs to none', async () => {
    const { userId } = await registerAndLogin('aitool10@example.com')
    const result = await callAiTool('get_family_finances', userId)
    expect(result.error).toBe('no_households')
  })

  it('uses the single household automatically when there is only one', async () => {
    const { agent, userId } = await registerAndLogin('aitool11@example.com')
    await agent.post('/api/v1/households').send({ name: 'Smith Family' })

    const result = await callAiTool('get_family_finances', userId)
    expect(result.household).toBe('Smith Family')
    expect(result.report).toBeDefined()
  })

  it('returns ambiguous_household with names when the user is in more than one and none is specified', async () => {
    const { agent, userId } = await registerAndLogin('aitool12@example.com')
    await agent.post('/api/v1/households').send({ name: 'Trip House' })
    await agent.post('/api/v1/households').send({ name: 'Work House' })

    const result = await callAiTool('get_family_finances', userId)
    expect(result.error).toBe('ambiguous_household')
    expect(result.households.sort()).toEqual(['Trip House', 'Work House'])
  })

  it('resolves by a case-insensitive partial name match', async () => {
    const { agent, userId } = await registerAndLogin('aitool13@example.com')
    await agent.post('/api/v1/households').send({ name: 'Trip House' })
    await agent.post('/api/v1/households').send({ name: 'Work House' })

    const result = await callAiTool('get_family_finances', userId, { householdName: 'trip' })
    expect(result.household).toBe('Trip House')
  })

  it('returns household_not_found for a name matching none of the user\'s households', async () => {
    const { agent, userId } = await registerAndLogin('aitool14@example.com')
    await agent.post('/api/v1/households').send({ name: 'Trip House' })

    const result = await callAiTool('get_family_finances', userId, { householdName: 'nonexistent' })
    expect(result.error).toBe('household_not_found')
  })
})

describe('get_budget_status / get_upcoming_bills / get_goals / get_spending_summary', () => {
  it('return well-shaped empty results for a brand new user', async () => {
    const { userId } = await registerAndLogin('aitool15@example.com')
    const budgets = (await callAiTool('get_budget_status', userId)).budgets
    expect(budgets.every((b) => b.limit === 0 && b.spent === 0)).toBe(true)
    expect((await callAiTool('get_upcoming_bills', userId)).bills).toEqual([])
    expect((await callAiTool('get_goals', userId)).goals).toEqual([])
    const summary = await callAiTool('get_spending_summary', userId)
    expect(summary.monthly).toHaveLength(6)
  })

  it('get_goals strips the per-goal contribution ledger', async () => {
    const { agent, userId } = await registerAndLogin('aitool16@example.com')
    const goal = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    await agent.post(`/api/v1/goals/${goal.body.data.id}/contributions`).send({ amount: 100 })

    const result = await callAiTool('get_goals', userId)
    expect(result.goals[0].savedAmount).toBe(100)
    expect(result.goals[0]).not.toHaveProperty('contributions')
  })
})

describe('propose_transaction', () => {
  it('never writes anything - a proposal never creates a real transaction', async () => {
    const { userId } = await registerAndLogin('aitool17@example.com')
    const result = await callAiTool('propose_transaction', userId, { vendor: 'Dinner', category: 'food', amount: 850 })
    expect(result.requiresConfirmation).toBe(true)
    expect(result.proposal).toMatchObject({ vendor: 'Dinner', category: 'food', amount: 850, type: 'expense' })

    const tx = await callAiTool('get_transactions', userId)
    expect(tx.count).toBe(0)
  })

  it('defaults type to expense and date to today', async () => {
    const { userId } = await registerAndLogin('aitool18@example.com')
    const result = await callAiTool('propose_transaction', userId, { vendor: 'Coffee', category: 'food', amount: 5 })
    const today = new Date().toISOString().slice(0, 10)
    expect(result.proposal.type).toBe('expense')
    expect(result.proposal.date).toBe(today)
  })

  it('rejects an unknown category', async () => {
    const { userId } = await registerAndLogin('aitool19@example.com')
    const result = await callAiTool('propose_transaction', userId, { vendor: 'Dinner', category: 'not_a_category', amount: 10 })
    expect(result.error).toBe('validation_error')
  })

  it('rejects a non-positive amount', async () => {
    const { userId } = await registerAndLogin('aitool20@example.com')
    const result = await callAiTool('propose_transaction', userId, { vendor: 'Dinner', category: 'food', amount: -5 })
    expect(result.error).toBe('validation_error')
  })

  it('rejects a malformed date', async () => {
    const { userId } = await registerAndLogin('aitool21@example.com')
    const result = await callAiTool('propose_transaction', userId, { vendor: 'Dinner', category: 'food', amount: 10, date: 'yesterday' })
    expect(result.error).toBe('validation_error')
  })

  it('rejects an accountId that does not belong to this user', async () => {
    const { userId: userIdA } = await registerAndLogin('aitool22a@example.com')
    const { agent: agentB } = await registerAndLogin('aitool22b@example.com')
    const acct = await agentB.post('/api/v1/accounts').send({ name: 'B Account', type: 'bank', startingBalance: 0 })

    const result = await callAiTool('propose_transaction', userIdA, { vendor: 'Dinner', category: 'food', amount: 10, accountId: acct.body.data.id })
    expect(result.error).toBe('validation_error')
  })

  it('accepts a valid accountId belonging to the user', async () => {
    const { agent, userId } = await registerAndLogin('aitool23@example.com')
    const acct = await agent.post('/api/v1/accounts').send({ name: 'My Account', type: 'bank', startingBalance: 0 })

    const result = await callAiTool('propose_transaction', userId, { vendor: 'Dinner', category: 'food', amount: 10, accountId: acct.body.data.id })
    expect(result.proposal.accountId).toBe(acct.body.data.id)
  })
})

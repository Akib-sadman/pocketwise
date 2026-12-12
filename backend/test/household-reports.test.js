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
  const create = await owner.post('/api/v1/households').send({ name: 'Reports Test Family' })
  const householdId = create.body.data.id
  const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
  await verifyAllEmails()
  await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
  return { owner, ownerId, member, memberId, householdId }
}

describe('household reports', () => {
  it('a read_only_member can view the report; a non-member cannot', async () => {
    const { owner, member, householdId } = await makeHouseholdWithMember('reportowner1@example.com', 'reportmember1@example.com', 'read_only_member')
    const view = await member.get(`/api/v1/households/${householdId}/reports`)
    expect(view.status).toBe(200)
    expect(view.body.data.period).toMatch(/^\d{4}-\d{2}-01$/)

    const { agent: outsider } = await registerAndLogin('reportoutsider1@example.com')
    const denied = await outsider.get(`/api/v1/households/${householdId}/reports`)
    expect(denied.status).toBe(403)
  })

  it('aggregates spending, budget performance, bill burden, savings progress, and contribution analysis correctly', async () => {
    const { owner, ownerId, member, memberId, householdId } = await makeHouseholdWithMember('reportowner2@example.com', 'reportmember2@example.com', 'adult_member')

    await owner.post('/api/v1/spending-open').send({ vendor: 'Groceries run', category: 'groceries', amount: 150, householdId })
    await member.post('/api/v1/spending-open').send({ vendor: 'Another groceries run', category: 'groceries', amount: 50, householdId })
    await owner.post('/api/v1/spending-open').send({ vendor: 'Electric bill payment', category: 'bills', amount: 80, householdId })

    await owner.put(`/api/v1/households/${householdId}/budgets`).send({ budgets: { groceries: 250, bills: 100 } })

    const bill = await owner.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Internet', category: 'bills', amount: 60, dueDay: 5 })
    await owner.post(`/api/v1/households/${householdId}/bills/${bill.body.data.id}/pay`).send({})
    const inactiveBill = await owner.post(`/api/v1/households/${householdId}/bills`).send({ name: 'Old Gym', category: 'other', amount: 40, dueDay: 1 })
    await owner.put(`/api/v1/households/${householdId}/bills/${inactiveBill.body.data.id}`).send({ isActive: false })

    await owner.post(`/api/v1/households/${householdId}/subscriptions`).send({
      name: 'Amazon Prime', category: 'shopping', amount: 120, billingCycle: 'yearly', nextBillingDate: '2027-01-01',
    })

    const goal = await owner.post(`/api/v1/households/${householdId}/goals`).send({ name: 'Vacation Fund', targetAmount: 1000 })
    await owner.post(`/api/v1/households/${householdId}/goals/${goal.body.data.id}/contributions`).send({ amount: 300 })

    await owner.put(`/api/v1/households/${householdId}/contributions/targets/${ownerId}`).send({ amount: 40000 })
    await owner.post(`/api/v1/households/${householdId}/contributions`).send({ amount: 40000 })

    const report = await owner.get(`/api/v1/households/${householdId}/reports`)
    expect(report.status).toBe(200)
    const data = report.body.data

    expect(data.householdSpending.total).toBe(280)
    const groceries = data.householdSpending.byCategory.find((c) => c.category === 'groceries')
    expect(groceries.amount).toBe(200)

    expect(data.budgetPerformance.totalBudget).toBe(350)
    expect(data.budgetPerformance.totalSpent).toBe(280)
    const groceriesBudget = data.budgetPerformance.byCategory.find((c) => c.category === 'groceries')
    expect(groceriesBudget.spent).toBe(200)
    expect(groceriesBudget.budget).toBe(250)
    expect(groceriesBudget.percentComplete).toBe(80)

    expect(data.billBurden.totalMonthlyCommitted).toBe(70)
    expect(data.billBurden.bills).toHaveLength(1)
    expect(data.billBurden.bills[0].paidThisPeriod).toBe(true)
    expect(data.billBurden.subscriptions).toHaveLength(1)
    expect(data.billBurden.subscriptions[0].paidForCurrentCycle).toBe(false)
    expect(data.billBurden.paidCount).toBe(1)
    expect(data.billBurden.unpaidCount).toBe(1)

    expect(data.savingsProgress.totalTarget).toBe(1000)
    expect(data.savingsProgress.totalSaved).toBe(300)
    expect(data.savingsProgress.goals).toHaveLength(1)
    expect(data.savingsProgress.goals[0].percentComplete).toBe(30)

    expect(data.contributionAnalysis.householdTarget).toBe(40000)
    expect(data.contributionAnalysis.householdActual).toBe(40000)
  })

  it('rejects a calendar-invalid period', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('reportowner3@example.com', 'reportmember3@example.com', 'adult_member')
    const res = await owner.get(`/api/v1/households/${householdId}/reports?period=2026-02-30`)
    expect(res.status).toBe(400)
  })

  it('defaults to the current month when no period is given', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('reportowner4@example.com', 'reportmember4@example.com', 'adult_member')
    const now = new Date()
    const expectedPeriod = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`
    const res = await owner.get(`/api/v1/households/${householdId}/reports`)
    expect(res.body.data.period).toBe(expectedPeriod)
  })
})

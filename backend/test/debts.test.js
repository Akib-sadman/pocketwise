import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import crypto from 'crypto'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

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
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

const baseDebtInput = { name: 'Car loan', debtType: 'auto_loan', principal: 10000, interestRatePct: 6, termMonths: 12, startDate: '2026-01-01' }

describe('POST /api/debts validation', () => {
  it('rejects a non-positive principal', async () => {
    const agent = await registerAndLogin('debt1@example.com')
    const res = await agent.post('/api/v1/debts').send({ ...baseDebtInput, principal: 0 })
    expect(res.status).toBe(400)
  })

  it('rejects an unknown debtType', async () => {
    const agent = await registerAndLogin('debt2@example.com')
    const res = await agent.post('/api/v1/debts').send({ ...baseDebtInput, debtType: 'space_loan' })
    expect(res.status).toBe(400)
  })

  it('rejects a negative interest rate', async () => {
    const agent = await registerAndLogin('debt3@example.com')
    const res = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: -1 })
    expect(res.status).toBe(400)
  })

  it('rejects a calendar-invalid startDate', async () => {
    const agent = await registerAndLogin('debt4@example.com')
    const res = await agent.post('/api/v1/debts').send({ ...baseDebtInput, startDate: '2026-02-30' })
    expect(res.status).toBe(400)
  })

  it('accepts a 0% interest rate (interest-free loan)', async () => {
    const agent = await registerAndLogin('debt5@example.com')
    const res = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })
    expect(res.status).toBe(201)
    expect(res.body.data.interestRatePct).toBe(0)
  })

  it('creates a valid debt', async () => {
    const agent = await registerAndLogin('debt6@example.com')
    const res = await agent.post('/api/v1/debts').send(baseDebtInput)
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Car loan', debtType: 'auto_loan', principal: 10000, interestRatePct: 6, termMonths: 12, isActive: true })
  })
})

describe('GET /api/debts status computation', () => {
  it('a brand-new debt with no payments has the full principal outstanding and a real monthly payment', async () => {
    const agent = await registerAndLogin('debtstatus1@example.com')
    await agent.post('/api/v1/debts').send(baseDebtInput)
    const res = await agent.get('/api/v1/debts')
    const debt = res.body.data[0]
    expect(debt.remainingPrincipal).toBe(10000)
    expect(debt.paymentsMade).toBe(0)
    expect(debt.isPaidOff).toBe(false)
    expect(debt.monthlyPayment).toBeGreaterThan(860)
    expect(debt.monthlyPayment).toBeLessThan(861)
    expect(debt.payoff.payoffPossible).toBe(true)
    expect(debt.payoff.monthsRemaining).toBeGreaterThan(0)
  })

  it('recording a payment reduces remaining principal by the actual principal portion, not the full payment amount', async () => {
    const agent = await registerAndLogin('debtstatus2@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })
    await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 1000 })
    const res = await agent.get('/api/v1/debts')
    const debt = res.body.data[0]
    expect(debt.remainingPrincipal).toBe(9000)
    expect(debt.totalPrincipalPaid).toBe(1000)
    expect(debt.totalInterestPaid).toBe(0)
    expect(debt.paymentsMade).toBe(1)
  })

  it('a fully paid-off debt reports isPaidOff and omits the payoff projection', async () => {
    const agent = await registerAndLogin('debtstatus3@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, principal: 1000, interestRatePct: 0, termMonths: 1 })
    await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 1000 })
    const res = await agent.get('/api/v1/debts')
    const debt = res.body.data[0]
    expect(debt.isPaidOff).toBe(true)
    expect(debt.remainingPrincipal).toBe(0)
    expect(debt.payoff).toBeUndefined()
  })

  it('an overpayment clamps remaining principal to exactly zero, never negative', async () => {
    const agent = await registerAndLogin('debtstatus4@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, principal: 500, interestRatePct: 0, termMonths: 1 })
    await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 5000 })
    const res = await agent.get('/api/v1/debts')
    expect(res.body.data[0].remainingPrincipal).toBe(0)
  })

  it('the payments list is included, newest first', async () => {
    const agent = await registerAndLogin('debtstatus5@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })
    await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 100, note: 'first' })
    await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 200, note: 'second' })
    const res = await agent.get('/api/v1/debts')
    const notes = res.body.data[0].payments.map((p) => p.note)
    expect(notes).toEqual(['second', 'first'])
  })
})

describe('PUT /api/debts/:id', () => {
  it('updates principal and interestRatePct', async () => {
    const agent = await registerAndLogin('debtupdate1@example.com')
    const create = await agent.post('/api/v1/debts').send(baseDebtInput)
    const res = await agent.put(`/api/v1/debts/${create.body.data.id}`).send({ principal: 12000, interestRatePct: 7.5 })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ principal: 12000, interestRatePct: 7.5 })
  })

  it('404s updating another user\'s debt (IDOR)', async () => {
    const owner = await registerAndLogin('debtowner1@example.com')
    const other = await registerAndLogin('debtother1@example.com')
    const create = await owner.post('/api/v1/debts').send(baseDebtInput)
    const res = await other.put(`/api/v1/debts/${create.body.data.id}`).send({ principal: 1 })
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/debts/:id', () => {
  it('deletes a debt', async () => {
    const agent = await registerAndLogin('debtdelete1@example.com')
    const create = await agent.post('/api/v1/debts').send(baseDebtInput)
    const del = await agent.delete(`/api/v1/debts/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get('/api/v1/debts')
    expect(list.body.data).toHaveLength(0)
  })

  it('404s deleting another user\'s debt (IDOR)', async () => {
    const owner = await registerAndLogin('debtowner2@example.com')
    const other = await registerAndLogin('debtother2@example.com')
    const create = await owner.post('/api/v1/debts').send(baseDebtInput)
    const res = await other.delete(`/api/v1/debts/${create.body.data.id}`)
    expect(res.status).toBe(404)
  })
})

describe('debt payments', () => {
  it('allows multiple payments in the same period (freeform, not cycle-locked)', async () => {
    const agent = await registerAndLogin('debtpay1@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })
    const pay1 = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500 })
    const pay2 = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500 })
    expect(pay1.status).toBe(201)
    expect(pay2.status).toBe(201)
    const list = await agent.get('/api/v1/debts')
    expect(list.body.data[0].paymentsMade).toBe(2)
    expect(list.body.data[0].remainingPrincipal).toBe(9000)
  })

  it('PR-Phase 5 follow-up: resending the same idempotency key does not create a second payment', async () => {
    const agent = await registerAndLogin('debtpay-idem1@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })
    const key = crypto.randomUUID()

    const first = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500, idempotencyKey: key })
    const second = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500, idempotencyKey: key })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(second.body.data.id).toBe(first.body.data.id) 

    const list = await agent.get('/api/v1/debts')
    expect(list.body.data[0].paymentsMade).toBe(1)
  })

  it('PR-Phase 5 follow-up: two DIFFERENT idempotency keys for the same amount are both real, separate payments (freeform behavior preserved)', async () => {
    const agent = await registerAndLogin('debtpay-idem2@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })

    const first = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500, idempotencyKey: crypto.randomUUID() })
    const second = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500, idempotencyKey: crypto.randomUUID() })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(second.body.data.id).not.toBe(first.body.data.id)

    const list = await agent.get('/api/v1/debts')
    expect(list.body.data[0].paymentsMade).toBe(2)
  })

  it('PR-Phase 5 follow-up: a caller that sends no idempotency key at all keeps the exact old unconditional behavior', async () => {
    const agent = await registerAndLogin('debtpay-idem3@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })

    const first = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500 })
    const second = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 500 })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(second.body.data.id).not.toBe(first.body.data.id)

    const list = await agent.get('/api/v1/debts')
    expect(list.body.data[0].paymentsMade).toBe(2)
  })

  it('removes a payment and the remaining principal recalculates', async () => {
    const agent = await registerAndLogin('debtpay2@example.com')
    const create = await agent.post('/api/v1/debts').send({ ...baseDebtInput, interestRatePct: 0 })
    const pay = await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 1000 })
    const del = await agent.delete(`/api/v1/debts/${create.body.data.id}/payments/${pay.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get('/api/v1/debts')
    expect(list.body.data[0].remainingPrincipal).toBe(10000)
    expect(list.body.data[0].paymentsMade).toBe(0)
  })

  it('404s removing a payment that belongs to a different debt', async () => {
    const agent = await registerAndLogin('debtpay3@example.com')
    const debtA = await agent.post('/api/v1/debts').send(baseDebtInput)
    const debtB = await agent.post('/api/v1/debts').send(baseDebtInput)
    const pay = await agent.post(`/api/v1/debts/${debtA.body.data.id}/payments`).send({ amount: 100 })
    const res = await agent.delete(`/api/v1/debts/${debtB.body.data.id}/payments/${pay.body.data.id}`)
    expect(res.status).toBe(404)
  })

  it('404s paying another user\'s debt (IDOR)', async () => {
    const owner = await registerAndLogin('debtowner3@example.com')
    const other = await registerAndLogin('debtother3@example.com')
    const create = await owner.post('/api/v1/debts').send(baseDebtInput)
    const res = await other.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 100 })
    expect(res.status).toBe(404)
  })
})

describe('GET /api/debts/:id/schedule', () => {
  it('returns termMonths rows ending at zero balance', async () => {
    const agent = await registerAndLogin('debtschedule1@example.com')
    const create = await agent.post('/api/v1/debts').send(baseDebtInput)
    const res = await agent.get(`/api/v1/debts/${create.body.data.id}/schedule`)
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(12)
    expect(res.body.data.at(-1).remainingBalance).toBe(0)
  })

  it('is independent of actual payment history - unaffected by a recorded payment', async () => {
    const agent = await registerAndLogin('debtschedule2@example.com')
    const create = await agent.post('/api/v1/debts').send(baseDebtInput)
    const before = await agent.get(`/api/v1/debts/${create.body.data.id}/schedule`)
    await agent.post(`/api/v1/debts/${create.body.data.id}/payments`).send({ amount: 5000 })
    const after = await agent.get(`/api/v1/debts/${create.body.data.id}/schedule`)
    expect(after.body.data).toEqual(before.body.data)
  })

  it('404s another user\'s debt schedule (IDOR)', async () => {
    const owner = await registerAndLogin('debtowner4@example.com')
    const other = await registerAndLogin('debtother4@example.com')
    const create = await owner.post('/api/v1/debts').send(baseDebtInput)
    const res = await other.get(`/api/v1/debts/${create.body.data.id}/schedule`)
    expect(res.status).toBe(404)
  })
})

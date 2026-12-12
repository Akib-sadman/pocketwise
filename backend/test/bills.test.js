import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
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

function freezeTo(isoUtcDate) {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(isoUtcDate))
}

describe('POST /api/bills validation', () => {
  it('rejects a monthly bill missing dueDay', async () => {
    const agent = await registerAndLogin('bill1@example.com')
    const res = await agent.post('/api/v1/bills').send({ name: 'Rent', category: 'bills', amount: 500, recurrence: 'monthly' })
    expect(res.status).toBe(400)
  })

  it('rejects a monthly bill that also supplies dueDate', async () => {
    const agent = await registerAndLogin('bill2@example.com')
    const res = await agent
      .post('/api/v1/bills')
      .send({ name: 'Rent', category: 'bills', amount: 500, recurrence: 'monthly', dueDay: 5, dueDate: '2026-03-05' })
    expect(res.status).toBe(400)
  })

  it('rejects a one_time bill missing dueDate', async () => {
    const agent = await registerAndLogin('bill3@example.com')
    const res = await agent.post('/api/v1/bills').send({ name: 'Car repair', category: 'transport', amount: 200, recurrence: 'one_time' })
    expect(res.status).toBe(400)
  })

  it('rejects an unknown category', async () => {
    const agent = await registerAndLogin('bill4@example.com')
    const res = await agent
      .post('/api/v1/bills')
      .send({ name: 'Rent', category: 'not_a_real_category', amount: 500, recurrence: 'monthly', dueDay: 5 })
    expect(res.status).toBe(400)
  })

  it('rejects a calendar-invalid dueDate', async () => {
    const agent = await registerAndLogin('bill5@example.com')
    const res = await agent
      .post('/api/v1/bills')
      .send({ name: 'Car repair', category: 'transport', amount: 200, recurrence: 'one_time', dueDate: '2026-02-30' })
    expect(res.status).toBe(400)
  })

  it('creates a valid monthly bill', async () => {
    const agent = await registerAndLogin('bill6@example.com')
    const res = await agent
      .post('/api/v1/bills')
      .send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Internet', recurrence: 'monthly', dueDay: 10, amount: 60, isActive: true })
  })

  it('creates a valid one_time bill', async () => {
    const agent = await registerAndLogin('bill7@example.com')
    const res = await agent
      .post('/api/v1/bills')
      .send({ name: 'Car repair', category: 'transport', amount: 200, recurrence: 'one_time', dueDate: '2026-05-01' })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Car repair', recurrence: 'one_time', dueDate: '2026-05-01', amount: 200 })
  })
})

describe('GET /api/bills status computation', () => {
  afterEach(() => vi.useRealTimers())

  it('a monthly bill due today is dueSoon, not overdue, daysUntilDue 0', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billstatus1@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 15 })
    const res = await agent.get('/api/v1/bills')
    const bill = res.body.data[0]
    expect(bill).toMatchObject({ dueDate: '2026-03-15', paid: false, daysUntilDue: 0, isOverdue: false, isDueSoon: true })
  })

  it('a monthly bill due 3 days ago and unpaid is overdue', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billstatus2@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 12 })
    const res = await agent.get('/api/v1/bills')
    const bill = res.body.data[0]
    expect(bill).toMatchObject({ dueDate: '2026-03-12', paid: false, daysUntilDue: -3, isOverdue: true, isDueSoon: false })
  })

  it('a monthly bill due in 10 days is neither overdue nor dueSoon (outside the 7-day window)', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billstatus3@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 25 })
    const res = await agent.get('/api/v1/bills')
    const bill = res.body.data[0]
    expect(bill).toMatchObject({ dueDate: '2026-03-25', paid: false, daysUntilDue: 10, isOverdue: false, isDueSoon: false })
  })

  it('clamps dueDay 31 to the real last day of a shorter month', async () => {
    freezeTo('2026-04-10T12:00:00Z') 
    const agent = await registerAndLogin('billstatus4@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Rent', category: 'bills', amount: 500, recurrence: 'monthly', dueDay: 31 })
    const res = await agent.get('/api/v1/bills')
    const bill = res.body.data[0]
    expect(bill.dueDate).toBe('2026-04-30')
  })

  it('a paid bill is never overdue or dueSoon regardless of date', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billstatus5@example.com')
    const create = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    await agent.post(`/api/v1/bills/${create.body.data.id}/pay`).send({})
    const res = await agent.get('/api/v1/bills')
    const bill = res.body.data[0]
    expect(bill).toMatchObject({ paid: true, isOverdue: false, isDueSoon: false })
  })

  it('an inactive bill is never overdue or dueSoon, even past its due date and unpaid', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billstatus7@example.com')
    const create = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 1 })
    await agent.put(`/api/v1/bills/${create.body.data.id}`).send({ isActive: false })
    const res = await agent.get('/api/v1/bills')
    const bill = res.body.data[0]
    expect(bill).toMatchObject({ isActive: false, paid: false, isOverdue: false, isDueSoon: false })
  })

  it('a one_time bill due tomorrow is dueSoon with the exact dueDate', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billstatus6@example.com')
    await agent.post('/api/v1/bills').send({ name: 'Car repair', category: 'transport', amount: 200, recurrence: 'one_time', dueDate: '2026-03-16' })
    const res = await agent.get('/api/v1/bills')
    const bill = res.body.data[0]
    expect(bill).toMatchObject({ dueDate: '2026-03-16', paid: false, daysUntilDue: 1, isOverdue: false, isDueSoon: true })
  })
})

describe('PUT /api/bills/:id', () => {
  it('rejects setting dueDay on a one_time bill', async () => {
    const agent = await registerAndLogin('billupdate1@example.com')
    const create = await agent
      .post('/api/v1/bills')
      .send({ name: 'Car repair', category: 'transport', amount: 200, recurrence: 'one_time', dueDate: '2026-05-01' })
    const res = await agent.put(`/api/v1/bills/${create.body.data.id}`).send({ dueDay: 5 })
    expect(res.status).toBe(400)
  })

  it('rejects setting dueDate on a monthly bill', async () => {
    const agent = await registerAndLogin('billupdate2@example.com')
    const create = await agent
      .post('/api/v1/bills')
      .send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const res = await agent.put(`/api/v1/bills/${create.body.data.id}`).send({ dueDate: '2026-05-01' })
    expect(res.status).toBe(400)
  })

  it('updates the amount and isActive', async () => {
    const agent = await registerAndLogin('billupdate3@example.com')
    const create = await agent
      .post('/api/v1/bills')
      .send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const res = await agent.put(`/api/v1/bills/${create.body.data.id}`).send({ amount: 75, isActive: false })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ amount: 75, isActive: false })
  })

  it('404s updating another user\'s bill (IDOR)', async () => {
    const owner = await registerAndLogin('billowner1@example.com')
    const other = await registerAndLogin('billother1@example.com')
    const create = await owner
      .post('/api/v1/bills')
      .send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const res = await other.put(`/api/v1/bills/${create.body.data.id}`).send({ amount: 999 })
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/bills/:id', () => {
  it('deletes a bill and it no longer appears in the list', async () => {
    const agent = await registerAndLogin('billdelete1@example.com')
    const create = await agent
      .post('/api/v1/bills')
      .send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const del = await agent.delete(`/api/v1/bills/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get('/api/v1/bills')
    expect(list.body.data).toHaveLength(0)
  })

  it('404s deleting another user\'s bill (IDOR)', async () => {
    const owner = await registerAndLogin('billowner2@example.com')
    const other = await registerAndLogin('billother2@example.com')
    const create = await owner
      .post('/api/v1/bills')
      .send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const res = await other.delete(`/api/v1/bills/${create.body.data.id}`)
    expect(res.status).toBe(404)
  })
})

describe('bill payments', () => {
  afterEach(() => vi.useRealTimers())

  it('pays a monthly bill for the current period, then rejects a second pay for the same period', async () => {
    const agent = await registerAndLogin('billpay1@example.com')
    const create = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const pay = await agent.post(`/api/v1/bills/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(201)
    expect(pay.body.data.amount).toBe(60)
    const again = await agent.post(`/api/v1/bills/${create.body.data.id}/pay`).send({})
    expect(again.status).toBe(400)
  })

  it('pays a one_time bill and it stays paid (single ever cycle)', async () => {
    const agent = await registerAndLogin('billpay2@example.com')
    const create = await agent
      .post('/api/v1/bills')
      .send({ name: 'Car repair', category: 'transport', amount: 200, recurrence: 'one_time', dueDate: '2026-05-01' })
    const pay = await agent.post(`/api/v1/bills/${create.body.data.id}/pay`).send({})
    expect(pay.status).toBe(201)
    const list = await agent.get('/api/v1/bills')
    expect(list.body.data[0].paid).toBe(true)
  })

  it('supports a custom paid amount different from the bill amount', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billpay3@example.com')
    const create = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const pay = await agent.post(`/api/v1/bills/${create.body.data.id}/pay`).send({ amount: 65.5 })
    expect(pay.body.data.amount).toBe(65.5)
  })

  it('undoes a payment, making the bill unpaid again', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billpay4@example.com')
    const create = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    await agent.post(`/api/v1/bills/${create.body.data.id}/pay`).send({})
    const undo = await agent.delete(`/api/v1/bills/${create.body.data.id}/payments`)
    expect(undo.status).toBe(200)
    const list = await agent.get('/api/v1/bills')
    expect(list.body.data[0].paid).toBe(false)
  })

  it('treats any day of a month as that month when paying a monthly bill, so it shows paid and cannot be paid twice', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('billpay-period@example.com')
    const create = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const id = create.body.data.id
    const pay = await agent.post(`/api/v1/bills/${id}/pay`).send({ period: '2026-03-15' })
    expect(pay.status).toBe(201)
    expect(pay.body.data.period).toBe('2026-03-01')
    const list = await agent.get('/api/v1/bills')
    expect(list.body.data[0].paid).toBe(true)
    const again = await agent.post(`/api/v1/bills/${id}/pay`).send({ period: '2026-03-01' })
    expect(again.status).toBe(400)
    const undo = await agent.delete(`/api/v1/bills/${id}/payments?period=2026-03-20`)
    expect(undo.status).toBe(200)
  })

  it('404s undoing a payment that was never made', async () => {
    const agent = await registerAndLogin('billpay5@example.com')
    const create = await agent.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const res = await agent.delete(`/api/v1/bills/${create.body.data.id}/payments`)
    expect(res.status).toBe(404)
  })

  it('404s paying another user\'s bill (IDOR)', async () => {
    const owner = await registerAndLogin('billowner3@example.com')
    const other = await registerAndLogin('billother3@example.com')
    const create = await owner.post('/api/v1/bills').send({ name: 'Internet', category: 'bills', amount: 60, recurrence: 'monthly', dueDay: 10 })
    const res = await other.post(`/api/v1/bills/${create.body.data.id}/pay`).send({})
    expect(res.status).toBe(404)
  })
})

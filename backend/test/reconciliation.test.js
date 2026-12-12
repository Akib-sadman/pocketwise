import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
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

describe('account reconciliation', () => {
  it('reports balanced with no suggestions when the statement matches the computed balance exactly', async () => {
    const agent = await registerAndLogin('recon1@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id
    await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 300, type: 'expense', accountId, date: '2026-09-01' })

    const res = await agent.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-10', statementBalance: 700 })
    expect(res.status).toBe(201)
    expect(res.body.data.status).toBe('balanced')
    expect(res.body.data.difference).toBe(0)
    expect(res.body.data.suggestions).toEqual([])
    expect(res.body.data.explanation).toBeUndefined()
  })

  it('flags a discrepancy and suggests the exact unreconciled transaction that closes the gap', async () => {
    const agent = await registerAndLogin('recon2@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id
    const missed = await agent
      .post('/api/v1/spending-open')
      .send({ vendor: 'Forgotten fee', category: 'bills', amount: 45, type: 'expense', accountId, date: '2026-09-01' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'food', amount: 60, type: 'expense', accountId, date: '2026-09-02' })

    const computedBalance = 1000 - 45 - 60 
    const statementBalance = computedBalance - 45 
    const res = await agent.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-10', statementBalance })
    expect(res.status).toBe(201)
    expect(res.body.data.status).toBe('discrepancy')
    expect(res.body.data.difference).toBe(-45)
    expect(res.body.data.suggestions).toHaveLength(1)
    expect(res.body.data.suggestions[0].id).toBe(missed.body.data.id)
  })

  it('excludes transactions dated after the statement date from the computed balance', async () => {
    const agent = await registerAndLogin('recon3@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id
    await agent.post('/api/v1/spending-open').send({ vendor: 'Before', category: 'bills', amount: 100, type: 'expense', accountId, date: '2026-09-05' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'After', category: 'bills', amount: 200, type: 'expense', accountId, date: '2026-09-15' })

    const res = await agent.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-10', statementBalance: 900 })
    expect(res.body.data.status).toBe('balanced') 
  })

  it('includes transactions occurring on the statement date itself', async () => {
    const agent = await registerAndLogin('recon4@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id
    await agent.post('/api/v1/spending-open').send({ vendor: 'Same day', category: 'bills', amount: 100, type: 'expense', accountId, date: '2026-09-10' })

    const res = await agent.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-10', statementBalance: 900 })
    expect(res.body.data.status).toBe('balanced')
  })

  it('marking a transaction reconciled removes it from future suggestion matching', async () => {
    const agent = await registerAndLogin('recon5@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id
    const tx = await agent.post('/api/v1/spending-open').send({ vendor: 'Fee', category: 'bills', amount: 45, type: 'expense', accountId, date: '2026-09-01' })

    const mark = await agent.post(`/api/v1/accounts/${accountId}/transactions/${tx.body.data.id}/reconcile`)
    expect(mark.status).toBe(200)
    expect(mark.body.data.isReconciled).toBe(true)

    const res = await agent.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-10', statementBalance: 1000 })
    expect(res.body.data.status).toBe('discrepancy')
    expect(res.body.data.suggestions).toEqual([]) 

    const unmark = await agent.post(`/api/v1/accounts/${accountId}/transactions/${tx.body.data.id}/unreconcile`)
    expect(unmark.body.data.isReconciled).toBe(false)
  })

  it('persists each reconciliation attempt and lists history newest-first', async () => {
    const agent = await registerAndLogin('recon6@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id

    await agent.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-01', statementBalance: 1000 })
    await agent.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-10', statementBalance: 950 })

    const history = await agent.get(`/api/v1/accounts/${accountId}/reconciliations`)
    expect(history.status).toBe(200)
    expect(history.body.data).toHaveLength(2)
    expect(history.body.data[0].statementDate).toBe('2026-09-10')
    expect(history.body.data[1].statementDate).toBe('2026-09-01')
  })

  it('rejects a malformed statement date', async () => {
    const agent = await registerAndLogin('recon7@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const res = await agent.post(`/api/v1/accounts/${account.body.data.id}/reconcile`).send({ statementDate: '09/10/2026', statementBalance: 1000 })
    expect(res.status).toBe(400)
  })

  it('404s reconciling on an unknown account', async () => {
    const agent = await registerAndLogin('recon8@example.com')
    const res = await agent
      .post('/api/v1/accounts/00000000-0000-0000-0000-000000000000/reconcile')
      .send({ statementDate: '2026-09-10', statementBalance: 0 })
    expect(res.status).toBe(404)
  })

  it("404s reconciling, viewing history, and marking transactions on another user's account (IDOR check)", async () => {
    const owner = await registerAndLogin('recon-owner@example.com')
    const attacker = await registerAndLogin('recon-attacker@example.com')
    const account = await owner.post('/api/v1/accounts').send({ name: 'Private', type: 'savings', startingBalance: 500 })
    const accountId = account.body.data.id
    const tx = await owner.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'food', amount: 20, accountId })

    const reconcile = await attacker.post(`/api/v1/accounts/${accountId}/reconcile`).send({ statementDate: '2026-09-10', statementBalance: 0 })
    expect(reconcile.status).toBe(404)

    const history = await attacker.get(`/api/v1/accounts/${accountId}/reconciliations`)
    expect(history.status).toBe(404)

    const mark = await attacker.post(`/api/v1/accounts/${accountId}/transactions/${tx.body.data.id}/reconcile`)
    expect(mark.status).toBe(404)
  })
})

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

describe('account currency codes', () => {
  it('stores a currency code in capitals, so conversion and display recognise it', async () => {
    const agent = await registerAndLogin('acct-currency@example.com')
    const created = await agent.post('/api/v1/accounts').send({ name: 'Dollars', type: 'bank', currency: 'usd' })
    expect(created.status).toBe(201)
    expect(created.body.data.currency).toBe('USD')
    const updated = await agent.put(`/api/v1/accounts/${created.body.data.id}`).send({ currency: 'eur' })
    expect(updated.body.data.currency).toBe('EUR')
  })

  it('rejects a currency code that is not three letters', async () => {
    const agent = await registerAndLogin('acct-currency2@example.com')
    const res = await agent.post('/api/v1/accounts').send({ name: 'Odd', type: 'bank', currency: '12$' })
    expect(res.status).toBe(400)
  })
})

describe('accounts CRUD', () => {
  it('creates an account with a starting balance and lists it back with that balance', async () => {
    const agent = await registerAndLogin('acct1@example.com')
    const res = await agent.post('/api/v1/accounts').send({ name: 'Main Wallet', type: 'cash', startingBalance: 500 })
    expect(res.status).toBe(201)
    expect(res.body.data.name).toBe('Main Wallet')
    expect(res.body.data.type).toBe('cash')
    expect(res.body.data.balance).toBe(500)
    expect(res.body.data.isActive).toBe(true)

    const list = await agent.get('/api/v1/accounts')
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].balance).toBe(500)
  })

  it('rejects an unknown account type', async () => {
    const agent = await registerAndLogin('acct2@example.com')
    const res = await agent.post('/api/v1/accounts').send({ name: 'Weird', type: 'crypto_wallet', startingBalance: 0 })
    expect(res.status).toBe(400)
  })

  it('updates name/type/isActive, and can correct the starting balance', async () => {
    const agent = await registerAndLogin('acct3@example.com')
    const create = await agent.post('/api/v1/accounts').send({ name: 'Old Name', type: 'bank', startingBalance: 100 })
    const id = create.body.data.id

    const update = await agent.put(`/api/v1/accounts/${id}`).send({ name: 'New Name', isActive: false, startingBalance: 150 })
    expect(update.status).toBe(200)
    expect(update.body.data.name).toBe('New Name')
    expect(update.body.data.isActive).toBe(false)
    expect(update.body.data.balance).toBe(150)
  })

  it("404s updating/deleting another user's account (IDOR check)", async () => {
    const owner = await registerAndLogin('acct-owner@example.com')
    const attacker = await registerAndLogin('acct-attacker@example.com')
    const create = await owner.post('/api/v1/accounts').send({ name: 'Private', type: 'savings', startingBalance: 0 })
    const id = create.body.data.id

    const updateRes = await attacker.put(`/api/v1/accounts/${id}`).send({ name: 'Hijacked' })
    expect(updateRes.status).toBe(404)
    const deleteRes = await attacker.delete(`/api/v1/accounts/${id}`)
    expect(deleteRes.status).toBe(404)
  })

  it("rejects posting a transaction against another user's account (IDOR check)", async () => {
    const victim = await registerAndLogin('acct-victim@example.com')
    const attacker = await registerAndLogin('acct-attacker2@example.com')
    const victimAccount = await victim.post('/api/v1/accounts').send({ name: "Victim's Checking", type: 'bank', startingBalance: 1000 })
    const victimAccountId = victimAccount.body.data.id

    const createRes = await attacker
      .post('/api/v1/spending-open')
      .send({ vendor: 'Hijack', category: 'other', amount: 500, accountId: victimAccountId })
    expect(createRes.status).toBe(400)

    const list = await victim.get('/api/v1/accounts')
    expect(list.body.data.find((a) => a.id === victimAccountId).balance).toBe(1000)
  })

  it("rejects updating a transaction to reference another user's account (IDOR check)", async () => {
    const victim = await registerAndLogin('acct-victim2@example.com')
    const attacker = await registerAndLogin('acct-attacker3@example.com')
    const victimAccount = await victim.post('/api/v1/accounts').send({ name: "Victim's Savings", type: 'savings', startingBalance: 1000 })
    const victimAccountId = victimAccount.body.data.id
    const attackerTx = await attacker.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'food', amount: 20 })

    const updateRes = await attacker
      .put(`/api/v1/spending-open/${attackerTx.body.data.id}`)
      .send({ accountId: victimAccountId })
    expect(updateRes.status).toBe(400)

    const list = await victim.get('/api/v1/accounts')
    expect(list.body.data.find((a) => a.id === victimAccountId).balance).toBe(1000)
  })

  it('an empty-body PUT does not leak another user\'s account (IDOR check on the no-op update path)', async () => {
    const owner = await registerAndLogin('acct-owner2@example.com')
    const attacker = await registerAndLogin('acct-attacker4@example.com')
    const create = await owner.post('/api/v1/accounts').send({ name: "Owner's Account", type: 'cash', startingBalance: 777 })
    const id = create.body.data.id

    const res = await attacker.put(`/api/v1/accounts/${id}`).send({})
    expect(res.status).toBe(404)
  })

  it('switching an existing transfer to a non-transfer type stops crediting the old destination account', async () => {
    const agent = await registerAndLogin('acct-typeswitch@example.com')
    const source = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const dest = await agent.post('/api/v1/accounts').send({ name: 'Savings', type: 'savings', startingBalance: 0 })
    const sourceId = source.body.data.id
    const destId = dest.body.data.id

    const transferRes = await agent.post('/api/v1/spending-open').send({
      vendor: 'Move to savings',
      category: 'other',
      amount: 400,
      type: 'transfer',
      accountId: sourceId,
      transferAccountId: destId,
    })
    const txId = transferRes.body.data.id

    const updateRes = await agent.put(`/api/v1/spending-open/${txId}`).send({ type: 'expense', accountId: sourceId })
    expect(updateRes.status).toBe(200)
    expect(updateRes.body.data.transferAccountId).toBeUndefined()

    const list = await agent.get('/api/v1/accounts')
    const destBalance = list.body.data.find((a) => a.id === destId).balance
    expect(destBalance).toBe(0) 
  })

  it('deleting an account does not delete its past transactions - they just lose the account reference', async () => {
    const agent = await registerAndLogin('acct-delete@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Temp', type: 'cash', startingBalance: 0 })
    const accountId = account.body.data.id
    const tx = await agent.post('/api/v1/spending-open').send({ vendor: 'Coffee', category: 'food', amount: 5, accountId })

    const del = await agent.delete(`/api/v1/accounts/${accountId}`)
    expect(del.status).toBe(200)

    const list = await agent.get('/api/v1/spending-open')
    const survived = list.body.data.find((t) => t.id === tx.body.data.id)
    expect(survived).toBeDefined()
    expect(survived.accountId).toBeUndefined()
  })
})

describe('account balance computation', () => {
  it('an expense subtracts, income adds, refund adds back - all against the same account', async () => {
    const agent = await registerAndLogin('balance1@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const accountId = account.body.data.id

    await agent.post('/api/v1/spending-open').send({ vendor: 'Rent', category: 'bills', amount: 300, type: 'expense', accountId })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Salary', category: 'other', amount: 2000, type: 'income', accountId })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Deposit refund', category: 'other', amount: 50, type: 'refund', accountId })

    const list = await agent.get('/api/v1/accounts')
    const balance = list.body.data.find((a) => a.id === accountId).balance
    expect(balance).toBe(1000 - 300 + 2000 + 50) 
  })

  it('a transfer subtracts from the source account and adds to the destination account, never counted as spending', async () => {
    const agent = await registerAndLogin('balance2@example.com')
    const source = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const dest = await agent.post('/api/v1/accounts').send({ name: 'Savings', type: 'savings', startingBalance: 0 })
    const sourceId = source.body.data.id
    const destId = dest.body.data.id

    const transferRes = await agent.post('/api/v1/spending-open').send({
      vendor: 'Move to savings',
      category: 'other',
      amount: 400,
      type: 'transfer',
      accountId: sourceId,
      transferAccountId: destId,
    })
    expect(transferRes.status).toBe(201)

    const list = await agent.get('/api/v1/accounts')
    const sourceBalance = list.body.data.find((a) => a.id === sourceId).balance
    const destBalance = list.body.data.find((a) => a.id === destId).balance
    expect(sourceBalance).toBe(600) 
    expect(destBalance).toBe(400) 

    const analytics = await agent.get('/api/v1/analytics')
    expect(analytics.body.data.byCategory.find((c) => c.name === 'other')).toBeUndefined()
  })

  it('rejects a transfer with no destination account, and a transfer to the same account as the source', async () => {
    const agent = await registerAndLogin('balance3@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 100 })
    const accountId = account.body.data.id

    const noDestination = await agent.post('/api/v1/spending-open').send({ vendor: 'Move', category: 'other', amount: 10, type: 'transfer', accountId })
    expect(noDestination.status).toBe(400)

    const sameAccount = await agent
      .post('/api/v1/spending-open')
      .send({ vendor: 'Move', category: 'other', amount: 10, type: 'transfer', accountId, transferAccountId: accountId })
    expect(sameAccount.status).toBe(400)
  })

  it('rejects a transfer with no source account, and an update that would leave a transfer one-sided', async () => {
    const agent = await registerAndLogin('balance3b@example.com')
    const a = (await agent.post('/api/v1/accounts').send({ name: 'A', type: 'bank', startingBalance: 100 })).body.data.id
    const b = (await agent.post('/api/v1/accounts').send({ name: 'B', type: 'bank', startingBalance: 100 })).body.data.id

    const noSource = await agent.post('/api/v1/spending-open').send({ vendor: 'Move', category: 'other', amount: 10, type: 'transfer', transferAccountId: b })
    expect(noSource.status).toBe(400)

    const ok = await agent.post('/api/v1/spending-open').send({ vendor: 'Move', category: 'other', amount: 10, type: 'transfer', accountId: a, transferAccountId: b })
    expect(ok.status).toBe(201)
    const dropSource = await agent.put(`/api/v1/spending-open/${ok.body.data.id}`).send({ accountId: null })
    expect(dropSource.status).toBe(400)

    const plain = await agent.post('/api/v1/spending-open').send({ vendor: 'Lunch', category: 'food', amount: 5 })
    const toTransfer = await agent.put(`/api/v1/spending-open/${plain.body.data.id}`).send({ type: 'transfer', transferAccountId: b })
    expect(toTransfer.status).toBe(400)
  })

  it('a transaction with no account still creates fine and does not affect any account balance', async () => {
    const agent = await registerAndLogin('balance4@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 100 })
    const accountId = account.body.data.id

    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Cash purchase', category: 'food', amount: 20 })
    expect(res.status).toBe(201)
    expect(res.body.data.accountId).toBeUndefined()

    const list = await agent.get('/api/v1/accounts')
    expect(list.body.data.find((a) => a.id === accountId).balance).toBe(100)
  })
})

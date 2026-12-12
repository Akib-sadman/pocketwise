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

describe('transaction details: payment method, subcategory, tags', () => {
  it('creates a transaction with a payment method, a category-matched subcategory, and tags', async () => {
    const agent = await registerAndLogin('details1@example.com')
    const res = await agent.post('/api/v1/spending-open').send({
      vendor: 'Cafe',
      category: 'food',
      amount: 12,
      paymentMethod: 'card',
      subcategory: 'coffee_shops',
      tags: ['work-trip', 'reimbursable'],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.paymentMethod).toBe('card')
    expect(res.body.data.subcategory).toBe('coffee_shops')
    expect(res.body.data.tags).toEqual(['work-trip', 'reimbursable'])
  })

  it('rejects an unknown payment method', async () => {
    const agent = await registerAndLogin('details2@example.com')
    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'shopping', amount: 10, paymentMethod: 'crypto' })
    expect(res.status).toBe(400)
  })

  it("rejects a subcategory that doesn't belong to the given category", async () => {
    const agent = await registerAndLogin('details3@example.com')
    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'food', amount: 10, subcategory: 'flights' })
    expect(res.status).toBe(400)
  })

  it('a transaction with no payment method/subcategory/tags defaults to an empty tags array and no payment method/subcategory', async () => {
    const agent = await registerAndLogin('details4@example.com')
    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'other', amount: 10 })
    expect(res.status).toBe(201)
    expect(res.body.data.tags).toEqual([])
    expect(res.body.data.paymentMethod).toBeUndefined()
    expect(res.body.data.subcategory).toBeUndefined()
  })

  it('can update tags (including clearing them to an empty array) and payment method', async () => {
    const agent = await registerAndLogin('details5@example.com')
    const create = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'other', amount: 10, tags: ['a', 'b'], paymentMethod: 'cash' })
    const id = create.body.data.id

    const update = await agent.put(`/api/v1/spending-open/${id}`).send({ tags: ['c'], paymentMethod: 'bank_transfer' })
    expect(update.status).toBe(200)
    expect(update.body.data.tags).toEqual(['c'])
    expect(update.body.data.paymentMethod).toBe('bank_transfer')

    const cleared = await agent.put(`/api/v1/spending-open/${id}`).send({ tags: [], paymentMethod: null })
    expect(cleared.status).toBe(200)
    expect(cleared.body.data.tags).toEqual([])
    expect(cleared.body.data.paymentMethod).toBeUndefined()
  })

  it('changing category without resending subcategory clears the now-stale subcategory', async () => {
    const agent = await registerAndLogin('details6@example.com')
    const create = await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 10, subcategory: 'coffee_shops' })
    const id = create.body.data.id

    const update = await agent.put(`/api/v1/spending-open/${id}`).send({ category: 'shopping' })
    expect(update.status).toBe(200)
    expect(update.body.data.category).toBe('shopping')
    expect(update.body.data.subcategory).toBeUndefined()
  })

  it('changing category and providing a matching new subcategory in the same request keeps it', async () => {
    const agent = await registerAndLogin('details7@example.com')
    const create = await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 10, subcategory: 'coffee_shops' })
    const id = create.body.data.id

    const update = await agent.put(`/api/v1/spending-open/${id}`).send({ category: 'shopping', subcategory: 'clothing' })
    expect(update.status).toBe(200)
    expect(update.body.data.subcategory).toBe('clothing')
  })

  it('rejects setting subcategory via PUT without also sending a matching category (IDOR-adjacent validation-bypass check)', async () => {
    const agent = await registerAndLogin('details9@example.com')
    const create = await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 10 })
    const id = create.body.data.id

    const noCategoryRes = await agent.put(`/api/v1/spending-open/${id}`).send({ subcategory: 'flights' })
    expect(noCategoryRes.status).toBe(400)

    const mismatchRes = await agent.put(`/api/v1/spending-open/${id}`).send({ category: 'transport', subcategory: 'dining_out' })
    expect(mismatchRes.status).toBe(400)

    const list = await agent.get('/api/v1/spending-open')
    const untouched = list.body.data.find((t) => t.id === id)
    expect(untouched.category).toBe('food')
    expect(untouched.subcategory).toBeUndefined()
  })

  it('lowercases and deduplicates tags', async () => {
    const agent = await registerAndLogin('details10@example.com')
    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'other', amount: 10, tags: ['Work', 'work', 'WORK', 'Reimbursable'] })
    expect(res.status).toBe(201)
    expect(res.body.data.tags.sort()).toEqual(['reimbursable', 'work'])
  })

  it('rejects more than 10 tags or a tag longer than 30 characters', async () => {
    const agent = await registerAndLogin('details8@example.com')
    const tooMany = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'other', amount: 10, tags: Array.from({ length: 11 }, (_, i) => `t${i}`) })
    expect(tooMany.status).toBe(400)

    const tooLong = await agent.post('/api/v1/spending-open').send({ vendor: 'Shop', category: 'other', amount: 10, tags: ['x'.repeat(31)] })
    expect(tooLong.status).toBe(400)
  })
  it('accepts an income source as the subcategory of an "other" income transaction', async () => {
    const agent = await registerAndLogin('details11@example.com')
    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Acme Corp', category: 'other', amount: 5000, type: 'income', subcategory: 'salary' })
    expect(res.status).toBe(201)
    expect(res.body.data.subcategory).toBe('salary')
  })

  it('filters the list by subcategory and by type', async () => {
    const agent = await registerAndLogin('details12@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 10, subcategory: 'coffee_shops' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Diner', category: 'food', amount: 20, subcategory: 'dining_out' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Acme Corp', category: 'other', amount: 5000, type: 'income', subcategory: 'salary' })

    const bySub = await agent.get('/api/v1/spending-open?category=food&subcategory=coffee_shops')
    expect(bySub.status).toBe(200)
    expect(bySub.body.data.map((t) => t.vendor)).toEqual(['Cafe'])

    const byType = await agent.get('/api/v1/spending-open?type=income')
    expect(byType.status).toBe(200)
    expect(byType.body.data.map((t) => t.vendor)).toEqual(['Acme Corp'])

    const badType = await agent.get('/api/v1/spending-open?type=bogus')
    expect(badType.status).toBe(400)
  })
})

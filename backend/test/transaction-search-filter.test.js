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

describe('GET /spending-open search/filter', () => {
  it('filters by category', async () => {
    const agent = await registerAndLogin('filter1@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 10 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Bus', category: 'transport', amount: 5 })

    const res = await agent.get('/api/v1/spending-open?category=food')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].vendor).toBe('Cafe')
  })

  it('filters by accountId, matching either side of a transfer', async () => {
    const agent = await registerAndLogin('filter2@example.com')
    const source = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 1000 })
    const dest = await agent.post('/api/v1/accounts').send({ name: 'Savings', type: 'savings', startingBalance: 0 })
    const sourceId = source.body.data.id
    const destId = dest.body.data.id

    await agent.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'groceries', amount: 20, accountId: sourceId })
    await agent.post('/api/v1/spending-open').send({
      vendor: 'Move',
      category: 'other',
      amount: 100,
      type: 'transfer',
      accountId: sourceId,
      transferAccountId: destId,
    })
    await agent.post('/api/v1/spending-open').send({ vendor: 'No account', category: 'other', amount: 5 })

    const bySource = await agent.get(`/api/v1/spending-open?accountId=${sourceId}`)
    expect(bySource.body.data).toHaveLength(2)

    const byDest = await agent.get(`/api/v1/spending-open?accountId=${destId}`)
    expect(byDest.body.data).toHaveLength(1)
    expect(byDest.body.data[0].vendor).toBe('Move')
  })

  it('filters by search across vendor and description', async () => {
    const agent = await registerAndLogin('filter3@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Starbucks Coffee', category: 'food', amount: 5 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Bus Pass', category: 'transport', amount: 30, description: 'monthly coffee run bundle' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Groceries', category: 'groceries', amount: 40 })

    const res = await agent.get('/api/v1/spending-open?search=coffee')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(2)
  })

  it('filters by date range, inclusive of the full "to" day', async () => {
    const agent = await registerAndLogin('filter4@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Early', category: 'other', amount: 1, date: '2026-01-01T08:00:00.000Z' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Late same day', category: 'other', amount: 2, date: '2026-01-05T23:30:00.000Z' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'After range', category: 'other', amount: 3, date: '2026-01-06T01:00:00.000Z' })

    const res = await agent.get('/api/v1/spending-open?dateFrom=2026-01-01&dateTo=2026-01-05')
    expect(res.status).toBe(200)
    const vendors = res.body.data.map((t) => t.vendor).sort()
    expect(vendors).toEqual(['Early', 'Late same day'])
  })

  it('filters by amount range', async () => {
    const agent = await registerAndLogin('filter5@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Small', category: 'other', amount: 5 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Medium', category: 'other', amount: 50 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Large', category: 'other', amount: 500 })

    const res = await agent.get('/api/v1/spending-open?minAmount=10&maxAmount=100')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].vendor).toBe('Medium')
  })

  it('filters by tags, matching any of the given tags (comma-separated, case-insensitive)', async () => {
    const agent = await registerAndLogin('filter6@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'A', category: 'other', amount: 1, tags: ['work'] })
    await agent.post('/api/v1/spending-open').send({ vendor: 'B', category: 'other', amount: 2, tags: ['travel'] })
    await agent.post('/api/v1/spending-open').send({ vendor: 'C', category: 'other', amount: 3, tags: ['personal'] })

    const res = await agent.get('/api/v1/spending-open?tags=Work,TRAVEL')
    expect(res.status).toBe(200)
    const vendors = res.body.data.map((t) => t.vendor).sort()
    expect(vendors).toEqual(['A', 'B'])
  })

  it('combines multiple filters with AND semantics', async () => {
    const agent = await registerAndLogin('filter7@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Match', category: 'food', amount: 50, tags: ['work'] })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Wrong category', category: 'transport', amount: 50, tags: ['work'] })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Wrong tag', category: 'food', amount: 50, tags: ['personal'] })

    const res = await agent.get('/api/v1/spending-open?category=food&tags=work')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].vendor).toBe('Match')
  })

  it('never returns another user\'s transactions regardless of filter values', async () => {
    const victim = await registerAndLogin('filter-victim@example.com')
    const attacker = await registerAndLogin('filter-attacker@example.com')
    await victim.post('/api/v1/spending-open').send({ vendor: 'Victim expense', category: 'food', amount: 999 })

    const res = await attacker.get('/api/v1/spending-open?category=food&minAmount=1')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(0)
  })

  it('rejects an invalid category or accountId filter value', async () => {
    const agent = await registerAndLogin('filter8@example.com')
    const badCategory = await agent.get('/api/v1/spending-open?category=not-a-real-category')
    expect(badCategory.status).toBe(400)

    const badAccountId = await agent.get('/api/v1/spending-open?accountId=not-a-uuid')
    expect(badAccountId.status).toBe(400)
  })

  it('rejects an absurdly large amount instead of 500ing on the bigint column', async () => {
    const agent = await registerAndLogin('filter9@example.com')
    const res = await agent.get('/api/v1/spending-open?maxAmount=1e20')
    expect(res.status).toBe(400)
  })

  it('rejects minAmount greater than maxAmount, and dateFrom after dateTo', async () => {
    const agent = await registerAndLogin('filter10@example.com')
    const badAmountRange = await agent.get('/api/v1/spending-open?minAmount=100&maxAmount=10')
    expect(badAmountRange.status).toBe(400)

    const badDateRange = await agent.get('/api/v1/spending-open?dateFrom=2026-02-01&dateTo=2026-01-01')
    expect(badDateRange.status).toBe(400)
  })

  it('rejects a tags filter that reduces to zero real values instead of silently matching everything', async () => {
    const agent = await registerAndLogin('filter11@example.com')
    const res = await agent.get('/api/v1/spending-open?tags=' + encodeURIComponent(', ,'))
    expect(res.status).toBe(400)
  })

  it('treats LIKE metacharacters in the search term as literal characters, not wildcards', async () => {
    const agent = await registerAndLogin('filter12@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: '50% off store', category: 'other', amount: 10 })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Totally unrelated', category: 'other', amount: 5 })

    const res = await agent.get('/api/v1/spending-open?search=' + encodeURIComponent('50%'))
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].vendor).toBe('50% off store')
  })
})

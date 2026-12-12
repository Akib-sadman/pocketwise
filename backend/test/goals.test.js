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

describe('POST /api/goals validation', () => {
  it('rejects a non-positive targetAmount', async () => {
    const agent = await registerAndLogin('goal1@example.com')
    const res = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 0 })
    expect(res.status).toBe(400)
  })

  it('rejects scheduleAmount without scheduleDay', async () => {
    const agent = await registerAndLogin('goal2@example.com')
    const res = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100 })
    expect(res.status).toBe(400)
  })

  it('rejects scheduleDay without scheduleAmount', async () => {
    const agent = await registerAndLogin('goal3@example.com')
    const res = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleDay: 5 })
    expect(res.status).toBe(400)
  })

  it('rejects a calendar-invalid targetDate', async () => {
    const agent = await registerAndLogin('goal4@example.com')
    const res = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, targetDate: '2026-02-30' })
    expect(res.status).toBe(400)
  })

  it('creates a goal with no schedule', async () => {
    const agent = await registerAndLogin('goal5@example.com')
    const res = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, targetDate: '2026-12-31' })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Emergency fund', targetAmount: 1000, targetDate: '2026-12-31', isActive: true })
    expect(res.body.data.scheduleAmount).toBeUndefined()
  })

  it('creates a goal with a valid schedule', async () => {
    const agent = await registerAndLogin('goal6@example.com')
    const res = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 15 })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ scheduleAmount: 100, scheduleDay: 15 })
  })
})

describe('GET /api/goals status computation', () => {
  afterEach(() => vi.useRealTimers())

  it('computes savedAmount/percentComplete/isAchieved from real contributions, summed as cents', async () => {
    const agent = await registerAndLogin('goalstatus1@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 250 })
    await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 150 })
    const res = await agent.get('/api/v1/goals')
    const goal = res.body.data[0]
    expect(goal).toMatchObject({ savedAmount: 400, remaining: 600, percentComplete: 40, isAchieved: false })
  })

  it('caps percentComplete at 99 short of achieving, and flips isAchieved/100% once the target is met or exceeded', async () => {
    const agent = await registerAndLogin('goalstatus2@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 999 })
    const almost = await agent.get('/api/v1/goals')
    expect(almost.body.data[0]).toMatchObject({ percentComplete: 99, isAchieved: false })

    await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 50 })
    const done = await agent.get('/api/v1/goals')
    expect(done.body.data[0]).toMatchObject({ percentComplete: 100, isAchieved: true, remaining: 0 })
  })

  it('a schedule due today with nothing contributed this cycle is dueSoon, not overdue', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('goalstatus3@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 15 })
    const res = await agent.get('/api/v1/goals')
    const schedule = res.body.data[0].schedule
    expect(schedule).toMatchObject({ nextContributionDate: '2026-03-15', contributedThisCycle: false, isOverdue: false, isDueSoon: true })
  })

  it('a schedule day already passed this month with nothing contributed is overdue', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('goalstatus4@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 5 })
    const res = await agent.get('/api/v1/goals')
    expect(res.body.data[0].schedule).toMatchObject({ nextContributionDate: '2026-03-05', isOverdue: true, isDueSoon: false })
  })

  it('contributing this month clears contributedThisCycle and suppresses overdue/dueSoon', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('goalstatus5@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 5 })
    await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 100 })
    const res = await agent.get('/api/v1/goals')
    expect(res.body.data[0].schedule).toMatchObject({ contributedThisCycle: true, isOverdue: false, isDueSoon: false })
  })

  it('an inactive goal never shows schedule overdue/dueSoon', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('goalstatus6@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 1 })
    await agent.put(`/api/v1/goals/${create.body.data.id}`).send({ isActive: false })
    const res = await agent.get('/api/v1/goals')
    expect(res.body.data[0].schedule).toMatchObject({ isOverdue: false, isDueSoon: false })
  })

  it('an achieved goal never shows schedule overdue/dueSoon even with an overdue schedule day', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('goalstatus7@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 100, scheduleAmount: 100, scheduleDay: 1 })
    await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 100 })
    const res = await agent.get('/api/v1/goals')
    expect(res.body.data[0]).toMatchObject({ isAchieved: true })
    expect(res.body.data[0].schedule).toMatchObject({ isOverdue: false, isDueSoon: false, contributionsRemaining: 0 })
  })

  it('computes contributionsRemaining as a simple ceiling division on the remaining amount', async () => {
    freezeTo('2026-03-15T12:00:00Z')
    const agent = await registerAndLogin('goalstatus8@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 300, scheduleDay: 15 })
    const res = await agent.get('/api/v1/goals')
    expect(res.body.data[0].schedule.contributionsRemaining).toBe(4)
  })

  it('a goal with no schedule has a null schedule object', async () => {
    const agent = await registerAndLogin('goalstatus9@example.com')
    await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const res = await agent.get('/api/v1/goals')
    expect(res.body.data[0].schedule).toBeNull()
  })
})

describe('PUT /api/goals/:id', () => {
  it('rejects clearing scheduleAmount alone, leaving scheduleDay set', async () => {
    const agent = await registerAndLogin('goalupdate1@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 5 })
    const res = await agent.put(`/api/v1/goals/${create.body.data.id}`).send({ scheduleAmount: null })
    expect(res.status).toBe(400)
  })

  it('accepts adding a schedule to a goal that had none, via a single update', async () => {
    const agent = await registerAndLogin('goalupdate2@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const res = await agent.put(`/api/v1/goals/${create.body.data.id}`).send({ scheduleAmount: 50, scheduleDay: 10 })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ scheduleAmount: 50, scheduleDay: 10 })
  })

  it('accepts clearing both sides of an existing schedule together', async () => {
    const agent = await registerAndLogin('goalupdate3@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 5 })
    const res = await agent.put(`/api/v1/goals/${create.body.data.id}`).send({ scheduleAmount: null, scheduleDay: null })
    expect(res.status).toBe(200)
    expect(res.body.data.scheduleAmount).toBeUndefined()
    expect(res.body.data.scheduleDay).toBeUndefined()
  })

  it('accepts updating scheduleAmount alone when scheduleDay already exists on the goal', async () => {
    const agent = await registerAndLogin('goalupdate4@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000, scheduleAmount: 100, scheduleDay: 5 })
    const res = await agent.put(`/api/v1/goals/${create.body.data.id}`).send({ scheduleAmount: 200 })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ scheduleAmount: 200, scheduleDay: 5 })
  })

  it('404s updating another user\'s goal (IDOR)', async () => {
    const owner = await registerAndLogin('goalowner1@example.com')
    const other = await registerAndLogin('goalother1@example.com')
    const create = await owner.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const res = await other.put(`/api/v1/goals/${create.body.data.id}`).send({ targetAmount: 999 })
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/goals/:id', () => {
  it('deletes a goal and it no longer appears in the list', async () => {
    const agent = await registerAndLogin('goaldelete1@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const del = await agent.delete(`/api/v1/goals/${create.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get('/api/v1/goals')
    expect(list.body.data).toHaveLength(0)
  })

  it('404s deleting another user\'s goal (IDOR)', async () => {
    const owner = await registerAndLogin('goalowner2@example.com')
    const other = await registerAndLogin('goalother2@example.com')
    const create = await owner.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const res = await other.delete(`/api/v1/goals/${create.body.data.id}`)
    expect(res.status).toBe(404)
  })
})

describe('goal contributions', () => {
  it('adds a contribution and it is reflected in the goal total', async () => {
    const agent = await registerAndLogin('goalcontrib1@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const add = await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 100, note: 'Bonus' })
    expect(add.status).toBe(201)
    expect(add.body.data).toMatchObject({ amount: 100, note: 'Bonus' })
    const list = await agent.get('/api/v1/goals')
    expect(list.body.data[0].savedAmount).toBe(100)
  })

  it('removes a contribution and the total drops accordingly', async () => {
    const agent = await registerAndLogin('goalcontrib2@example.com')
    const create = await agent.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const add = await agent.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 100 })
    const del = await agent.delete(`/api/v1/goals/${create.body.data.id}/contributions/${add.body.data.id}`)
    expect(del.status).toBe(200)
    const list = await agent.get('/api/v1/goals')
    expect(list.body.data[0].savedAmount).toBe(0)
  })

  it('404s removing a contribution that belongs to a different goal', async () => {
    const agent = await registerAndLogin('goalcontrib3@example.com')
    const goalA = await agent.post('/api/v1/goals').send({ name: 'Goal A', targetAmount: 1000 })
    const goalB = await agent.post('/api/v1/goals').send({ name: 'Goal B', targetAmount: 1000 })
    const add = await agent.post(`/api/v1/goals/${goalA.body.data.id}/contributions`).send({ amount: 100 })
    const res = await agent.delete(`/api/v1/goals/${goalB.body.data.id}/contributions/${add.body.data.id}`)
    expect(res.status).toBe(404)
  })

  it('404s adding a contribution to another user\'s goal (IDOR)', async () => {
    const owner = await registerAndLogin('goalowner3@example.com')
    const other = await registerAndLogin('goalother3@example.com')
    const create = await owner.post('/api/v1/goals').send({ name: 'Emergency fund', targetAmount: 1000 })
    const res = await other.post(`/api/v1/goals/${create.body.data.id}/contributions`).send({ amount: 100 })
    expect(res.status).toBe(404)
  })
})

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let app
let pool

beforeAll(async () => {
  app = await startTestEnv()
  ;({ pool } = await import('../src/config/postgres.js'))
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

const spend = (agent, vendor, amount = 10) =>
  agent.post('/api/v1/spending-open').send({ vendor, category: 'food', amount, type: 'expense', date: new Date().toISOString() })

// Moves rows' change stamps into the past, as if they changed long before the phone's last sync. The stamp is kept by a
// trigger, which is set aside for the moment it takes.
async function ageChanges() {
  await pool.query('alter table public.transactions disable trigger transactions_stamp_sync_changed_at')
  await pool.query("update public.transactions set sync_changed_at = now() - interval '1 hour'")
  await pool.query('alter table public.transactions enable trigger transactions_stamp_sync_changed_at')
}

async function sync(agent, since) {
  const res = await agent.get('/api/v1/sync').query(since ? { since } : {})
  expect(res.status).toBe(200)
  return res.body.data
}

describe('GET /api/v1/sync', () => {
  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/v1/sync')).status).toBe(401)
  })

  it('gives every list exactly as its own endpoint does, in one reply', async () => {
    const { agent } = await registerAndLogin('sync-all@example.com')
    await agent.post('/api/v1/accounts').send({ name: 'Wallet', type: 'cash', startingBalance: 500 })
    await spend(agent, 'Lunch', 12)
    await spend(agent, 'Dinner', 30)
    const group = (await agent.post('/api/v1/groups').send({ name: 'Trip', groupType: 'trip' })).body.data
    const members = (await agent.get(`/api/v1/groups/${group.id}`)).body.data.members
    const other = (await agent.post(`/api/v1/groups/${group.id}/members`).send({ displayName: 'Friend' })).body.data
    await agent.post(`/api/v1/groups/${group.id}/expenses`).send({
      description: 'Taxi', amount: 20, paidBy: members[0].id, splitType: 'equal',
      shares: [{ groupMemberId: members[0].id }, { groupMemberId: other.id }],
    })
    const household = (await agent.post('/api/v1/households').send({ name: 'Home' })).body.data

    const data = await sync(agent)

    expect(data.transactions).toEqual({ full: true })
    const expected = [
      '/accounts', '/spending-open', '/budgets', '/budgets/status', '/bills', '/goals', '/subscriptions', '/debts',
      '/notifications', '/dashboard/summary', '/subscriptions/detected', '/groups/summary', '/households/invitations/mine',
      '/groups', `/groups/${group.id}/expenses`, `/groups/${group.id}/settlements`, `/groups/${group.id}/balances`,
      '/households', `/households/${household.id}`, `/households/${household.id}/bills`, `/households/${household.id}/goals`,
      `/households/${household.id}/subscriptions`, `/households/${household.id}/contributions`,
      `/households/${household.id}/reports`, `/households/${household.id}/activity`, `/households/${household.id}/invitations`,
    ]
    expect(Object.keys(data.lists).sort()).toEqual([...expected].sort())
    for (const path of expected) {
      const own = await agent.get(`/api/v1${path}`)
      expect(own.status, path).toBe(200)
      expect(data.lists[path], path).toEqual(own.body.data)
    }
    expect(data.lists['/spending-open']).toHaveLength(3)
  })

  it('after the first sync, sends only the transactions that changed, and which ones went', async () => {
    const { agent } = await registerAndLogin('sync-delta@example.com')
    const kept = (await spend(agent, 'Kept')).body.data
    const edited = (await spend(agent, 'Edited')).body.data
    const removed = (await spend(agent, 'Removed')).body.data
    const wiped = (await spend(agent, 'Wiped')).body.data
    await ageChanges()
    const { cursor } = await sync(agent)

    await agent.put(`/api/v1/spending-open/${edited.id}`).send({ vendor: 'Edited again' })
    await agent.delete(`/api/v1/spending-open/${removed.id}`)
    const added = (await spend(agent, 'Added')).body.data
    // Deleted outright, the way removing a group expense deletes members' copies of it.
    await pool.query('delete from public.transactions where id = $1', [wiped.id])

    const data = await sync(agent, cursor)

    expect(data.transactions.full).toBe(false)
    expect(data.lists['/spending-open']).toBeUndefined()
    expect(data.transactions.changed.map((t) => t.vendor).sort()).toEqual(['Added', 'Edited again'])
    expect(data.transactions.removed.sort()).toEqual([removed.id, wiped.id].sort())
    expect(data.transactions.changed.map((t) => t.id)).not.toContain(kept.id)
    const ownList = (await agent.get('/api/v1/spending-open')).body.data
    expect(data.transactions.changed.find((t) => t.id === added.id)).toEqual(ownList.find((t) => t.id === added.id))
    expect(Date.parse(data.cursor)).toBeGreaterThanOrEqual(Date.parse(cursor))
  })

  it('sends everything again for a phone away too long, and for a cursor it cannot read', async () => {
    const { agent } = await registerAndLogin('sync-old@example.com')
    await spend(agent, 'Old')
    const longAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()

    const data = await sync(agent, longAgo)
    expect(data.transactions).toEqual({ full: true })
    expect(data.lists['/spending-open']).toHaveLength(1)

    expect((await agent.get('/api/v1/sync').query({ since: 'yesterday' })).status).toBe(400)
  })

  it('never includes another user\'s changes or removals', async () => {
    const { agent: mine } = await registerAndLogin('sync-mine@example.com')
    const { agent: theirs } = await registerAndLogin('sync-theirs@example.com')
    await ageChanges()
    const { cursor } = await sync(mine)

    const secret = (await spend(theirs, 'Secret')).body.data
    await pool.query('delete from public.transactions where id = $1', [secret.id])
    await spend(theirs, 'Also secret')

    const data = await sync(mine, cursor)
    expect(data.transactions).toEqual({ full: false, changed: [], removed: [] })
  })
})

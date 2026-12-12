import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import ExcelJS from 'exceljs'
import Papa from 'papaparse'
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
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

describe('GET /api/v1/export/transactions', () => {
  it('rejects a missing/invalid format', async () => {
    const { agent } = await registerAndLogin('export1@example.com')
    const res = await agent.get('/api/v1/export/transactions')
    expect(res.status).toBe(400)
  })

  it('exports a real CSV with the correct headers and content', async () => {
    const { agent } = await registerAndLogin('export2@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 25 })

    const res = await agent.get('/api/v1/export/transactions?format=csv')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/text\/csv/)
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="transactions-simple-.*\.csv"/)

    const parsed = Papa.parse(res.text, { header: true })
    expect(parsed.data).toHaveLength(1)
    expect(parsed.data[0].vendor).toBe('Cafe')
    expect(parsed.data[0].amount).toBe('25')
  })

  it('records the export in the caller\'s own audit log', async () => {
    const { agent, userId } = await registerAndLogin('export-audit@example.com')
    await agent.get('/api/v1/export/transactions?format=csv')

    const auditRes = await agent.get(`/api/v1/users/${userId}/audit-log`)
    const event = auditRes.body.data.events.find((e) => e.action === 'export.transactions')
    expect(event).toBeDefined()
    expect(event.metadata).toMatchObject({ format: 'csv' })
  })

  it('exports a real, readable XLSX file', async () => {
    const { agent } = await registerAndLogin('export3@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Grocery Run', category: 'groceries', amount: 60 })

    const res = await agent.get('/api/v1/export/transactions?format=xlsx').buffer(true).parse((response, cb) => {
      const chunks = []
      response.on('data', (chunk) => chunks.push(chunk))
      response.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/spreadsheetml/)

    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(res.body)
    const sheet = workbook.worksheets[0]
    expect(sheet.getRow(2).values.slice(1)).toContain('Grocery Run')
  })

  it('exports a real, non-empty PDF file', async () => {
    const { agent } = await registerAndLogin('export4@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 25 })

    const res = await agent.get('/api/v1/export/transactions?format=pdf').buffer(true).parse((response, cb) => {
      const chunks = []
      response.on('data', (chunk) => chunks.push(chunk))
      response.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/application\/pdf/)
    expect(res.body.length).toBeGreaterThan(100)
    expect(res.body.slice(0, 5).toString('ascii')).toBe('%PDF-')
  })

  it('produces debit/credit columns for the accountant style', async () => {
    const { agent } = await registerAndLogin('export5@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 25 })

    const res = await agent.get('/api/v1/export/transactions?format=csv&style=accountant')
    const parsed = Papa.parse(res.text, { header: true })
    expect(parsed.meta.fields).toContain('debit')
    expect(parsed.data[0].debit).toBe('25')
    expect(parsed.data[0].credit).toBe('0')
  })

  it('never includes another user\'s transactions', async () => {
    const { agent: userA } = await registerAndLogin('export6a@example.com')
    await userA.post('/api/v1/spending-open').send({ vendor: 'Private', category: 'food', amount: 999 })
    const { agent: userB } = await registerAndLogin('export6b@example.com')

    const res = await userB.get('/api/v1/export/transactions?format=csv')
    const parsed = Papa.parse(res.text, { header: true })
    expect(parsed.data.filter((r) => r.vendor)).toHaveLength(0)
  })

  it('respects a date range filter', async () => {
    const { agent } = await registerAndLogin('export7@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Old', category: 'food', amount: 10, date: '2020-01-01' })
    await agent.post('/api/v1/spending-open').send({ vendor: 'Recent', category: 'food', amount: 20 })

    const res = await agent.get('/api/v1/export/transactions?format=csv&dateFrom=2026-01-01')
    const parsed = Papa.parse(res.text, { header: true })
    const vendors = parsed.data.filter((r) => r.vendor).map((r) => r.vendor)
    expect(vendors).toContain('Recent')
    expect(vendors).not.toContain('Old')
  })
})

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import ExcelJS from 'exceljs'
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

function csvBuffer(text) {
  return Buffer.from(text, 'utf8')
}

async function xlsxBuffer(rows) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Sheet1')
  for (const row of rows) sheet.addRow(row)
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

describe('POST /api/v1/import/transactions/preview', () => {
  it('rejects a file that is not .csv or .xlsx', async () => {
    const { agent } = await registerAndLogin('import1@example.com')
    const res = await agent.post('/api/v1/import/transactions/preview').attach('file', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' })
    expect(res.status).toBe(400)
  })

  it('previews a valid CSV with zero invalid rows', async () => {
    const { agent } = await registerAndLogin('import2@example.com')
    const csv = 'vendor,category,amount,date\nCafe,food,25,2026-09-01\nGrocery Run,groceries,60,2026-09-02\n'
    const res = await agent.post('/api/v1/import/transactions/preview').attach('file', csvBuffer(csv), { filename: 'transactions.csv', contentType: 'text/csv' })
    expect(res.status).toBe(200)
    expect(res.body.data.totalRows).toBe(2)
    expect(res.body.data.validCount).toBe(2)
    expect(res.body.data.invalidCount).toBe(0)
    expect(res.body.data.validRows[0].data.vendor).toBe('Cafe')
  })

  it('reports a row-level error for an unknown category, with the correct row number', async () => {
    const { agent } = await registerAndLogin('import3@example.com')
    const csv = 'vendor,category,amount\nCafe,food,25\nMystery,not-a-real-category,10\n'
    const res = await agent.post('/api/v1/import/transactions/preview').attach('file', csvBuffer(csv), { filename: 'transactions.csv', contentType: 'text/csv' })
    expect(res.body.data.validCount).toBe(1)
    expect(res.body.data.invalidCount).toBe(1)
    expect(res.body.data.invalidRows[0].rowNumber).toBe(3)
    expect(res.body.data.invalidRows[0].errors.length).toBeGreaterThan(0)
  })

  it('flags a row that matches an existing transaction as a possible duplicate', async () => {
    const { agent } = await registerAndLogin('import4@example.com')
    await agent.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 25, date: '2026-09-01' })

    const csv = 'vendor,category,amount,date\nCafe,food,25,2026-09-01\n'
    const res = await agent.post('/api/v1/import/transactions/preview').attach('file', csvBuffer(csv), { filename: 'transactions.csv', contentType: 'text/csv' })
    expect(res.body.data.duplicateCount).toBe(1)
    expect(res.body.data.validRows[0].isDuplicate).toBe(true)
    expect(res.body.data.validRows[0].existingTransactionId).toBeTruthy()
  })

  it('resolves an account by name and rejects an unknown one', async () => {
    const { agent } = await registerAndLogin('import5@example.com')
    await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 0 })

    const csv = 'vendor,category,amount,account\nCafe,food,25,Checking\nStore,shopping,10,Nonexistent Bank\n'
    const res = await agent.post('/api/v1/import/transactions/preview').attach('file', csvBuffer(csv), { filename: 'transactions.csv', contentType: 'text/csv' })
    expect(res.body.data.validCount).toBe(1)
    expect(res.body.data.invalidCount).toBe(1)
    expect(res.body.data.invalidRows[0].errors[0]).toMatch(/Unknown account/)
  })

  it('derives expense/income correctly from debit/credit columns (accountant-style re-import)', async () => {
    const { agent } = await registerAndLogin('import6@example.com')
    const csv = 'vendor,category,debit,credit\nCafe,food,25,0\nEmployer,other,0,3000\n'
    const res = await agent.post('/api/v1/import/transactions/preview').attach('file', csvBuffer(csv), { filename: 'transactions.csv', contentType: 'text/csv' })
    expect(res.body.data.validCount).toBe(2)
    const types = res.body.data.validRows.map((r) => r.data.type)
    expect(types).toContain('expense')
    expect(types).toContain('income')
  })

  it('previews a real XLSX file with a real Excel date cell', async () => {
    const { agent } = await registerAndLogin('import7@example.com')
    const buf = await xlsxBuffer([['vendor', 'category', 'amount', 'date'], ['Cafe', 'food', 25, new Date(Date.UTC(2026, 8, 1))]])
    const res = await agent.post('/api/v1/import/transactions/preview').attach('file', buf, { filename: 'transactions.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    expect(res.status).toBe(200)
    expect(res.body.data.validCount).toBe(1)
  })

  it('never checks duplicates against another user\'s transactions', async () => {
    const { agent: userA } = await registerAndLogin('import8a@example.com')
    await userA.post('/api/v1/spending-open').send({ vendor: 'Cafe', category: 'food', amount: 25, date: '2026-09-01' })
    const { agent: userB } = await registerAndLogin('import8b@example.com')

    const csv = 'vendor,category,amount,date\nCafe,food,25,2026-09-01\n'
    const res = await userB.post('/api/v1/import/transactions/preview').attach('file', csvBuffer(csv), { filename: 'transactions.csv', contentType: 'text/csv' })
    expect(res.body.data.validRows[0].isDuplicate).toBe(false)
  })
})

describe('POST /api/v1/import/transactions/commit', () => {
  it('inserts real transactions from previewed rows', async () => {
    const { agent } = await registerAndLogin('import9@example.com')
    const csv = 'vendor,category,amount,date\nCafe,food,25,2026-09-01\nGrocery Run,groceries,60,2026-09-02\n'
    const preview = await agent.post('/api/v1/import/transactions/preview').attach('file', csvBuffer(csv), { filename: 'transactions.csv', contentType: 'text/csv' })
    const rows = preview.body.data.validRows.map((r) => r.data)

    const commit = await agent.post('/api/v1/import/transactions/commit').send({ rows })
    expect(commit.status).toBe(201)
    expect(commit.body.data.imported).toBe(2)

    const list = await agent.get('/api/v1/spending-open')
    expect(list.body.data.map((t) => t.vendor).sort()).toEqual(['Cafe', 'Grocery Run'])
  })

  it('rejects a commit body with an invalid row via the same schema a direct create uses', async () => {
    const { agent } = await registerAndLogin('import10@example.com')
    const res = await agent.post('/api/v1/import/transactions/commit').send({ rows: [{ vendor: 'Cafe', category: 'not-a-category', amount: 25 }] })
    expect(res.status).toBe(400)
  })

  it('rolls back the entire batch if one row fails at the database level', async () => {
    const { agent } = await registerAndLogin('import11@example.com')
    const account = await agent.post('/api/v1/accounts').send({ name: 'Checking', type: 'bank', startingBalance: 0 })
    const realAccountId = account.body.data.id
    const fakeAccountId = '00000000-0000-0000-0000-000000000000'

    const rows = [
      { vendor: 'Real Row', category: 'food', amount: 10, accountId: realAccountId },
      { vendor: 'Broken Row', category: 'food', amount: 20, accountId: fakeAccountId },
    ]
    const res = await agent.post('/api/v1/import/transactions/commit').send({ rows })
    expect(res.status).toBe(400)

    const list = await agent.get('/api/v1/spending-open')
    expect(list.body.data.some((t) => t.vendor === 'Real Row')).toBe(false)
  })

  it('never lets a commit insert into another user\'s ledger', async () => {
    const { agent: userA } = await registerAndLogin('import12a@example.com')
    const { agent: userB } = await registerAndLogin('import12b@example.com')

    await userA.post('/api/v1/import/transactions/commit').send({ rows: [{ vendor: 'A Row', category: 'food', amount: 10 }] })
    const listB = await userB.get('/api/v1/spending-open')
    expect(listB.body.data).toEqual([])
  })

  it('refuses a commit that points at an account owned by someone else, and inserts nothing', async () => {
    const { agent: userA } = await registerAndLogin('import13a@example.com')
    const { agent: userB } = await registerAndLogin('import13b@example.com')
    const victimAccount = await userB.post('/api/v1/accounts').send({ name: 'Victim Bank', type: 'bank', startingBalance: 100 })
    const rows = [
      { vendor: 'Fine', category: 'food', amount: 5 },
      { vendor: 'Sneaky', category: 'food', amount: 5, accountId: victimAccount.body.data.id },
    ]
    const res = await userA.post('/api/v1/import/transactions/commit').send({ rows })
    expect(res.status).toBe(400)
    expect((await userA.get('/api/v1/spending-open')).body.data).toEqual([])
  })
})

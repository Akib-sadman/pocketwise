import { describe, it, expect } from 'vitest'
import Papa from 'papaparse'
import { buildExportRows, generateCsv, generateXlsx } from '../src/lib/exportFormatters.js'

const accountsById = new Map([['acc1', 'Checking']])

describe('buildExportRows', () => {
  it('treats an expense as a debit, never a credit', () => {
    const rows = buildExportRows([{ id: '1', date: '2026-09-01T00:00:00Z', vendor: 'Cafe', category: 'food', type: 'expense', amount: 50, accountId: 'acc1', tags: [] }], accountsById)
    expect(rows[0]).toMatchObject({ debit: 50, credit: 0, account: 'Checking', date: '2026-09-01' })
  })

  it('treats income as a credit, never a debit', () => {
    const rows = buildExportRows([{ id: '2', date: '2026-09-01T00:00:00Z', vendor: 'Employer', category: 'other', type: 'income', amount: 3000, tags: [] }], accountsById)
    expect(rows[0]).toMatchObject({ debit: 0, credit: 3000 })
  })

  it('still lists money put into savings as a debit, and money taken out as a credit, as the bank does', () => {
    const rows = buildExportRows([
      { id: '4', date: '2026-09-01T00:00:00Z', vendor: 'Savings at Bank', category: 'other', type: 'expense', amount: 500, tags: ['savings'] },
      { id: '5', date: '2026-09-02T00:00:00Z', vendor: 'From savings', category: 'other', type: 'income', amount: 200, tags: ['savings'] },
    ], accountsById)
    expect(rows[0]).toMatchObject({ debit: 500, credit: 0 })
    expect(rows[1]).toMatchObject({ debit: 0, credit: 200 })
  })

  it('treats a refund as a credit of the returned amount', () => {
    const rows = buildExportRows([{ id: '3', date: '2026-09-01T00:00:00Z', vendor: 'Store', category: 'shopping', type: 'refund', amount: 20, tags: [] }], accountsById)
    expect(rows[0]).toMatchObject({ debit: 0, credit: 20 })
  })

  it('shows a transfer as neither a debit nor a credit - it never changes net worth', () => {
    const rows = buildExportRows([{ id: '4', date: '2026-09-01T00:00:00Z', vendor: 'Internal', category: 'other', type: 'transfer', amount: 500, tags: [] }], accountsById)
    expect(rows[0]).toMatchObject({ debit: 0, credit: 0 })
  })

  it('joins tags with a semicolon and resolves an unknown account id to empty', () => {
    const rows = buildExportRows([{ id: '5', date: '2026-09-01T00:00:00Z', vendor: 'Cafe', category: 'food', type: 'expense', amount: 10, accountId: 'missing', tags: ['work', 'lunch'] }], accountsById)
    expect(rows[0].tags).toBe('work; lunch')
    expect(rows[0].account).toBe('')
  })
})

describe('generateCsv', () => {
  it('produces a header row matching the simple style column set', () => {
    const csv = generateCsv([{ date: '2026-09-01', vendor: 'Cafe', category: 'food', subcategory: '', type: 'expense', account: 'Checking', paymentMethod: '', amount: 10, debit: 10, credit: 0, notes: '', tags: '' }], 'simple')
    const parsed = Papa.parse(csv.toString('utf8'), { header: true })
    expect(parsed.data[0]).toMatchObject({ date: '2026-09-01', vendor: 'Cafe', amount: '10' })
    expect(parsed.meta.fields).not.toContain('debit')
  })

  it('produces debit/credit columns instead of amount for the accountant style', () => {
    const csv = generateCsv([{ date: '2026-09-01', vendor: 'Cafe', category: 'food', subcategory: '', type: 'expense', account: 'Checking', paymentMethod: '', amount: 10, debit: 10, credit: 0, notes: '', tags: '' }], 'accountant')
    const parsed = Papa.parse(csv.toString('utf8'), { header: true })
    expect(parsed.meta.fields).toContain('debit')
    expect(parsed.meta.fields).toContain('credit')
    expect(parsed.meta.fields).not.toContain('amount')
  })

  it('escapes a value containing a comma so the CSV round-trips correctly', () => {
    const csv = generateCsv([{ date: '2026-09-01', vendor: 'Coffee, Tea & Co', category: 'food', subcategory: '', type: 'expense', account: '', paymentMethod: '', amount: 5, debit: 5, credit: 0, notes: '', tags: '' }], 'simple')
    const parsed = Papa.parse(csv.toString('utf8'), { header: true })
    expect(parsed.data[0].vendor).toBe('Coffee, Tea & Co')
  })

  it.each(['=HYPERLINK("http://evil.example","x")', '+1+1', '-1+1', '@SUM(1,1)'])(
    'neutralizes a formula-injection-shaped vendor value (%s) by prefixing it, not passing it through raw',
    (payload) => {
      const csv = generateCsv([{ date: '2026-09-01', vendor: payload, category: 'food', subcategory: '', type: 'expense', account: '', paymentMethod: '', amount: 5, debit: 5, credit: 0, notes: '', tags: '' }], 'simple')
      const parsed = Papa.parse(csv.toString('utf8'), { header: true })
      expect(parsed.data[0].vendor).toBe(`'${payload}`)
    }
  )

  it('leaves an ordinary vendor value starting with a letter untouched', () => {
    const csv = generateCsv([{ date: '2026-09-01', vendor: 'Normal Vendor', category: 'food', subcategory: '', type: 'expense', account: '', paymentMethod: '', amount: 5, debit: 5, credit: 0, notes: '', tags: '' }], 'simple')
    const parsed = Papa.parse(csv.toString('utf8'), { header: true })
    expect(parsed.data[0].vendor).toBe('Normal Vendor')
  })
})

describe('generateXlsx', () => {
  it('produces a real, readable xlsx file with a header row', async () => {
    const buf = await generateXlsx([{ date: '2026-09-01', vendor: 'Cafe', category: 'food', subcategory: '', type: 'expense', account: 'Checking', paymentMethod: '', amount: 10, debit: 10, credit: 0, notes: '', tags: '' }], 'simple')
    expect(Buffer.isBuffer(buf)).toBe(true)
    expect(buf.length).toBeGreaterThan(0)

    const ExcelJS = (await import('exceljs')).default
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buf)
    const sheet = workbook.worksheets[0]
    expect(sheet.getRow(1).values.slice(1)).toContain('vendor')
    expect(sheet.getRow(2).values.slice(1)).toContain('Cafe')
  })

  it('neutralizes a formula-injection-shaped vendor value, not passing it through raw', async () => {
    const buf = await generateXlsx([{ date: '2026-09-01', vendor: '=HYPERLINK("http://evil.example","x")', category: 'food', subcategory: '', type: 'expense', account: '', paymentMethod: '', amount: 5, debit: 5, credit: 0, notes: '', tags: '' }], 'simple')
    const ExcelJS = (await import('exceljs')).default
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buf)
    const sheet = workbook.worksheets[0]
    const vendorCell = sheet.getRow(2).values[2]
    expect(vendorCell).toBe('\'=HYPERLINK("http://evil.example","x")')
  })
})

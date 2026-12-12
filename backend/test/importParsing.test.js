import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { parseCsvBuffer, parseXlsxBuffer } from '../src/lib/importParsing.js'

describe('parseCsvBuffer', () => {
  it('parses a simple CSV into lowercase-keyed row objects', () => {
    const csv = 'Vendor,Category,Amount\nCafe,food,25\nGrocery,groceries,60\n'
    const rows = parseCsvBuffer(Buffer.from(csv, 'utf8'))
    expect(rows).toEqual([
      { vendor: 'Cafe', category: 'food', amount: '25' },
      { vendor: 'Grocery', category: 'groceries', amount: '60' },
    ])
  })

  it('handles a quoted field containing a comma', () => {
    const csv = 'vendor,category,amount\n"Coffee, Tea & Co",food,10\n'
    const rows = parseCsvBuffer(Buffer.from(csv, 'utf8'))
    expect(rows[0].vendor).toBe('Coffee, Tea & Co')
  })

  it('throws a clear error on a malformed CSV', () => {
    const csv = 'vendor,category,amount\n"Unterminated,food,10\n'
    expect(() => parseCsvBuffer(Buffer.from(csv, 'utf8'))).toThrow(/CSV parse error/)
  })
})

describe('parseXlsxBuffer', () => {
  async function buildWorkbookBuffer(rows) {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Sheet1')
    for (const row of rows) sheet.addRow(row)
    return workbook.xlsx.writeBuffer()
  }

  it('parses a workbook into lowercase-keyed row objects', async () => {
    const buf = await buildWorkbookBuffer([['Vendor', 'Category', 'Amount'], ['Cafe', 'food', 25]])
    const rows = await parseXlsxBuffer(Buffer.from(buf))
    expect(rows).toEqual([{ vendor: 'Cafe', category: 'food', amount: 25 }])
  })

  it('converts a real Excel date cell to a plain YYYY-MM-DD string', async () => {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Sheet1')
    sheet.addRow(['vendor', 'date'])
    const row = sheet.addRow(['Cafe', new Date(Date.UTC(2026, 8, 9))])
    row.getCell(2).numFmt = 'yyyy-mm-dd'
    const buf = await workbook.xlsx.writeBuffer()

    const rows = await parseXlsxBuffer(Buffer.from(buf))
    expect(rows[0].date).toBe('2026-09-09')
  })

  it('skips a fully empty row', async () => {
    const buf = await buildWorkbookBuffer([['vendor', 'category', 'amount'], ['Cafe', 'food', 25], ['', '', ''], ['Grocery', 'groceries', 60]])
    const rows = await parseXlsxBuffer(Buffer.from(buf))
    expect(rows).toHaveLength(2)
  })
})

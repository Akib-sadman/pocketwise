import Papa from 'papaparse'
import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'
import { effectiveSpendAmount, isSavings } from '../repositories/transactions.js'

const COLUMNS_SIMPLE = ['date', 'vendor', 'category', 'subcategory', 'type', 'account', 'paymentMethod', 'amount', 'notes', 'tags']
const COLUMNS_ACCOUNTANT = ['date', 'vendor', 'category', 'subcategory', 'type', 'account', 'paymentMethod', 'debit', 'credit', 'notes', 'tags']

export function buildExportRows(transactions, accountsById) {
  return transactions.map((t) => {
    // Money moved into savings still left the account, so the export lists it as a debit like the bank does.
    const spend = isSavings(t) && t.type === 'expense' ? t.amount : effectiveSpendAmount(t)
    const debit = spend > 0 ? spend : 0
    const credit = spend < 0 ? -spend : t.type === 'income' ? t.amount : 0
    return {
      date: new Date(t.date).toISOString().slice(0, 10),
      vendor: t.vendor,
      category: t.category,
      subcategory: t.subcategory || '',
      type: t.type,
      account: t.accountId ? accountsById.get(t.accountId) || '' : '',
      paymentMethod: t.paymentMethod || '',
      amount: t.amount,
      debit,
      credit,
      notes: t.notes || '',
      tags: (t.tags || []).join('; '),
    }
  })
}

function columnsFor(style) {
  return style === 'accountant' ? COLUMNS_ACCOUNTANT : COLUMNS_SIMPLE
}

const FORMULA_INJECTION_PREFIXES = ['=', '+', '-', '@', '\t', '\r']
function sanitizeForSpreadsheet(value) {
  if (typeof value !== 'string' || value.length === 0) return value
  return FORMULA_INJECTION_PREFIXES.includes(value[0]) ? `'${value}` : value
}

export function generateCsv(rows, style) {
  const columns = columnsFor(style)
  const csv = Papa.unparse({ fields: columns, data: rows.map((r) => columns.map((c) => sanitizeForSpreadsheet(r[c]))) })
  return Buffer.from(csv, 'utf8')
}

export async function generateXlsx(rows, style) {
  const columns = columnsFor(style)
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Transactions')
  sheet.addRow(columns)
  for (const row of rows) sheet.addRow(columns.map((c) => sanitizeForSpreadsheet(row[c])))
  sheet.getRow(1).font = { bold: true }
  return workbook.xlsx.writeBuffer()
}

const PDF_COLUMN_WIDTHS_SIMPLE = { date: 60, vendor: 110, category: 70, amount: 60 }
const PDF_COLUMN_WIDTHS_ACCOUNTANT = { date: 60, vendor: 100, category: 60, debit: 55, credit: 55 }

export function generatePdf(rows, style, { dateFrom, dateTo } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 })
    const chunks = []
    doc.on('data', (chunk) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const columnWidths = style === 'accountant' ? PDF_COLUMN_WIDTHS_ACCOUNTANT : PDF_COLUMN_WIDTHS_SIMPLE
    const columns = Object.keys(columnWidths)

    doc.fontSize(16).text('Transaction Report', { align: 'left' })
    const rangeLabel = dateFrom || dateTo ? `${dateFrom ? dateFrom.toISOString().slice(0, 10) : 'start'} to ${dateTo ? dateTo.toISOString().slice(0, 10) : 'now'}` : 'All time'
    doc.fontSize(10).fillColor('#555555').text(rangeLabel)
    doc.moveDown()

    doc.fontSize(9).fillColor('#000000')
    const startX = doc.x
    let y = doc.y
    columns.forEach((col, i) => {
      const x = startX + columns.slice(0, i).reduce((sum, c) => sum + columnWidths[c], 0)
      doc.text(col, x, y, { width: columnWidths[col] })
    })
    y += 16
    doc.moveTo(startX, y).lineTo(startX + columns.reduce((s, c) => s + columnWidths[c], 0), y).stroke()
    y += 4

    let totalDebitCents = 0
    let totalCreditCents = 0
    for (const row of rows) {
      if (y > 760) {
        doc.addPage()
        y = doc.y
      }
      columns.forEach((col, i) => {
        const x = startX + columns.slice(0, i).reduce((sum, c) => sum + columnWidths[c], 0)
        doc.text(String(row[col] ?? ''), x, y, { width: columnWidths[col] })
      })
      totalDebitCents += Math.round((row.debit || 0) * 100)
      totalCreditCents += Math.round((row.credit || 0) * 100)
      y += 14
    }
    const totalDebit = totalDebitCents / 100
    const totalCredit = totalCreditCents / 100

    doc.moveDown()
    if (style === 'accountant') {
      doc.fontSize(10).text(`Total debits: ${totalDebit.toFixed(2)}    Total credits: ${totalCredit.toFixed(2)}    Net: ${(totalCredit - totalDebit).toFixed(2)}`)
    } else {
      const total = rows.reduce((sum, r) => sum + Math.round((r.amount || 0) * 100), 0) / 100
      doc.fontSize(10).text(`${rows.length} transactions, total ${total.toFixed(2)}`)
    }

    doc.end()
  })
}

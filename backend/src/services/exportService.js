import { listTransactions } from '../repositories/transactions.js'
import { listAccounts } from '../repositories/accounts.js'
import { buildExportRows, generateCsv, generateXlsx, generatePdf } from '../lib/exportFormatters.js'

const MAX_EXPORT_ROWS = 20_000

class ExportTooLargeError extends Error {
  constructor(count) {
    super(`This export would include ${count} transactions, above the ${MAX_EXPORT_ROWS.toLocaleString()} limit - narrow the date range and try again.`)
    this.name = 'ExportTooLargeError'
    this.status = 400
  }
}

const CONTENT_TYPES = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
}

export async function exportTransactions(userId, { format, style, dateFrom, dateTo }) {
  const [transactions, accounts] = await Promise.all([
    listTransactions(userId, { dateFrom, dateTo, limit: MAX_EXPORT_ROWS + 1, skip: 0 }),
    listAccounts(userId),
  ])
  if (transactions.length > MAX_EXPORT_ROWS) throw new ExportTooLargeError(transactions.length)

  const chronological = [...transactions].reverse()
  const accountsById = new Map(accounts.map((a) => [a.id, a.name]))
  const rows = buildExportRows(chronological, accountsById)

  let buffer
  if (format === 'csv') buffer = generateCsv(rows, style)
  else if (format === 'xlsx') buffer = await generateXlsx(rows, style)
  else buffer = await generatePdf(rows, style, { dateFrom, dateTo })

  const datePart = new Date().toISOString().slice(0, 10)
  return {
    buffer,
    filename: `transactions-${style}-${datePart}.${format}`,
    contentType: CONTENT_TYPES[format],
  }
}

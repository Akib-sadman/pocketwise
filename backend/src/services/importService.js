import { listAccounts, accountBelongsToUser } from '../repositories/accounts.js'
import { listTransactions, createTransactionsBulk } from '../repositories/transactions.js'
import { createExpenseSchema } from '../schemas/expense.js'
import { parseCsvBuffer, parseXlsxBuffer } from '../lib/importParsing.js'
import { mapRowToExpenseInput, isPossibleDuplicate } from '../lib/importValidation.js'

export const MAX_IMPORT_ROWS = 5000

export class ImportTooLargeError extends Error {
  constructor(count) {
    super(`This file has ${count} rows, above the ${MAX_IMPORT_ROWS.toLocaleString()} limit - split it into smaller files and try again.`)
    this.name = 'ImportTooLargeError'
    this.status = 400
  }
}

export class ImportFileError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ImportFileError'
    this.status = 400
  }
}

function detectFileType(filename) {
  const lower = (filename || '').toLowerCase()
  if (lower.endsWith('.csv')) return 'csv'
  if (lower.endsWith('.xlsx')) return 'xlsx'
  return null
}

export async function previewImport(userId, buffer, filename) {
  const fileType = detectFileType(filename)
  if (!fileType) throw new ImportFileError('File must be a .csv or .xlsx file')

  let rawRows
  try {
    rawRows = fileType === 'csv' ? parseCsvBuffer(buffer) : await parseXlsxBuffer(buffer)
  } catch (err) {
    throw new ImportFileError(err.message)
  }

  if (rawRows.length === 0) throw new ImportFileError('The file has no data rows')
  if (rawRows.length > MAX_IMPORT_ROWS) throw new ImportTooLargeError(rawRows.length)

  const accounts = await listAccounts(userId)
  const accountsByName = new Map(accounts.map((a) => [a.name.toLowerCase(), a.id]))

  const validRows = []
  const invalidRows = []
  for (let i = 0; i < rawRows.length; i++) {
    const rowNumber = i + 2 
    const { input, errors: mappingErrors } = mapRowToExpenseInput(rawRows[i], accountsByName)
    const parsed = createExpenseSchema.safeParse(input)
    const errors = [...mappingErrors, ...(parsed.success ? [] : parsed.error.issues.map((issue) => issue.message))]
    if (errors.length > 0) {
      invalidRows.push({ rowNumber, raw: rawRows[i], errors })
    } else {
      validRows.push({ rowNumber, data: { ...parsed.data, date: parsed.data.date || new Date() } })
    }
  }

  let existingInRange = []
  if (validRows.length > 0) {
    const dates = validRows.map((r) => r.data.date.getTime())
    existingInRange = await listTransactions(userId, {
      dateFrom: new Date(Math.min(...dates)),
      dateTo: new Date(Math.max(...dates)),
      limit: MAX_IMPORT_ROWS + 10_000,
      skip: 0,
    })
  }

  const validRowsWithDuplicates = validRows.map((r) => {
    const match = isPossibleDuplicate(r.data, existingInRange)
    return { rowNumber: r.rowNumber, data: r.data, isDuplicate: !!match, existingTransactionId: match?.id }
  })

  return {
    totalRows: rawRows.length,
    validCount: validRowsWithDuplicates.length,
    invalidCount: invalidRows.length,
    duplicateCount: validRowsWithDuplicates.filter((r) => r.isDuplicate).length,
    validRows: validRowsWithDuplicates,
    invalidRows,
  }
}

export async function commitImport(userId, rows) {
  // Rows come back from the browser, so an account id in them is as untrusted as in a direct create.
  const accountIds = new Set(rows.flatMap((r) => [r.accountId, r.transferAccountId]).filter(Boolean))
  for (const accountId of accountIds) {
    if (!(await accountBelongsToUser(accountId, userId))) {
      const err = new Error('Account not found')
      err.status = 400
      throw err
    }
  }
  const inserted = await createTransactionsBulk(userId, rows)
  return { imported: inserted.length, transactions: inserted }
}

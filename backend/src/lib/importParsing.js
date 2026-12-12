import Papa from 'papaparse'
import ExcelJS from 'exceljs'

function normalizeHeaderRow(row) {
  const normalized = {}
  for (const [key, value] of Object.entries(row)) {
    normalized[key.trim().toLowerCase()] = value
  }
  return normalized
}

export function parseCsvBuffer(buffer) {
  const text = buffer.toString('utf8')
  const result = Papa.parse(text, { header: true, skipEmptyLines: true })
  if (result.errors.length > 0) {
    throw new Error(`CSV parse error: ${result.errors[0].message} (row ${result.errors[0].row})`)
  }
  return result.data.map(normalizeHeaderRow)
}

function cellToPlainValue(cell) {
  const value = cell?.value
  if (value instanceof Date) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`
  }
  if (value && typeof value === 'object' && 'text' in value) return value.text 
  return value ?? ''
}

export async function parseXlsxBuffer(buffer) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  const sheet = workbook.worksheets[0]
  if (!sheet) throw new Error('The workbook has no worksheets')

  const headerRow = sheet.getRow(1)
  const headers = []
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = String(cell.value ?? '').trim().toLowerCase()
  })

  const rows = []
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber)
    if (row.cellCount === 0) continue
    const obj = {}
    let hasAnyValue = false
    headers.forEach((header, colNumber) => {
      if (!header) return
      const value = cellToPlainValue(row.getCell(colNumber))
      if (value !== '' && value != null) hasAnyValue = true
      obj[header] = value
    })
    if (hasAnyValue) rows.push(obj)
  }
  return rows
}

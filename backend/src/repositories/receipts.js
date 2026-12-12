import { pool } from '../config/postgres.js'

const RECEIPT_COLUMNS = `id, user_id, storage_path, merchant,
  to_char(receipt_date, 'YYYY-MM-DD') as receipt_date, currency, subtotal_cents,
  tax_cents, total_cents, payment_method, suggested_category, line_items, field_confidence,
  ocr_confidence, raw_ocr_text, image_sha256, status, mime_type, file_size_bytes, created_at`

function toJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    storagePath: row.storage_path,
    merchant: row.merchant,
    receiptDate: row.receipt_date,
    currency: row.currency,
    subtotalCents: row.subtotal_cents === null ? null : Number(row.subtotal_cents),
    taxCents: row.tax_cents === null ? null : Number(row.tax_cents),
    totalCents: row.total_cents === null ? null : Number(row.total_cents),
    paymentMethod: row.payment_method,
    suggestedCategory: row.suggested_category,
    lineItems: row.line_items,
    fieldConfidence: row.field_confidence,
    ocrConfidence: row.ocr_confidence === null ? null : Number(row.ocr_confidence),
    rawOcrText: row.raw_ocr_text,
    imageSha256: row.image_sha256,
    status: row.status,
    mimeType: row.mime_type,
    fileSizeBytes: row.file_size_bytes,
    createdAt: row.created_at,
  }
}

export async function insertReceipt(userId, receipt) {
  const { rows } = await pool.query(
    `insert into public.receipts
       (id, user_id, storage_path, merchant, receipt_date, currency, subtotal_cents, tax_cents, total_cents,
        payment_method, suggested_category, line_items, field_confidence, raw_ocr_text, raw_ocr_response, image_sha256,
        status, mime_type, file_size_bytes)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'pending', $17, $18)
     returning ${RECEIPT_COLUMNS}`,
    [
      receipt.id,
      userId,
      receipt.storagePath,
      receipt.merchant,
      receipt.receiptDate,
      receipt.currency,
      receipt.subtotalCents,
      receipt.taxCents,
      receipt.totalCents,
      receipt.paymentMethod,
      receipt.suggestedCategory,
      JSON.stringify(receipt.lineItems ?? []),
      JSON.stringify(receipt.fieldConfidence ?? {}),
      receipt.rawOcrText,
      JSON.stringify(receipt.rawOcrResponse ?? {}),
      receipt.imageSha256,
      receipt.mimeType,
      receipt.fileSizeBytes,
    ]
  )
  return toJSON(rows[0])
}

export async function findByHash(userId, imageSha256) {
  const { rows } = await pool.query(
    `select ${RECEIPT_COLUMNS} from public.receipts where user_id = $1 and image_sha256 = $2 order by created_at desc limit 1`,
    [userId, imageSha256]
  )
  return rows[0] ? toJSON(rows[0]) : null
}

export async function getReceiptById(id, userId) {
  const { rows } = await pool.query(`select ${RECEIPT_COLUMNS} from public.receipts where id = $1 and user_id = $2`, [id, userId])
  return rows[0] ? toJSON(rows[0]) : null
}

export async function receiptBelongsToUser(receiptId, userId) {
  const { rows } = await pool.query('select 1 from public.receipts where id = $1 and user_id = $2', [receiptId, userId])
  return rows.length > 0
}

export async function listReceipts(userId, { status, search, dateFrom, dateTo, page = 1, limit = 100 } = {}) {
  const conditions = ['user_id = $1']
  const values = [userId]

  if (status) {
    values.push(status)
    conditions.push(`status = $${values.length}`)
  }
  if (search) {
    const escapedSearch = search.replace(/[\\%_]/g, '\\$&')
    values.push(`%${escapedSearch}%`)
    conditions.push(`merchant ilike $${values.length} escape '\\'`)
  }
  if (dateFrom) {
    values.push(dateFrom)
    conditions.push(`receipt_date >= $${values.length}`)
  }
  if (dateTo) {
    values.push(dateTo)
    conditions.push(`receipt_date <= $${values.length}`)
  }

  values.push(limit, (page - 1) * limit)
  const limitPlaceholder = `$${values.length - 1}`
  const skipPlaceholder = `$${values.length}`

  const { rows } = await pool.query(
    `select ${RECEIPT_COLUMNS} from public.receipts
     where ${conditions.join(' and ')}
     order by created_at desc
     limit ${limitPlaceholder} offset ${skipPlaceholder}`,
    values
  )
  return rows.map(toJSON)
}

export async function findPossibleDuplicates(userId, { merchant, receiptDate, totalCents, excludeId }) {
  if (!merchant || !receiptDate || totalCents === null || totalCents === undefined) return []
  const escapedMerchant = merchant.replace(/[\\%_]/g, '\\$&')
  const { rows } = await pool.query(
    `select ${RECEIPT_COLUMNS} from public.receipts
     where user_id = $1
       and id != $2
       and total_cents = $3
       and receipt_date between $4::date - interval '1 day' and $4::date + interval '1 day'
       and merchant ilike $5 escape '\\'
     order by created_at desc
     limit 5`,
    [userId, excludeId, totalCents, receiptDate, `%${escapedMerchant}%`]
  )
  return rows.map(toJSON)
}

export async function markConverted(id, userId) {
  const { rows } = await pool.query(
    `update public.receipts set status = 'converted' where id = $1 and user_id = $2 and status = 'pending' returning ${RECEIPT_COLUMNS}`,
    [id, userId]
  )
  return rows[0] ? toJSON(rows[0]) : null
}

export async function revertToPending(id, userId) {
  await pool.query(`update public.receipts set status = 'pending' where id = $1 and user_id = $2 and status = 'converted'`, [id, userId])
}

export async function deleteReceipt(id, userId) {
  const { rowCount } = await pool.query('delete from public.receipts where id = $1 and user_id = $2', [id, userId])
  return rowCount > 0
}

export async function listStoragePaths(userId) {
  const { rows } = await pool.query('select storage_path from public.receipts where user_id = $1', [userId])
  return rows.map((r) => r.storage_path)
}

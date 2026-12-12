import crypto from 'crypto'
import { extractText, OcrProviderError } from '../lib/ocrClient.js'
import { parseOcrText } from '../lib/receiptParser.js'
import { uploadReceiptImage, deleteReceiptImage, storagePathFor, ReceiptStorageError } from '../lib/receiptStorage.js'
import { insertReceipt, findByHash, findPossibleDuplicates, getReceiptById, deleteReceipt, markConverted, revertToPending } from '../repositories/receipts.js'
import { createExpense } from './expenseService.js'
import { logger } from '../lib/logger.js'

export class DuplicateReceiptError extends Error {
  constructor(existingReceipt) {
    super('An identical receipt image was already uploaded')
    this.name = 'DuplicateReceiptError'
    this.status = 409
    this.existingReceipt = existingReceipt
  }
}

export class ReceiptNotFoundError extends Error {
  constructor() {
    super('Receipt not found')
    this.name = 'ReceiptNotFoundError'
    this.status = 404
  }
}

export class ReceiptAlreadyProcessedError extends Error {
  constructor() {
    super('This receipt has already been reviewed')
    this.name = 'ReceiptAlreadyProcessedError'
    this.status = 409
  }
}

export class ReceiptInUseError extends Error {
  constructor() {
    super('This receipt is linked to a transaction and cannot be deleted, even after that transaction is deleted')
    this.name = 'ReceiptInUseError'
    this.status = 409
  }
}

const EXTENSION_BY_MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export async function uploadAndProcess(userId, buffer, mimeType, { force = false } = {}) {
  const imageSha256 = crypto.createHash('sha256').update(buffer).digest('hex')

  if (!force) {
    const existing = await findByHash(userId, imageSha256)
    if (existing) throw new DuplicateReceiptError(existing)
  }

  const { rawText, raw } = await extractText(buffer, mimeType)
  const parsed = parseOcrText(rawText)

  const id = crypto.randomUUID()
  const extension = EXTENSION_BY_MIME[mimeType] ?? 'jpg'
  const storagePath = storagePathFor(userId, id, extension)

  await uploadReceiptImage(storagePath, buffer, mimeType)

  let receipt
  try {
    receipt = await insertReceipt(userId, {
      id,
      storagePath,
      merchant: parsed.merchant,
      receiptDate: parsed.receiptDate,
      currency: parsed.currency,
      subtotalCents: parsed.subtotalCents,
      taxCents: parsed.taxCents,
      totalCents: parsed.totalCents,
      paymentMethod: parsed.paymentMethod,
      suggestedCategory: parsed.suggestedCategory,
      lineItems: parsed.lineItems,
      fieldConfidence: parsed.fieldConfidence,
      rawOcrText: parsed.rawText,
      rawOcrResponse: raw,
      imageSha256,
      mimeType,
      fileSizeBytes: buffer.length,
    })
  } catch (err) {
    await deleteReceiptImage(storagePath).catch(() => {})
    throw err
  }

  const possibleDuplicates = await findPossibleDuplicates(userId, {
    merchant: parsed.merchant,
    receiptDate: parsed.receiptDate,
    totalCents: parsed.totalCents,
    excludeId: id,
  })

  return { receipt, possibleDuplicates }
}

export async function confirmReceipt(userId, receiptId, expenseInput, requestId) {
  const receipt = await getReceiptById(receiptId, userId)
  if (!receipt) throw new ReceiptNotFoundError()

  const claimed = await markConverted(receiptId, userId)
  if (!claimed) throw new ReceiptAlreadyProcessedError()

  try {
    return await createExpense(userId, expenseInput, requestId, { receiptId })
  } catch (err) {
    await revertToPending(receiptId, userId).catch((revertErr) => {
      logger.error('receipt_revert_to_pending_failed', { receiptId, userId, message: revertErr.message })
    })
    throw err
  }
}

export async function removeReceipt(userId, receiptId) {
  const receipt = await getReceiptById(receiptId, userId)
  if (!receipt) return null

  let deleted
  try {
    deleted = await deleteReceipt(receiptId, userId)
  } catch (err) {
    if (err.code === '23503') throw new ReceiptInUseError()
    throw err
  }
  if (!deleted) return null

  await deleteReceiptImage(receipt.storagePath).catch((err) => {
    logger.warn('receipt_image_delete_failed', { receiptId, storagePath: receipt.storagePath, message: err.message })
  })

  return receipt
}

export { }

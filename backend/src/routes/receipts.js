import express from 'express'
import multer from 'multer'
import { fileTypeFromBuffer } from 'file-type'
import { requireAuth } from '../middleware/auth.js'
import { validateBody, validateQuery } from '../middleware/validate.js'
import { receiptUploadRateLimiter } from '../middleware/rateLimit.js'
import { respondOk, respondError } from '../lib/respond.js'
import {
  uploadAndProcess,
  confirmReceipt,
  removeReceipt,
  DuplicateReceiptError,
  ReceiptNotFoundError,
  ReceiptAlreadyProcessedError,
  ReceiptInUseError,
} from '../services/receiptsService.js'
import { getReceiptById, listReceipts } from '../repositories/receipts.js'
import { getSignedUrl, useLocalStorage, localFileFor } from '../lib/receiptStorage.js'
import { listReceiptsQuerySchema } from '../schemas/receipt.js'
import { createExpenseSchema } from '../schemas/expense.js'

const router = express.Router()

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

const MAX_UPLOAD_BYTES = 1024 * 1024

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      const err = new Error('File must be a JPEG, PNG, or WebP image')
      err.status = 400
      return cb(err)
    }
    cb(null, true)
  },
})

function uploadSingleReceipt(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next()
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be 1MB or smaller' : 'Invalid file upload'
      return respondError(req, res, 400, message)
    }
    if (err.status) return respondError(req, res, err.status, err.message)
    next(err)
  })
}

router.post('/', requireAuth, receiptUploadRateLimiter, uploadSingleReceipt, async (req, res, next) => {
  try {
    if (!req.file) return respondError(req, res, 400, 'No image file provided')

    const detected = await fileTypeFromBuffer(req.file.buffer)
    if (!detected || !ALLOWED_MIME_TYPES.has(detected.mime)) {
      return respondError(req, res, 400, 'File must be a JPEG, PNG, or WebP image')
    }

    const force = req.query.force === 'true'
    const { receipt, possibleDuplicates } = await uploadAndProcess(req.user.id, req.file.buffer, detected.mime, { force })
    const imageUrl = await getSignedUrl(receipt.storagePath)
    respondOk(req, res, { receipt, imageUrl, possibleDuplicates }, 201)
  } catch (err) {
    if (err instanceof DuplicateReceiptError) {
      return respondError(req, res, 409, err.message, { code: 'duplicate_image', existingReceipt: err.existingReceipt })
    }
    next(err)
  }
})

router.get('/', requireAuth, validateQuery(listReceiptsQuerySchema), async (req, res, next) => {
  try {
    const { page, limit, status, search, dateFrom, dateTo } = req.query
    const receipts = await listReceipts(req.user.id, { page, limit, status, search, dateFrom, dateTo })
    respondOk(req, res, receipts)
  } catch (err) {
    next(err)
  }
})

// Local mode only (no Supabase storage): serves a stored receipt image to the user who uploaded it.
router.get('/local-image/:userId/:file', requireAuth, (req, res) => {
  if (!useLocalStorage || req.params.userId !== req.user.id) return respondError(req, res, 404, 'Receipt not found')
  const file = localFileFor(`${req.params.userId}/${req.params.file}`)
  if (!file) return respondError(req, res, 404, 'Receipt not found')
  res.set('Cache-Control', 'private, no-store')
  res.sendFile(file, { dotfiles: 'allow' }, (err) => {
    if (err && !res.headersSent) respondError(req, res, 404, 'Receipt not found')
  })
})

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const receipt = await getReceiptById(req.params.id, req.user.id)
    if (!receipt) return respondError(req, res, 404, 'Receipt not found')
    const imageUrl = await getSignedUrl(receipt.storagePath)
    respondOk(req, res, { receipt, imageUrl })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await removeReceipt(req.user.id, req.params.id)
    if (!deleted) return respondError(req, res, 404, 'Receipt not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    if (err instanceof ReceiptInUseError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

router.post('/:id/confirm', requireAuth, validateBody(createExpenseSchema), async (req, res, next) => {
  try {
    const transaction = await confirmReceipt(req.user.id, req.params.id, req.body, req.requestId)
    respondOk(req, res, transaction, 201)
  } catch (err) {
    if (err instanceof ReceiptNotFoundError) return respondError(req, res, err.status, err.message)
    if (err instanceof ReceiptAlreadyProcessedError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

export default router

import express from 'express'
import multer from 'multer'
import { requireAuth } from '../middleware/auth.js'
import { importRateLimiter } from '../middleware/rateLimit.js'
import { validateBody } from '../middleware/validate.js'
import { respondOk, respondError } from '../lib/respond.js'
import { previewImport, commitImport, ImportFileError, ImportTooLargeError } from '../services/importService.js'
import { commitImportSchema } from '../schemas/import.js'

const router = express.Router()

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
})

function uploadSingleFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next()
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'File must be 10MB or smaller' : 'Invalid file upload'
      return respondError(req, res, 400, message)
    }
    next(err)
  })
}

router.post('/transactions/preview', requireAuth, importRateLimiter, uploadSingleFile, async (req, res, next) => {
  try {
    if (!req.file) return respondError(req, res, 400, 'No file provided')
    const preview = await previewImport(req.user.id, req.file.buffer, req.file.originalname)
    respondOk(req, res, preview)
  } catch (err) {
    if (err instanceof ImportFileError || err instanceof ImportTooLargeError) {
      return respondError(req, res, err.status, err.message)
    }
    next(err)
  }
})

router.post('/transactions/commit', requireAuth, importRateLimiter, validateBody(commitImportSchema), async (req, res, next) => {
  try {
    const result = await commitImport(req.user.id, req.body.rows)
    respondOk(req, res, result, 201)
  } catch (err) {
    next(err)
  }
})

export default router

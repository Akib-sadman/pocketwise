import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { exportRateLimiter } from '../middleware/rateLimit.js'
import { validateQuery } from '../middleware/validate.js'
import { exportQuerySchema } from '../schemas/export.js'
import { exportTransactions } from '../services/exportService.js'
import { insertAuditEvent } from '../repositories/auditLog.js'

const router = express.Router()

router.get('/transactions', requireAuth, exportRateLimiter, validateQuery(exportQuerySchema), async (req, res, next) => {
  try {
    const { buffer, filename, contentType } = await exportTransactions(req.user.id, req.query)
    await insertAuditEvent(req.user.id, 'export.transactions', { metadata: { format: req.query.format } })
    res.setHeader('Content-Type', contentType)
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(buffer)
  } catch (err) {
    next(err)
  }
})

export default router

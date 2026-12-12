import express from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth.js'
import { validateQuery } from '../middleware/validate.js'
import { buildSync } from '../services/syncService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

// `since` is the cursor from the phone's last sync. Without one, or with one too old, every transaction comes back.
const syncQuerySchema = z.object({
  since: z.string().datetime({ offset: true }).optional(),
})

router.get('/', requireAuth, validateQuery(syncQuerySchema), async (req, res, next) => {
  try {
    const since = req.query.since ? new Date(req.query.since) : null
    respondOk(req, res, await buildSync(req.user.id, since))
  } catch (err) {
    next(err)
  }
})

export default router

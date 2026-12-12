import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { syncEventsSchema } from '../schemas/syncEvent.js'
import { logger } from '../lib/logger.js'
import { respondOk } from '../lib/respond.js'

// The Android app syncs silently, so what happened during a sync (a change pushed, a conflict settled by the newer
// edit, a change the server refused) is reported here and kept in the server logs rather than shown on the phone.
// Nothing is stored: routine "pushed" events are only counted, and anything else gets its own log line.
const router = express.Router()

router.post('/', requireAuth, validateBody(syncEventsSchema), (req, res) => {
  const counts = {}
  for (const event of req.body.events) {
    counts[event.outcome] = (counts[event.outcome] || 0) + 1
    if (event.outcome !== 'pushed') {
      logger.info('sync_event', {
        userId: req.user.id,
        at: event.at,
        entity: event.entity,
        entityId: event.entityId ?? null,
        localId: event.localId ?? null,
        outcome: event.outcome,
        detail: event.detail,
      })
    }
  }
  logger.info('sync_report', { userId: req.user.id, counts })
  respondOk(req, res, { accepted: req.body.events.length })
})

export default router

import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateQuery } from '../middleware/validate.js'
import { listProactiveAlertsQuerySchema } from '../schemas/proactiveAlert.js'
import { runProactiveCheckForUser, listProactiveAlerts, dismissProactiveAlert } from '../services/proactiveAgentService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.get('/', requireAuth, validateQuery(listProactiveAlertsQuerySchema), async (req, res, next) => {
  try {
    const alerts = await listProactiveAlerts(req.user.id, req.query.status)
    respondOk(req, res, alerts)
  } catch (err) {
    next(err)
  }
})

router.post('/run', requireAuth, async (req, res, next) => {
  try {
    const result = await runProactiveCheckForUser(req.user.id)
    respondOk(req, res, result)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/dismiss', requireAuth, async (req, res, next) => {
  try {
    const alert = await dismissProactiveAlert(req.user.id, req.params.id)
    respondOk(req, res, alert)
  } catch (err) {
    next(err)
  }
})

export default router

import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody, validateQuery } from '../middleware/validate.js'
import { reportQuerySchema } from '../schemas/householdReport.js'
import { whatIfScenarioSchema } from '../schemas/whatIf.js'
import { getPersonalReport } from '../services/personalReportsService.js'
import { getPersonalForecast, getPersonalWhatIf } from '../services/personalForecastService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.get('/', requireAuth, validateQuery(reportQuerySchema), async (req, res, next) => {
  try {
    const report = await getPersonalReport(req.user.id, req.query.period)
    respondOk(req, res, report)
  } catch (err) {
    next(err)
  }
})

router.get('/forecast', requireAuth, async (req, res, next) => {
  try {
    const forecast = await getPersonalForecast(req.user.id)
    respondOk(req, res, forecast)
  } catch (err) {
    next(err)
  }
})

router.post('/what-if', requireAuth, validateBody(whatIfScenarioSchema), async (req, res, next) => {
  try {
    const result = await getPersonalWhatIf(req.user.id, req.body)
    respondOk(req, res, result)
  } catch (err) {
    next(err)
  }
})

export default router

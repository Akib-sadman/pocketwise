import express from 'express'
import { getDashboardSummary } from '../services/dashboardService.js'
import { requireAuth } from '../middleware/auth.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.get('/summary', requireAuth, async (req, res, next) => {
  try {
    const summary = await getDashboardSummary(req.user.id)
    respondOk(req, res, summary)
  } catch (err) {
    next(err)
  }
})

export default router

import express from 'express'
import { computeInsights } from '../services/insightsService.js'
import { requireAuth } from '../middleware/auth.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const insights = await computeInsights(req.user.id)
    respondOk(req, res, insights)
  } catch (err) {
    next(err)
  }
})

export default router

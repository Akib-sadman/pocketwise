import express from 'express'
import { computeAnalytics } from '../services/analyticsService.js'
import { requireAuth } from '../middleware/auth.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await computeAnalytics(req.user.id)
    respondOk(req, res, result)
  } catch (err) {
    next(err)
  }
})

export default router

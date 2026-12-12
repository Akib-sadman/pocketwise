import express from 'express'
import { splitlyShareViewRateLimiter } from '../middleware/rateLimit.js'
import { getPublicShareView } from '../services/groupShareLinkService.js'
import { respondOk, respondError } from '../lib/respond.js'

const router = express.Router()

router.get('/:token', splitlyShareViewRateLimiter, async (req, res, next) => {
  try {
    const view = await getPublicShareView(req.params.token)
    if (!view) return respondError(req, res, 404, 'This link is invalid, expired, or has been revoked.')
    respondOk(req, res, view)
  } catch (err) {
    next(err)
  }
})

export default router

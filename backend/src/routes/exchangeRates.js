import express from 'express'
import { fetchLatestRate } from '../lib/exchangeRates.js'
import { requireAuth } from '../middleware/auth.js'
import { validateQuery } from '../middleware/validate.js'
import { getExchangeRateQuerySchema } from '../schemas/exchangeRate.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.get('/', requireAuth, validateQuery(getExchangeRateQuerySchema), async (req, res, next) => {
  try {
    const { from, to } = req.query
    const result = await fetchLatestRate(from, to)
    respondOk(req, res, result)
  } catch (err) {
    next(err)
  }
})

export default router

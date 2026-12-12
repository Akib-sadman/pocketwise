import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody, validateQuery } from '../middleware/validate.js'
import {
  createSubscriptionSchema,
  updateSubscriptionSchema,
  subscriptionPaymentSchema,
  undoSubscriptionPaymentQuerySchema,
} from '../schemas/subscription.js'
import {
  createSubscription,
  listSubscriptions,
  updateSubscription,
  deleteSubscription,
  paySubscription,
  undoSubscriptionPayment,
  detectRecurringCharges,
} from '../services/subscriptionsService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.post('/', requireAuth, validateBody(createSubscriptionSchema), async (req, res, next) => {
  try {
    const subscription = await createSubscription(req.user.id, req.body)
    respondOk(req, res, subscription, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const subscriptions = await listSubscriptions(req.user.id)
    respondOk(req, res, subscriptions)
  } catch (err) {
    next(err)
  }
})

router.get('/detected', requireAuth, async (req, res, next) => {
  try {
    const candidates = await detectRecurringCharges(req.user.id)
    respondOk(req, res, candidates)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, validateBody(updateSubscriptionSchema), async (req, res, next) => {
  try {
    const subscription = await updateSubscription(req.user.id, req.params.id, req.body)
    respondOk(req, res, subscription)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteSubscription(req.user.id, req.params.id)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/pay', requireAuth, validateBody(subscriptionPaymentSchema), async (req, res, next) => {
  try {
    const payment = await paySubscription(req.user.id, req.params.id, req.body)
    respondOk(req, res, payment, 201)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/payments', requireAuth, validateQuery(undoSubscriptionPaymentQuerySchema), async (req, res, next) => {
  try {
    const payment = await undoSubscriptionPayment(req.user.id, req.params.id, req.query.period)
    respondOk(req, res, payment)
  } catch (err) {
    next(err)
  }
})

export default router

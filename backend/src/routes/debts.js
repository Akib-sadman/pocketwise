import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { createDebtSchema, updateDebtSchema, addDebtPaymentSchema } from '../schemas/debt.js'
import {
  createDebt,
  listDebts,
  updateDebt,
  deleteDebt,
  addDebtPayment,
  removeDebtPayment,
  getAmortizationSchedule,
} from '../services/debtsService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.post('/', requireAuth, validateBody(createDebtSchema), async (req, res, next) => {
  try {
    const debt = await createDebt(req.user.id, req.body)
    respondOk(req, res, debt, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const debts = await listDebts(req.user.id)
    respondOk(req, res, debts)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, validateBody(updateDebtSchema), async (req, res, next) => {
  try {
    const debt = await updateDebt(req.user.id, req.params.id, req.body)
    respondOk(req, res, debt)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteDebt(req.user.id, req.params.id)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/payments', requireAuth, validateBody(addDebtPaymentSchema), async (req, res, next) => {
  try {
    const payment = await addDebtPayment(req.user.id, req.params.id, req.body)
    respondOk(req, res, payment, 201)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/payments/:paymentId', requireAuth, async (req, res, next) => {
  try {
    await removeDebtPayment(req.user.id, req.params.id, req.params.paymentId)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.get('/:id/schedule', requireAuth, async (req, res, next) => {
  try {
    const schedule = await getAmortizationSchedule(req.user.id, req.params.id)
    respondOk(req, res, schedule)
  } catch (err) {
    next(err)
  }
})

export default router

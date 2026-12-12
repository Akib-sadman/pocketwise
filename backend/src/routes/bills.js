import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody, validateQuery } from '../middleware/validate.js'
import { createBillSchema, updateBillSchema, billPaymentSchema, undoBillPaymentQuerySchema } from '../schemas/bill.js'
import { createBill, listBills, updateBill, deleteBill, payBill, undoBillPayment } from '../services/billsService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.post('/', requireAuth, validateBody(createBillSchema), async (req, res, next) => {
  try {
    const bill = await createBill(req.user.id, req.body)
    respondOk(req, res, bill, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const bills = await listBills(req.user.id)
    respondOk(req, res, bills)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, validateBody(updateBillSchema), async (req, res, next) => {
  try {
    const bill = await updateBill(req.user.id, req.params.id, req.body)
    respondOk(req, res, bill)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteBill(req.user.id, req.params.id)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/pay', requireAuth, validateBody(billPaymentSchema), async (req, res, next) => {
  try {
    const payment = await payBill(req.user.id, req.params.id, req.body)
    respondOk(req, res, payment, 201)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/payments', requireAuth, validateQuery(undoBillPaymentQuerySchema), async (req, res, next) => {
  try {
    const payment = await undoBillPayment(req.user.id, req.params.id, req.query.period)
    respondOk(req, res, payment)
  } catch (err) {
    next(err)
  }
})

export default router

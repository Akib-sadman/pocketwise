import express from 'express'
import { listExpenses, createExpense, updateExpense, deleteExpense } from '../services/expenseService.js'
import { TransactionConflictError } from '../repositories/transactions.js'
import { requireAuth } from '../middleware/auth.js'
import { validateBody, validateQuery } from '../middleware/validate.js'
import { createExpenseSchema, updateExpenseSchema, listExpensesQuerySchema } from '../schemas/expense.js'
import { respondOk, respondError } from '../lib/respond.js'

const router = express.Router()

router.get('/', requireAuth, validateQuery(listExpensesQuerySchema), async (req, res, next) => {
  try {
    const { page, limit, category, subcategory, type, accountId, search, dateFrom, dateTo, minAmount, maxAmount, tags } = req.query
    const skip = (page - 1) * limit
    const expenses = await listExpenses(req.user.id, { skip, limit, category, subcategory, type, accountId, search, dateFrom, dateTo, minAmount, maxAmount, tags })
    respondOk(req, res, expenses)
  } catch (err) {
    next(err)
  }
})

router.post('/', requireAuth, validateBody(createExpenseSchema), async (req, res, next) => {
  try {
    const expense = await createExpense(req.user.id, req.body, req.requestId)
    respondOk(req, res, expense, 201)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, validateBody(updateExpenseSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    const expense = await updateExpense(id, req.user.id, req.body)
    if (!expense) return respondError(req, res, 404, 'Not found')
    respondOk(req, res, expense)
  } catch (err) {
    if (err instanceof TransactionConflictError) {
      return respondError(req, res, 409, err.message, { currentTransaction: err.currentTransaction })
    }
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params
    const deleted = await deleteExpense(id, req.user.id)
    if (!deleted) return respondError(req, res, 404, 'Not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

export default router

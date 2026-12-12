import express from 'express'
import { getBudgets, upsertBudgets, computeTotal, updateBudgetSettings, getMonthlyBudget, setMonthlyBudget } from '../repositories/budgets.js'
import { getBudgetStatus } from '../services/budgetsService.js'
import { requireAuth } from '../middleware/auth.js'
import { updateBudgetsSchema, updateBudgetSettingsSchema, budgetCategoryParamSchema, monthlyBudgetSchema } from '../schemas/budget.js'
import { respondOk, respondError } from '../lib/respond.js'

const router = express.Router()

const fmt = (n) => Math.round(n).toLocaleString('en-US')

// Category budgets are shares of the overall monthly budget, so together they can't
// exceed it. Users without a monthly budget keep the old, unconstrained behaviour.

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const [budgets, monthlyBudget] = await Promise.all([getBudgets(req.user.id), getMonthlyBudget(req.user.id)])
    respondOk(req, res, { budgets, totalBudget: computeTotal(budgets), monthlyBudget })
  } catch (err) {
    next(err)
  }
})

router.get('/status', requireAuth, async (req, res, next) => {
  try {
    const statuses = await getBudgetStatus(req.user.id)
    respondOk(req, res, { statuses })
  } catch (err) {
    next(err)
  }
})

router.put('/monthly', requireAuth, async (req, res, next) => {
  try {
    const result = monthlyBudgetSchema.safeParse(req.body)
    if (!result.success) {
      return respondError(req, res, 400, 'Invalid monthly budget', result.error.flatten())
    }
    if (result.data.amount != null) {
      const allocated = computeTotal(await getBudgets(req.user.id))
      if (result.data.amount < allocated) {
        return respondError(
          req,
          res,
          400,
          `Your category budgets already add up to ${fmt(allocated)}. Lower them first, or set a monthly budget of at least ${fmt(allocated)}.`
        )
      }
    }
    const monthlyBudget = await setMonthlyBudget(req.user.id, result.data.amount)
    respondOk(req, res, { monthlyBudget })
  } catch (err) {
    next(err)
  }
})

router.put('/:category/settings', requireAuth, async (req, res, next) => {
  try {
    const categoryResult = budgetCategoryParamSchema.safeParse(req.params.category)
    if (!categoryResult.success) {
      return respondError(req, res, 400, 'Unknown budget category')
    }
    const bodyResult = updateBudgetSettingsSchema.safeParse(req.body)
    if (!bodyResult.success) {
      return respondError(req, res, 400, 'Invalid budget settings payload', bodyResult.error.flatten())
    }
    const settings = await updateBudgetSettings(req.user.id, categoryResult.data, bodyResult.data)
    respondOk(req, res, { settings })
  } catch (err) {
    next(err)
  }
})

router.put('/', requireAuth, async (req, res, next) => {
  try {
    const result = updateBudgetsSchema.safeParse(req.body?.budgets ?? req.body)
    if (!result.success) {
      return respondError(req, res, 400, 'Invalid budgets payload', result.error.flatten())
    }
    const [current, monthlyBudget] = await Promise.all([getBudgets(req.user.id), getMonthlyBudget(req.user.id)])
    const allocated = computeTotal({ ...current, ...result.data })
    if (monthlyBudget != null && allocated > monthlyBudget) {
      return respondError(
        req,
        res,
        400,
        `Category budgets would add up to ${fmt(allocated)}, more than your monthly budget of ${fmt(monthlyBudget)}. Lower another category or raise the monthly budget.`
      )
    }
    const budgets = await upsertBudgets(req.user.id, result.data)
    respondOk(req, res, { budgets, totalBudget: computeTotal(budgets) })
  } catch (err) {
    next(err)
  }
})

export default router

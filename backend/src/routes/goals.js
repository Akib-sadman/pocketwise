import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { createGoalSchema, updateGoalSchema, addGoalContributionSchema } from '../schemas/goal.js'
import { createGoal, listGoals, updateGoal, deleteGoal, addGoalContribution, removeGoalContribution } from '../services/goalsService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.post('/', requireAuth, validateBody(createGoalSchema), async (req, res, next) => {
  try {
    const goal = await createGoal(req.user.id, req.body)
    respondOk(req, res, goal, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const goals = await listGoals(req.user.id)
    respondOk(req, res, goals)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, validateBody(updateGoalSchema), async (req, res, next) => {
  try {
    const goal = await updateGoal(req.user.id, req.params.id, req.body)
    respondOk(req, res, goal)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteGoal(req.user.id, req.params.id)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/contributions', requireAuth, validateBody(addGoalContributionSchema), async (req, res, next) => {
  try {
    const contribution = await addGoalContribution(req.user.id, req.params.id, req.body)
    respondOk(req, res, contribution, 201)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/contributions/:contributionId', requireAuth, async (req, res, next) => {
  try {
    await removeGoalContribution(req.user.id, req.params.id, req.params.contributionId)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

export default router

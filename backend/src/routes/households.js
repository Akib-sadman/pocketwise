import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { requireHouseholdRoleMiddleware } from '../middleware/household.js'
import { validateBody } from '../middleware/validate.js'
import { respondOk, respondError } from '../lib/respond.js'
import { insertAuditEvent } from '../repositories/auditLog.js'
import {
  createHouseholdSchema,
  updateHouseholdSchema,
  createInvitationSchema,
  updateMemberRoleSchema,
} from '../schemas/household.js'
import {
  createHouseholdForUser,
  getHouseholdsForUser,
  listMyInvitations,
  getHouseholdDetail,
  renameHousehold,
  deleteHouseholdById,
  inviteMember,
  listInvitations,
  revokeInvitation,
  acceptInvitation,
  declineInvitation,
  changeMemberRole,
  removeMember,
} from '../services/householdService.js'
import { HouseholdAuthError } from '../services/householdAuthService.js'
import { listHouseholdExpenses } from '../services/expenseService.js'
import { listExpensesQuerySchema } from '../schemas/expense.js'
import { validateQuery } from '../middleware/validate.js'
import { getHouseholdBudgets, upsertHouseholdBudgets, computeTotal } from '../repositories/householdBudgets.js'
import { updateBudgetsSchema } from '../schemas/budget.js'
import {
  createHouseholdBill,
  listHouseholdBills,
  updateHouseholdBill,
  deleteHouseholdBill,
  payHouseholdBill,
  undoHouseholdBillPayment,
} from '../services/householdBillsService.js'
import { createBillSchema, updateBillSchema, billPeriodSchema, undoPaymentQuerySchema } from '../schemas/householdBill.js'
import {
  createHouseholdGoal,
  listHouseholdGoals,
  updateHouseholdGoal,
  deleteHouseholdGoal,
  addHouseholdGoalContribution,
  removeHouseholdGoalContribution,
} from '../services/householdGoalsService.js'
import { createGoalSchema, updateGoalSchema, addContributionSchema } from '../schemas/householdGoal.js'
import {
  setContributionTarget,
  getContributionSummary,
  recordHouseholdContribution,
  removeHouseholdContribution,
} from '../services/householdContributionsService.js'
import { setTargetSchema, recordContributionSchema, contributionQuerySchema } from '../schemas/householdContribution.js'
import {
  createHouseholdSubscription,
  listHouseholdSubscriptions,
  updateHouseholdSubscription,
  deleteHouseholdSubscription,
  payHouseholdSubscription,
  undoHouseholdSubscriptionPayment,
} from '../services/householdSubscriptionsService.js'
import {
  createSubscriptionSchema,
  updateSubscriptionSchema,
  subscriptionPeriodSchema,
  undoSubscriptionPaymentQuerySchema,
} from '../schemas/householdSubscription.js'
import { getHouseholdReport } from '../services/householdReportsService.js'
import { reportQuerySchema } from '../schemas/householdReport.js'
import { getHouseholdActivity } from '../services/householdActivityService.js'
import { computeHouseholdInsights } from '../services/householdInsightsService.js'
import {
  runProactiveCheckForHousehold,
  listProactiveAlertsForHousehold,
  dismissHouseholdProactiveAlert,
} from '../services/householdProactiveAgentService.js'
import { listProactiveAlertsQuerySchema } from '../schemas/proactiveAlert.js'
import { getHouseholdForecast, getHouseholdWhatIf } from '../services/householdForecastService.js'
import { whatIfScenarioSchema } from '../schemas/whatIf.js'

const router = express.Router()

function handleHouseholdError(err, req, res, next) {
  if (err instanceof HouseholdAuthError) return respondError(req, res, err.status, err.message)
  next(err)
}

router.post('/', requireAuth, validateBody(createHouseholdSchema), async (req, res, next) => {
  try {
    const household = await createHouseholdForUser(req.user.id, req.body.name)
    respondOk(req, res, household, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const households = await getHouseholdsForUser(req.user.id)
    respondOk(req, res, households)
  } catch (err) {
    next(err)
  }
})

router.get('/invitations/mine', requireAuth, async (req, res, next) => {
  try {
    const invitations = await listMyInvitations(req.user.id)
    respondOk(req, res, invitations)
  } catch (err) {
    next(err)
  }
})

router.post('/invitations/:invitationId/accept', requireAuth, async (req, res, next) => {
  try {
    const invitation = await acceptInvitation(req.params.invitationId, req.user.id)
    respondOk(req, res, invitation)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.post('/invitations/:invitationId/decline', requireAuth, async (req, res, next) => {
  try {
    const invitation = await declineInvitation(req.params.invitationId, req.user.id)
    respondOk(req, res, invitation)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.get('/:id', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const detail = await getHouseholdDetail(req.params.id)
    respondOk(req, res, detail)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, requireHouseholdRoleMiddleware('admin'), validateBody(updateHouseholdSchema), async (req, res, next) => {
  try {
    const household = await renameHousehold(req.params.id, req.body.name)
    if (!household) return respondError(req, res, 404, 'Not found')
    respondOk(req, res, household)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, requireHouseholdRoleMiddleware('owner'), async (req, res, next) => {
  try {
    const deleted = await deleteHouseholdById(req.params.id)
    if (!deleted) return respondError(req, res, 404, 'Not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/invitations', requireAuth, requireHouseholdRoleMiddleware('admin'), validateBody(createInvitationSchema), async (req, res, next) => {
  try {
    const invitation = await inviteMember(req.params.id, req.user.id, req.body.email, req.body.role)
    respondOk(req, res, invitation, 201)
  } catch (err) {
    if (err?.code === '23505') return respondError(req, res, 409, 'This email already has a pending invitation')
    handleHouseholdError(err, req, res, next)
  }
})

router.get('/:id/invitations', requireAuth, requireHouseholdRoleMiddleware('admin'), async (req, res, next) => {
  try {
    const invitations = await listInvitations(req.params.id)
    respondOk(req, res, invitations)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/invitations/:invitationId', requireAuth, requireHouseholdRoleMiddleware('admin'), async (req, res, next) => {
  try {
    const revoked = await revokeInvitation(req.params.id, req.params.invitationId)
    if (!revoked) return respondError(req, res, 404, 'Not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

router.put('/:id/members/:memberId', requireAuth, requireHouseholdRoleMiddleware('admin'), validateBody(updateMemberRoleSchema), async (req, res, next) => {
  try {
    const member = await changeMemberRole(req.params.id, req.params.memberId, req.body.role)
    await insertAuditEvent(req.user.id, 'household.member_role_changed', {
      targetType: 'household_member',
      targetId: req.params.memberId,
      metadata: { householdId: req.params.id, newRole: req.body.role },
    })
    respondOk(req, res, member)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/members/:memberId', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const { id, memberId } = req.params
    const isSelf = memberId === req.user.id
    if (!isSelf && req.householdMembership.role !== 'owner' && req.householdMembership.role !== 'admin') {
      return respondError(req, res, 403, 'Only an admin or owner can remove another member')
    }
    const removed = await removeMember(id, memberId)
    respondOk(req, res, { ok: removed })
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.get('/:id/transactions', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), validateQuery(listExpensesQuerySchema), async (req, res, next) => {
  try {
    const { page, limit } = req.query
    const skip = (page - 1) * limit
    const expenses = await listHouseholdExpenses(req.params.id, { skip, limit })
    respondOk(req, res, expenses)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/budgets', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const budgets = await getHouseholdBudgets(req.params.id)
    respondOk(req, res, { budgets, totalBudget: computeTotal(budgets) })
  } catch (err) {
    next(err)
  }
})

router.put('/:id/budgets', requireAuth, requireHouseholdRoleMiddleware('adult_member'), async (req, res, next) => {
  try {
    const result = updateBudgetsSchema.safeParse(req.body?.budgets ?? req.body)
    if (!result.success) {
      return respondError(req, res, 400, 'Invalid budgets payload', result.error.flatten())
    }
    const budgets = await upsertHouseholdBudgets(req.params.id, result.data)
    respondOk(req, res, { budgets, totalBudget: computeTotal(budgets) })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/bills', requireAuth, requireHouseholdRoleMiddleware('adult_member'), validateBody(createBillSchema), async (req, res, next) => {
  try {
    const bill = await createHouseholdBill(req.params.id, req.user.id, req.body)
    respondOk(req, res, bill, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/bills', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const bills = await listHouseholdBills(req.params.id)
    respondOk(req, res, bills)
  } catch (err) {
    next(err)
  }
})

router.put('/:id/bills/:billId', requireAuth, requireHouseholdRoleMiddleware('adult_member'), validateBody(updateBillSchema), async (req, res, next) => {
  try {
    const bill = await updateHouseholdBill(req.params.id, req.params.billId, req.body)
    if (!bill) return respondError(req, res, 404, 'Bill not found')
    respondOk(req, res, bill)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/bills/:billId', requireAuth, requireHouseholdRoleMiddleware('adult_member'), async (req, res, next) => {
  try {
    const deleted = await deleteHouseholdBill(req.params.id, req.params.billId)
    if (!deleted) return respondError(req, res, 404, 'Bill not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.post('/:id/bills/:billId/pay', requireAuth, requireHouseholdRoleMiddleware('limited_member'), validateBody(billPeriodSchema), async (req, res, next) => {
  try {
    const payment = await payHouseholdBill(req.params.id, req.params.billId, req.user.id, req.body)
    respondOk(req, res, payment, 201)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/bills/:billId/payments', requireAuth, requireHouseholdRoleMiddleware('limited_member'), validateQuery(undoPaymentQuerySchema), async (req, res, next) => {
  try {
    const undone = await undoHouseholdBillPayment(req.params.id, req.params.billId, req.user.id, req.householdMembership.role, req.query.period)
    respondOk(req, res, undone)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.post('/:id/goals', requireAuth, requireHouseholdRoleMiddleware('adult_member'), validateBody(createGoalSchema), async (req, res, next) => {
  try {
    const goal = await createHouseholdGoal(req.params.id, req.user.id, req.body)
    respondOk(req, res, goal, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/goals', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const goals = await listHouseholdGoals(req.params.id)
    respondOk(req, res, goals)
  } catch (err) {
    next(err)
  }
})

router.put('/:id/goals/:goalId', requireAuth, requireHouseholdRoleMiddleware('adult_member'), validateBody(updateGoalSchema), async (req, res, next) => {
  try {
    const goal = await updateHouseholdGoal(req.params.id, req.params.goalId, req.body)
    if (!goal) return respondError(req, res, 404, 'Goal not found')
    respondOk(req, res, goal)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/goals/:goalId', requireAuth, requireHouseholdRoleMiddleware('adult_member'), async (req, res, next) => {
  try {
    const deleted = await deleteHouseholdGoal(req.params.id, req.params.goalId)
    if (!deleted) return respondError(req, res, 404, 'Goal not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.post('/:id/goals/:goalId/contributions', requireAuth, requireHouseholdRoleMiddleware('limited_member'), validateBody(addContributionSchema), async (req, res, next) => {
  try {
    const contribution = await addHouseholdGoalContribution(req.params.id, req.params.goalId, req.user.id, req.body)
    respondOk(req, res, contribution, 201)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/goals/:goalId/contributions/:contributionId', requireAuth, requireHouseholdRoleMiddleware('limited_member'), async (req, res, next) => {
  try {
    const removed = await removeHouseholdGoalContribution(req.params.id, req.params.goalId, req.params.contributionId, req.user.id, req.householdMembership.role)
    if (!removed) return respondError(req, res, 404, 'Contribution not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.put('/:id/contributions/targets/:userId', requireAuth, requireHouseholdRoleMiddleware('adult_member'), validateBody(setTargetSchema), async (req, res, next) => {
  try {
    const target = await setContributionTarget(req.params.id, req.params.userId, req.body.amount)
    respondOk(req, res, target)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.get('/:id/contributions', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), validateQuery(contributionQuerySchema), async (req, res, next) => {
  try {
    const summary = await getContributionSummary(req.params.id, req.query.period)
    respondOk(req, res, summary)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/contributions', requireAuth, requireHouseholdRoleMiddleware('limited_member'), validateBody(recordContributionSchema), async (req, res, next) => {
  try {
    const contribution = await recordHouseholdContribution(req.params.id, req.user.id, req.householdMembership.role, req.body)
    respondOk(req, res, contribution, 201)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/contributions/:contributionId', requireAuth, requireHouseholdRoleMiddleware('limited_member'), async (req, res, next) => {
  try {
    const removed = await removeHouseholdContribution(req.params.id, req.params.contributionId, req.user.id, req.householdMembership.role)
    if (!removed) return respondError(req, res, 404, 'Contribution not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.post('/:id/subscriptions', requireAuth, requireHouseholdRoleMiddleware('adult_member'), validateBody(createSubscriptionSchema), async (req, res, next) => {
  try {
    const subscription = await createHouseholdSubscription(req.params.id, req.user.id, req.body)
    respondOk(req, res, subscription, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/subscriptions', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const subscriptions = await listHouseholdSubscriptions(req.params.id)
    respondOk(req, res, subscriptions)
  } catch (err) {
    next(err)
  }
})

router.put('/:id/subscriptions/:subscriptionId', requireAuth, requireHouseholdRoleMiddleware('adult_member'), validateBody(updateSubscriptionSchema), async (req, res, next) => {
  try {
    const subscription = await updateHouseholdSubscription(req.params.id, req.params.subscriptionId, req.body)
    if (!subscription) return respondError(req, res, 404, 'Subscription not found')
    respondOk(req, res, subscription)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/subscriptions/:subscriptionId', requireAuth, requireHouseholdRoleMiddleware('adult_member'), async (req, res, next) => {
  try {
    const deleted = await deleteHouseholdSubscription(req.params.id, req.params.subscriptionId)
    if (!deleted) return respondError(req, res, 404, 'Subscription not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.post('/:id/subscriptions/:subscriptionId/pay', requireAuth, requireHouseholdRoleMiddleware('limited_member'), validateBody(subscriptionPeriodSchema), async (req, res, next) => {
  try {
    const payment = await payHouseholdSubscription(req.params.id, req.params.subscriptionId, req.user.id, req.body)
    respondOk(req, res, payment, 201)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.delete('/:id/subscriptions/:subscriptionId/payments', requireAuth, requireHouseholdRoleMiddleware('limited_member'), validateQuery(undoSubscriptionPaymentQuerySchema), async (req, res, next) => {
  try {
    const undone = await undoHouseholdSubscriptionPayment(req.params.id, req.params.subscriptionId, req.user.id, req.householdMembership.role, req.query.period)
    respondOk(req, res, undone)
  } catch (err) {
    handleHouseholdError(err, req, res, next)
  }
})

router.get('/:id/reports', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), validateQuery(reportQuerySchema), async (req, res, next) => {
  try {
    const report = await getHouseholdReport(req.params.id, req.query.period)
    respondOk(req, res, report)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/activity', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const activity = await getHouseholdActivity(req.params.id)
    respondOk(req, res, activity)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/insights', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), validateQuery(reportQuerySchema), async (req, res, next) => {
  try {
    const insights = await computeHouseholdInsights(req.params.id, req.query.period)
    respondOk(req, res, insights)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/forecast', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), async (req, res, next) => {
  try {
    const forecast = await getHouseholdForecast(req.params.id)
    respondOk(req, res, forecast)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/what-if', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), validateBody(whatIfScenarioSchema), async (req, res, next) => {
  try {
    const result = await getHouseholdWhatIf(req.params.id, req.body)
    respondOk(req, res, result)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/proactive-alerts', requireAuth, requireHouseholdRoleMiddleware('read_only_member'), validateQuery(listProactiveAlertsQuerySchema), async (req, res, next) => {
  try {
    const alerts = await listProactiveAlertsForHousehold(req.params.id, req.query.status)
    respondOk(req, res, alerts)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/proactive-alerts/run', requireAuth, requireHouseholdRoleMiddleware('adult_member'), async (req, res, next) => {
  try {
    const result = await runProactiveCheckForHousehold(req.params.id)
    respondOk(req, res, result)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/proactive-alerts/:alertId/dismiss', requireAuth, requireHouseholdRoleMiddleware('adult_member'), async (req, res, next) => {
  try {
    const alert = await dismissHouseholdProactiveAlert(req.params.id, req.params.alertId)
    respondOk(req, res, alert)
  } catch (err) {
    next(err)
  }
})

export default router

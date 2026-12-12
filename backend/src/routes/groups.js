import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { createGroupSchema, updateGroupSchema, addGroupMemberSchema, updateGroupMemberSchema } from '../schemas/group.js'
import { createGroupExpenseSchema, updateGroupExpenseSchema } from '../schemas/groupExpense.js'
import { createGroupSettlementSchema } from '../schemas/groupSettlement.js'
import {
  createGroup,
  listGroups,
  getGroup,
  updateGroup,
  deleteGroup,
  addGroupMember,
  renameGroupMember,
  removeGroupMember,
} from '../services/groupsService.js'
import {
  createGroupExpense,
  listGroupExpenses,
  updateGroupExpense,
  deleteGroupExpense,
} from '../services/groupExpensesService.js'
import { getGroupBalances } from '../services/groupBalancesService.js'
import { createGroupSettlement, listGroupSettlements, deleteGroupSettlement } from '../services/groupSettlementsService.js'
import { getSplitlySummary } from '../services/groupsSummaryService.js'
import { generateMemberShareLink, revokeMemberShareLink } from '../services/groupShareLinkService.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.post('/', requireAuth, validateBody(createGroupSchema), async (req, res, next) => {
  try {
    const group = await createGroup(req.user.id, req.body)
    respondOk(req, res, group, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const groups = await listGroups(req.user.id)
    respondOk(req, res, groups)
  } catch (err) {
    next(err)
  }
})

router.get('/summary', requireAuth, async (req, res, next) => {
  try {
    const summary = await getSplitlySummary(req.user.id)
    respondOk(req, res, summary)
  } catch (err) {
    next(err)
  }
})

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const group = await getGroup(req.user.id, req.params.id)
    respondOk(req, res, group)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, validateBody(updateGroupSchema), async (req, res, next) => {
  try {
    const group = await updateGroup(req.user.id, req.params.id, req.body)
    respondOk(req, res, group)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteGroup(req.user.id, req.params.id)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/members', requireAuth, validateBody(addGroupMemberSchema), async (req, res, next) => {
  try {
    const member = await addGroupMember(req.user.id, req.params.id, req.body)
    respondOk(req, res, member, 201)
  } catch (err) {
    next(err)
  }
})

router.put('/:id/members/:memberId', requireAuth, validateBody(updateGroupMemberSchema), async (req, res, next) => {
  try {
    const member = await renameGroupMember(req.user.id, req.params.id, req.params.memberId, req.body.displayName)
    respondOk(req, res, member)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/members/:memberId', requireAuth, async (req, res, next) => {
  try {
    await removeGroupMember(req.user.id, req.params.id, req.params.memberId)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/members/:memberId/share-link', requireAuth, async (req, res, next) => {
  try {
    const result = await generateMemberShareLink(req.user.id, req.params.id, req.params.memberId)
    respondOk(req, res, result, 201)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/members/:memberId/share-link', requireAuth, async (req, res, next) => {
  try {
    await revokeMemberShareLink(req.user.id, req.params.id, req.params.memberId)
    respondOk(req, res, { revoked: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/expenses', requireAuth, validateBody(createGroupExpenseSchema), async (req, res, next) => {
  try {
    const expense = await createGroupExpense(req.user.id, req.params.id, req.body)
    respondOk(req, res, expense, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/expenses', requireAuth, async (req, res, next) => {
  try {
    const expenses = await listGroupExpenses(req.user.id, req.params.id)
    respondOk(req, res, expenses)
  } catch (err) {
    next(err)
  }
})

router.put('/:id/expenses/:expenseId', requireAuth, validateBody(updateGroupExpenseSchema), async (req, res, next) => {
  try {
    const expense = await updateGroupExpense(req.user.id, req.params.id, req.params.expenseId, req.body)
    respondOk(req, res, expense)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/expenses/:expenseId', requireAuth, async (req, res, next) => {
  try {
    await deleteGroupExpense(req.user.id, req.params.id, req.params.expenseId)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.get('/:id/balances', requireAuth, async (req, res, next) => {
  try {
    const result = await getGroupBalances(req.user.id, req.params.id)
    respondOk(req, res, result)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/settlements', requireAuth, validateBody(createGroupSettlementSchema), async (req, res, next) => {
  try {
    const settlement = await createGroupSettlement(req.user.id, req.params.id, req.body)
    respondOk(req, res, settlement, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/settlements', requireAuth, async (req, res, next) => {
  try {
    const settlements = await listGroupSettlements(req.user.id, req.params.id)
    respondOk(req, res, settlements)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/settlements/:settlementId', requireAuth, async (req, res, next) => {
  try {
    await deleteGroupSettlement(req.user.id, req.params.id, req.params.settlementId)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

export default router

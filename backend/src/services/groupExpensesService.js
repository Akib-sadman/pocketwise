import { findGroupById, isGroupMember, listMembersForGroup } from '../repositories/groups.js'
import {
  createGroupExpense as createGroupExpenseRepo,
  findGroupExpenseById,
  listExpensesForGroup,
  listSharesForExpenses,
  listItemsForExpenses,
  updateGroupExpense as updateGroupExpenseRepo,
  deleteGroupExpense as deleteGroupExpenseRepo,
} from '../repositories/groupExpenses.js'
import { computeSplitShares, SplitValidationError } from '../lib/splitCalculator.js'
import { GroupNotFoundError, GroupAuthError } from './groupsService.js'
import { createTransaction, syncGroupExpenseTransaction } from '../repositories/transactions.js'
import { accountBelongsToUser } from '../repositories/accounts.js'
import { logger } from '../lib/logger.js'

export { }

class GroupExpenseNotFoundError extends Error {
  constructor() {
    super('Group expense not found')
    this.name = 'GroupExpenseNotFoundError'
    this.status = 404
  }
}

export class InvalidMemberError extends Error {
  constructor(message) {
    super(message)
    this.name = 'InvalidMemberError'
    this.status = 400
  }
}

async function requireGroupMember(userId, groupId) {
  const group = await findGroupById(groupId)
  if (!group) throw new GroupNotFoundError()
  if (group.createdBy === userId) return group
  if (!(await isGroupMember(groupId, userId))) throw new GroupAuthError('Not a member of this group')
  return group
}

function attachShares(expenses, shares, items) {
  return expenses.map((expense) => ({
    ...expense,
    shares: shares.filter((s) => s.groupExpenseId === expense.id),
    items: expense.splitType === 'item' ? items.filter((i) => i.groupExpenseId === expense.id) : undefined,
  }))
}

export async function createGroupExpense(userId, groupId, data) {
  const group = await requireGroupMember(userId, groupId)
  if (data.accountId && !(await accountBelongsToUser(data.accountId, userId))) {
    throw new InvalidMemberError('Account not found')
  }
  const members = await listMembersForGroup(groupId)
  const activeMemberIds = new Set(members.filter((m) => m.isActive).map((m) => m.id))

  if (!activeMemberIds.has(data.paidBy)) {
    throw new InvalidMemberError('paidBy must be an active member of this group')
  }

  const amountCents = Math.round(data.amount * 100)
  let computedShares
  let displayItems

  if (data.splitType === 'item') {
    displayItems = data.items.map((item) => ({
      name: item.name,
      amountCents: Math.round(item.amount * 100),
      memberIds: item.memberIds,
    }))
    for (const item of displayItems) {
      for (const memberId of item.memberIds) {
        if (!activeMemberIds.has(memberId)) {
          throw new InvalidMemberError(`groupMemberId ${memberId} is not an active member of this group`)
        }
      }
    }
    computedShares = computeSplitShares('item', amountCents, displayItems.map((i) => ({ amountCents: i.amountCents, memberIds: i.memberIds })))
  } else {
    for (const share of data.shares) {
      if (!activeMemberIds.has(share.groupMemberId)) {
        throw new InvalidMemberError(`groupMemberId ${share.groupMemberId} is not an active member of this group`)
      }
    }
    const splitInput =
      data.splitType === 'equal'
        ? data.shares.map((s) => s.groupMemberId)
        : data.splitType === 'exact'
          ? data.shares.map((s) => ({ groupMemberId: s.groupMemberId, amountCents: Math.round(s.amount * 100) }))
          : data.shares.map((s) => ({ groupMemberId: s.groupMemberId, percentage: s.percentage }))
    computedShares = computeSplitShares(data.splitType, amountCents, splitInput)
  }

  const expense = await createGroupExpenseRepo(
    groupId,
    userId,
    { description: data.description, amountCents, paidBy: data.paidBy, category: data.category, expenseDate: data.expenseDate, splitType: data.splitType },
    computedShares,
    displayItems
  )
  const shares = await listSharesForExpenses([expense.id])
  const items = displayItems ? await listItemsForExpenses([expense.id]) : undefined

  // Only what the logging member actually owes lands in their own books - never the whole bill.
  const myMember = members.find((m) => m.isActive && m.userId === userId)
  const myShare = myMember ? shares.find((s) => s.groupMemberId === myMember.id)?.amount ?? 0 : 0
  if (myShare > 0) {
    try {
      await createTransaction(userId, {
        date: data.expenseDate,
        vendor: data.description,
        category: data.category || 'other',
        amount: myShare,
        type: 'expense',
        accountId: data.accountId || undefined,
        description: `Your share of "${data.description}" in ${group.name}`,
        tags: ['splitly'],
        groupExpenseId: expense.id,
      })
    } catch (err) {
      logger.warn?.('Could not record the Splitly share as a personal expense', { groupExpenseId: expense.id, error: err?.message })
    }
  }
  return { ...expense, shares, items, myShare }
}

export async function listGroupExpenses(userId, groupId) {
  await requireGroupMember(userId, groupId)
  const expenses = await listExpensesForGroup(groupId)
  const expenseIds = expenses.map((e) => e.id)
  const itemExpenseIds = expenses.filter((e) => e.splitType === 'item').map((e) => e.id)
  const [shares, items] = await Promise.all([listSharesForExpenses(expenseIds), listItemsForExpenses(itemExpenseIds)])
  return attachShares(expenses, shares, items)
}

async function getExpenseScopedToGroup(groupId, expenseId) {
  const expense = await findGroupExpenseById(expenseId)
  if (!expense || expense.groupId !== groupId) throw new GroupExpenseNotFoundError()
  return expense
}

async function requireExpenseEditAccess(userId, groupId, expenseId) {
  const group = await requireGroupMember(userId, groupId)
  const expense = await getExpenseScopedToGroup(groupId, expenseId)
  if (expense.createdBy !== userId && group.createdBy !== userId) {
    throw new GroupAuthError('Only the person who logged this expense, or the group creator, can change it')
  }
  return expense
}

export async function updateGroupExpense(userId, groupId, expenseId, data) {
  await requireExpenseEditAccess(userId, groupId, expenseId)
  const updated = await updateGroupExpenseRepo(expenseId, data)
  await syncGroupExpenseTransaction(expenseId, {
    vendor: data.description,
    category: data.category,
    occurredAt: data.expenseDate,
  })
  const shares = await listSharesForExpenses([expenseId])
  const items = updated.splitType === 'item' ? await listItemsForExpenses([expenseId]) : undefined
  return { ...updated, shares, items }
}

export async function deleteGroupExpense(userId, groupId, expenseId) {
  await requireExpenseEditAccess(userId, groupId, expenseId)
  return deleteGroupExpenseRepo(expenseId)
}

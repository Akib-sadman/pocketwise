import {
  listTransactions,
  createTransaction,
  updateTransaction,
  getTransactionAccounts,
  deleteTransaction,
  listSharedTransactionsForHousehold,
} from '../repositories/transactions.js'
import { getBudgetStatus } from './budgetsService.js'
import { notifyUser } from './notificationService.js'
import { findMembership } from '../repositories/households.js'
import { accountBelongsToUser } from '../repositories/accounts.js'
import { receiptBelongsToUser } from '../repositories/receipts.js'
import { canWriteSharedData, HouseholdAuthError } from './householdAuthService.js'
import { logger } from '../lib/logger.js'
import { withDetachedUserDbContext } from '../config/postgres.js'

class AccountOwnershipError extends Error {
  constructor(message) {
    super(message)
    this.status = 400
  }
}

async function assertOwnsAccounts(userId, input) {
  for (const accountId of [input.accountId, input.transferAccountId]) {
    if (!accountId) continue
    const owns = await accountBelongsToUser(accountId, userId)
    if (!owns) throw new AccountOwnershipError('Account not found')
  }
}

async function assertOwnsReceipt(userId, receiptId) {
  if (!receiptId) return
  const owns = await receiptBelongsToUser(receiptId, userId)
  if (!owns) throw new AccountOwnershipError('Receipt not found')
}

export function listExpenses(userId, pagination) {
  return listTransactions(userId, pagination)
}

export function listHouseholdExpenses(householdId, pagination) {
  return listSharedTransactionsForHousehold(householdId, pagination)
}

async function assertCanShareToHousehold(userId, householdId) {
  const membership = await findMembership(householdId, userId)
  if (!membership) throw new HouseholdAuthError('Not a member of this household', 403)
  if (!canWriteSharedData(membership.role)) {
    throw new HouseholdAuthError('Read-only members cannot create or move transactions into this household', 403)
  }
}

export async function createExpense(userId, input, requestId, { receiptId } = {}) {
  if (input.householdId) {
    await assertCanShareToHousehold(userId, input.householdId)
  }
  await assertOwnsAccounts(userId, input)
  await assertOwnsReceipt(userId, receiptId)

  const expense = await createTransaction(userId, { ...input, receiptId })

  withDetachedUserDbContext(userId, async () => {
    try {
      const statuses = await getBudgetStatus(userId)
      const status = statuses.find((s) => s.category === input.category)
      if (!status || status.effectiveLimit <= 0) return
      if (status.isOverBudget || status.isNearThreshold) {
        await notifyUser(userId, {
          title: 'Budget Alert',
          message: `${input.category} is at ${status.pct}% of its budget this month`,
          type: 'alert',
          iconColor: 'text-orange-500',
          category: 'financial',
          link: '/planning?tab=budgets',
        })
      }
    } catch (err) {
      logger.error('budget_notification_failed', {
        requestId,
        userId,
        category: input.category,
        message: err.message,
        stack: err.stack,
      })
    }
  }).catch((err) => {
    logger.error('budget_notification_context_failed', { requestId, userId, message: err.message, stack: err.stack })
  })

  return expense
}

export async function updateExpense(id, userId, updates) {
  if (updates.householdId) {
    await assertCanShareToHousehold(userId, updates.householdId)
  }
  await assertOwnsAccounts(userId, updates)

  if (updates.type !== undefined && updates.type !== 'transfer') {
    updates = { ...updates, transferAccountId: null }
  }

  // A transfer needs both ends, or it moves money out of nowhere (or into nowhere).
  if (updates.type === 'transfer' || updates.accountId === null || updates.transferAccountId === null) {
    const current = await getTransactionAccounts(id, userId)
    if (current) {
      const merged = {
        type: updates.type ?? current.type,
        accountId: updates.accountId !== undefined ? updates.accountId : current.accountId,
        transferAccountId: updates.transferAccountId !== undefined ? updates.transferAccountId : current.transferAccountId,
      }
      if (merged.type === 'transfer' && (!merged.accountId || !merged.transferAccountId || merged.accountId === merged.transferAccountId)) {
        throw new AccountOwnershipError('A transfer needs two different accounts')
      }
    }
  }

  if (updates.category !== undefined && updates.subcategory === undefined) {
    updates = { ...updates, subcategory: null }
  }

  return updateTransaction(id, userId, updates)
}

export function deleteExpense(id, userId) {
  return deleteTransaction(id, userId)
}

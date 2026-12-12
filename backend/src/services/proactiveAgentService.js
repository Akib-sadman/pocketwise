import { getBudgetStatus } from './budgetsService.js'
import { listTransactionsSince, isSavings } from '../repositories/transactions.js'
import { listAccounts } from '../repositories/accounts.js'
import { getAllUpcomingBillsForUser } from './dashboardService.js'
import { listSubscriptionsForUser, listPaymentsForSubscriptions } from '../repositories/subscriptions.js'
import { listGoals } from './goalsService.js'
import { listDebts } from './debtsService.js'
import { explainFinding, nextBillDueDate, SEVERITY_ICON_COLOR } from '../lib/proactiveAlertShared.js'
import {
  createAlertIfNew,
  setAlertExplanation,
  listAlertsForUser,
  dismissAlert,
  resolveStaleAlerts,
} from '../repositories/proactiveAlerts.js'
import { notifyUser } from './notificationService.js'
import { listProfileIdsPage } from '../repositories/profiles.js'
import { processInBatches } from '../lib/batchRunner.js'
import { runWithLease } from '../lib/jobLease.js'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'
import { withUserDbContext } from '../config/postgres.js'
import {
  detectOverspending,
  detectBudgetRisk,
  detectCashFlowShortage,
  detectUnusualTransaction,
  detectDuplicateTransaction,
  detectSubscriptionIncrease,
  detectSavingsSlowdown,
  detectGoalDelay,
  detectDebtPressure,
} from '../lib/proactiveDetection.js'
import { sumUserBalance } from './accountTotalsService.js'

class ProactiveAlertNotFoundError extends Error {
  constructor() {
    super('Alert not found')
    this.name = 'ProactiveAlertNotFoundError'
    this.status = 404
  }
}

function ninetyDaysAgo(now) {
  return new Date(now.getTime() - 90 * 86_400_000)
}

export async function runProactiveCheckForUser(userId, now = new Date()) {
  const [budgetStatuses, recentExpenses, accounts, upcomingBills, subscriptions, goals, debts] = await Promise.all([
    getBudgetStatus(userId, now),
    listTransactionsSince(userId, ninetyDaysAgo(now)),
    listAccounts(userId),
    getAllUpcomingBillsForUser(userId),
    listSubscriptionsForUser(userId),
    listGoals(userId, now),
    listDebts(userId, now),
  ])

  const activeSubscriptions = subscriptions.filter((s) => s.isActive)
  const payments = await listPaymentsForSubscriptions(activeSubscriptions.map((s) => s.id))
  const subscriptionsWithPayments = activeSubscriptions.map((s) => ({
    id: s.id,
    name: s.name,
    payments: payments.filter((p) => p.subscriptionId === s.id),
  }))

  const expenseTxns = recentExpenses.filter((t) => t.type === 'expense' && !isSavings(t))
  const availableBalance = await sumUserBalance(userId, accounts)

  const obligations = [
    ...upcomingBills.map((b) => ({ id: `bill:${b.id}`, name: b.name, amount: b.amount, dueDate: nextBillDueDate(b, now) })),
    ...activeSubscriptions
      .filter((s) => s.nextBillingDate)
      .map((s) => ({ id: `subscription:${s.id}`, name: s.name, amount: s.amount, dueDate: s.nextBillingDate })),
    ...debts
      .filter((d) => d.isActive && !d.isPaidOff && d.nextScheduledDueDate)
      .map((d) => ({ id: `debt:${d.id}`, name: d.name, amount: d.monthlyPayment, dueDate: d.nextScheduledDueDate })),
  ]

  const findings = [
    ...detectOverspending(budgetStatuses),
    ...detectBudgetRisk(budgetStatuses, now),
    ...detectCashFlowShortage({ availableBalance, obligations, now }),
    ...detectUnusualTransaction(expenseTxns),
    ...detectDuplicateTransaction(expenseTxns),
    ...detectSubscriptionIncrease(subscriptionsWithPayments),
    ...detectSavingsSlowdown(goals, now),
    ...detectGoalDelay(goals, now),
    ...detectDebtPressure(debts, now),
  ]

  const newAlerts = []
  for (const finding of findings) {
    const dedupeKey = `${finding.type}:${finding.subjectId}`
    const alert = await createAlertIfNew(userId, { ...finding, dedupeKey })
    if (!alert) continue 

    const explanation = await explainFinding(finding)
    const finalAlert = explanation ? await setAlertExplanation(alert.id, explanation) : alert

    await notifyUser(userId, {
      title: finding.title,
      message: finding.summary,
      type: 'alert',
      iconColor: SEVERITY_ICON_COLOR[finding.severity],
      category: 'financial',
      link: '/ai?tab=alerts',
    })
    newAlerts.push(finalAlert)
  }

  const activeDedupeKeys = findings.map((f) => `${f.type}:${f.subjectId}`)
  const resolvedCount = await resolveStaleAlerts(userId, activeDedupeKeys)

  return { checkedAt: now.toISOString(), findingsCount: findings.length, newAlerts, resolvedCount }
}

export async function runProactiveCheckForAllUsers(now = new Date()) {
  const result = await runWithLease('proactive-check-users', (renew) =>
    processInBatches({
      fetchPage: listProfileIdsPage,
      keyOf: (userId) => userId,
      handle: (userId) => withUserDbContext(userId, () => runProactiveCheckForUser(userId, now)),
      onError: (userId, err) =>
        logger.error('proactive_check_failed_for_user', { userId, message: err.message, stack: err.stack }),
      renew,
      concurrency: env.PROACTIVE_AGENT_CONCURRENCY,
    })
  )
  if (!result) return null
  const { total, succeeded, failed, aborted } = result
  logger.info('proactive_check_run_complete', { userCount: total, succeeded, failed, aborted })
  return { userCount: total, succeeded, failed }
}

export async function listProactiveAlerts(userId, status) {
  return listAlertsForUser(userId, { status })
}

export async function dismissProactiveAlert(userId, alertId) {
  const alert = await dismissAlert(alertId, userId)
  if (!alert) throw new ProactiveAlertNotFoundError()
  return alert
}

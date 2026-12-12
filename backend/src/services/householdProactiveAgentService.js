import { getHouseholdReport } from './householdReportsService.js'
import { listHouseholdGoals } from './householdGoalsService.js'
import { getHouseholdCategoryAverages } from '../repositories/transactions.js'
import { listHouseholdBills } from './householdBillsService.js'
import { listHouseholdSubscriptions } from './householdSubscriptionsService.js'
import { listMembers, listHouseholdIdsPage } from '../repositories/households.js'
import { processInBatches } from '../lib/batchRunner.js'
import { runWithLease } from '../lib/jobLease.js'
import { env } from '../config/env.js'
import { listAccounts } from '../repositories/accounts.js'
import { explainFinding, nextBillDueDate, SEVERITY_ICON_COLOR } from '../lib/proactiveAlertShared.js'
import {
  createHouseholdAlertIfNew,
  setHouseholdAlertExplanation,
  listHouseholdAlerts,
  dismissHouseholdAlert,
  resolveStaleHouseholdAlerts,
} from '../repositories/householdProactiveAlerts.js'
import { notifyUser } from './notificationService.js'
import { logger } from '../lib/logger.js'
import { withUserDbContext } from '../config/postgres.js'
import {
  detectHouseholdBudgetRisk,
  detectSharedCashFlowRisk,
  detectUnusualHouseholdSpending,
  detectContributionGap,
  detectHouseholdGoalDelay,
  detectUpcomingBillCollision,
} from '../lib/householdProactiveDetection.js'
import { sumBalanceCents, userBaseCurrency } from './accountTotalsService.js'

class HouseholdAlertNotFoundError extends Error {
  constructor() {
    super('Alert not found')
    this.name = 'HouseholdAlertNotFoundError'
    this.status = 404
  }
}

function currentPeriod(now) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

const MONTHS_BACK_FOR_AVERAGE = 3

async function combinedMemberBalance(members) {
  const balances = []
  for (const m of members) {
    balances.push(await withUserDbContext(m.userId, () => listAccounts(m.userId)))
  }
  const owner = members.find((m) => m.role === 'owner') ?? members[0]
  return (await sumBalanceCents(balances.flat(), await userBaseCurrency(owner.userId))) / 100
}

export async function runProactiveCheckForHousehold(householdId, now = new Date()) {
  const period = currentPeriod(now)
  const [report, goals, categoryAverages, bills, subscriptions, members] = await Promise.all([
    getHouseholdReport(householdId, period),
    listHouseholdGoals(householdId),
    getHouseholdCategoryAverages(householdId, period, MONTHS_BACK_FOR_AVERAGE),
    listHouseholdBills(householdId),
    listHouseholdSubscriptions(householdId),
    listMembers(householdId),
  ])

  const activeBills = bills.filter((b) => b.isActive && !b.paidThisPeriod)
  const activeSubscriptions = subscriptions.filter((s) => s.isActive)
  const obligations = [
    ...activeBills.map((b) => ({ id: `bill:${b.id}`, name: b.name, amount: b.amount, dueDate: nextBillDueDate(b, now) })),
    ...activeSubscriptions
      .filter((s) => s.nextBillingDate)
      .map((s) => ({ id: `subscription:${s.id}`, name: s.name, amount: s.amount, dueDate: s.nextBillingDate })),
  ]

  const combinedBalance = await combinedMemberBalance(members)

  const findings = [
    ...detectHouseholdBudgetRisk(report.budgetPerformance.byCategory, now),
    ...detectSharedCashFlowRisk({ combinedBalance, obligations, now }),
    ...detectUnusualHouseholdSpending(report.householdSpending.byCategory, categoryAverages),
    ...detectContributionGap(report.contributionAnalysis.members),
    ...detectHouseholdGoalDelay(goals, now),
    ...detectUpcomingBillCollision(obligations),
  ]

  const newAlerts = []
  for (const finding of findings) {
    const dedupeKey = `${finding.type}:${finding.subjectId}`
    const alert = await createHouseholdAlertIfNew(householdId, { ...finding, dedupeKey })
    if (!alert) continue 

    const explanation = await explainFinding(finding)
    const finalAlert = explanation ? await setHouseholdAlertExplanation(alert.id, explanation) : alert

    for (const m of members) {
      await withUserDbContext(m.userId, () =>
        notifyUser(m.userId, {
          title: finding.title,
          message: finding.summary,
          type: 'alert',
          iconColor: SEVERITY_ICON_COLOR[finding.severity],
          category: 'family',
          link: '/family-dashboard',
        })
      )
    }
    newAlerts.push(finalAlert)
  }

  const activeDedupeKeys = findings.map((f) => `${f.type}:${f.subjectId}`)
  const resolvedCount = await resolveStaleHouseholdAlerts(householdId, activeDedupeKeys)

  return { checkedAt: now.toISOString(), findingsCount: findings.length, newAlerts, resolvedCount }
}

export async function runProactiveCheckForAllHouseholds(now = new Date()) {
  const result = await runWithLease('proactive-check-households', (renew) =>
    processInBatches({
      fetchPage: listHouseholdIdsPage,
      keyOf: (household) => household.householdId,
      handle: ({ householdId, ownerId }) => withUserDbContext(ownerId, () => runProactiveCheckForHousehold(householdId, now)),
      onError: ({ householdId }, err) =>
        logger.error('household_proactive_check_failed', { householdId, message: err.message, stack: err.stack }),
      renew,
      concurrency: env.PROACTIVE_AGENT_CONCURRENCY,
    })
  )
  if (!result) return null
  const { total, succeeded, failed, aborted } = result
  logger.info('household_proactive_check_run_complete', { householdCount: total, succeeded, failed, aborted })
  return { householdCount: total, succeeded, failed }
}

export async function listProactiveAlertsForHousehold(householdId, status) {
  return listHouseholdAlerts(householdId, { status })
}

export async function dismissHouseholdProactiveAlert(householdId, alertId) {
  const alert = await dismissHouseholdAlert(alertId, householdId)
  if (!alert) throw new HouseholdAlertNotFoundError()
  return alert
}

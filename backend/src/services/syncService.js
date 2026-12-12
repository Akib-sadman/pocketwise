// Everything the phone keeps a copy of, in one reply. The phone used to ask for each list on its own, about thirty
// requests a sync, and download every transaction each time. Each part here is built by the same function its own
// endpoint uses, with the same household role checks, so the shapes match what the phone already reads; transactions
// come as only what changed since the phone's last sync.
import { dbContext, pool } from '../config/postgres.js'
import { logger } from '../lib/logger.js'
import { listAccounts } from '../repositories/accounts.js'
import { getBudgets, getMonthlyBudget, computeTotal } from '../repositories/budgets.js'
import { listNotifications } from '../repositories/notifications.js'
import { listTransactions, listTransactionChanges, clearOldTransactionRemovals } from '../repositories/transactions.js'
import { getBudgetStatus } from './budgetsService.js'
import { listBills } from './billsService.js'
import { getDashboardSummary } from './dashboardService.js'
import { listDebts } from './debtsService.js'
import { listGoals } from './goalsService.js'
import { getGroupBalances } from './groupBalancesService.js'
import { listGroupExpenses } from './groupExpensesService.js'
import { listGroupSettlements } from './groupSettlementsService.js'
import { listGroups } from './groupsService.js'
import { getSplitlySummary } from './groupsSummaryService.js'
import { HouseholdAuthError, requireHouseholdRole } from './householdAuthService.js'
import { getHouseholdActivity } from './householdActivityService.js'
import { listHouseholdBills } from './householdBillsService.js'
import { getContributionSummary } from './householdContributionsService.js'
import { listHouseholdGoals } from './householdGoalsService.js'
import { getHouseholdReport } from './householdReportsService.js'
import { getHouseholdsForUser, listMyInvitations, getHouseholdDetail, listInvitations } from './householdService.js'
import { listHouseholdSubscriptions } from './householdSubscriptionsService.js'
import { listSubscriptions, detectRecurringCharges } from './subscriptionsService.js'

// The same cap as the transaction list the phone asked for before.
export const TRANSACTION_LIMIT = 2000
// A phone away longer than this gets the whole list again; removal notes older than it are no longer needed.
export const CHANGES_KEPT_MS = 2 * 24 * 60 * 60 * 1000
// A write still committing while the last sync read is picked up by the next one: changes are read from a little
// before the cursor. Sending a row twice is harmless; missing one is not.
export const OVERLAP_MS = 2 * 60 * 1000

export async function buildSync(userId, since) {
  const client = dbContext.getStore()
  // Taken before anything is read, so nothing read here is newer than the cursor the phone keeps.
  const { rows } = await pool.query('select now() as now')
  const cursor = new Date(rows[0].now)
  const lists = {}

  // Each part runs on its own savepoint: one that fails (a household the user just left, say) is left out, as its own
  // endpoint would have refused it, and the rest still go.
  async function part(key, read) {
    if (client) await client.query('SAVEPOINT sync_part')
    try {
      const value = await read()
      if (client) await client.query('RELEASE SAVEPOINT sync_part')
      lists[key] = value
      return value
    } catch (err) {
      if (client) {
        await client.query('ROLLBACK TO SAVEPOINT sync_part')
        await client.query('RELEASE SAVEPOINT sync_part')
      }
      if (!(err instanceof HouseholdAuthError) && !(err?.status >= 400 && err?.status < 500)) {
        logger.warn('sync_part_failed', { userId, part: key, message: err?.message })
      }
      return undefined
    }
  }

  await part('/accounts', () => listAccounts(userId))
  await part('/budgets', async () => {
    const budgets = await getBudgets(userId)
    return { budgets, totalBudget: computeTotal(budgets), monthlyBudget: await getMonthlyBudget(userId) }
  })
  await part('/budgets/status', async () => ({ statuses: await getBudgetStatus(userId) }))
  await part('/bills', () => listBills(userId))
  await part('/goals', () => listGoals(userId))
  await part('/subscriptions', () => listSubscriptions(userId))
  await part('/debts', () => listDebts(userId))
  await part('/notifications', () => listNotifications(userId))
  await part('/dashboard/summary', () => getDashboardSummary(userId))
  await part('/subscriptions/detected', () => detectRecurringCharges(userId))
  await part('/groups/summary', () => getSplitlySummary(userId))
  await part('/households/invitations/mine', () => listMyInvitations(userId))

  const groups = (await part('/groups', () => listGroups(userId))) ?? []
  for (const { id } of groups) {
    await part(`/groups/${id}/expenses`, () => listGroupExpenses(userId, id))
    await part(`/groups/${id}/settlements`, () => listGroupSettlements(userId, id))
    await part(`/groups/${id}/balances`, () => getGroupBalances(userId, id))
  }

  const households = (await part('/households', () => getHouseholdsForUser(userId))) ?? []
  for (const { id } of households) {
    const member = (read) => async () => {
      await requireHouseholdRole(userId, id, 'read_only_member')
      return read()
    }
    await part(`/households/${id}`, member(() => getHouseholdDetail(id)))
    await part(`/households/${id}/bills`, member(() => listHouseholdBills(id)))
    await part(`/households/${id}/goals`, member(() => listHouseholdGoals(id)))
    await part(`/households/${id}/subscriptions`, member(() => listHouseholdSubscriptions(id)))
    await part(`/households/${id}/contributions`, member(() => getContributionSummary(id, undefined)))
    await part(`/households/${id}/reports`, member(() => getHouseholdReport(id, undefined)))
    await part(`/households/${id}/activity`, member(() => getHouseholdActivity(id)))
    await part(`/households/${id}/invitations`, async () => {
      await requireHouseholdRole(userId, id, 'admin')
      return listInvitations(id)
    })
  }

  const fresh = since && cursor.getTime() - since.getTime() < CHANGES_KEPT_MS
  let transactions = null
  if (fresh) {
    const changes = await part('transaction-changes', () => listTransactionChanges(userId, new Date(since.getTime() - OVERLAP_MS), TRANSACTION_LIMIT))
    delete lists['transaction-changes']
    if (changes) transactions = { full: false, changed: changes.changed, removed: changes.removed }
  }
  if (!transactions) {
    await part('/spending-open', () => listTransactions(userId, { limit: TRANSACTION_LIMIT }))
    transactions = { full: true }
  }
  await part('cleanup', () => clearOldTransactionRemovals(userId, new Date(cursor.getTime() - CHANGES_KEPT_MS)))
  delete lists.cleanup

  return { cursor: cursor.toISOString(), lists, transactions }
}

import { listGroups } from './groupsService.js'
import { getGroupBalances } from './groupBalancesService.js'
import { listRecentExpensesForGroup } from '../repositories/groupExpenses.js'

const RECENT_SPLITS_LIMIT = 8

export async function getSplitlySummary(userId) {
  const groups = await listGroups(userId)
  const activeGroups = groups.filter((g) => g.isActive)

  let totalOwedToMeCents = 0
  let totalIOweCents = 0
  const pendingSettlements = []
  const recentSplits = []

  for (const group of activeGroups) {
    const myMember = group.members.find((m) => m.userId === userId)
    if (!myMember) continue

    const { balances, settlementPlan } = await getGroupBalances(userId, group.id)
    const myBalance = balances.find((b) => b.groupMemberId === myMember.id)
    if (myBalance) {
      const cents = Math.round(myBalance.net * 100)
      if (cents > 0) totalOwedToMeCents += cents
      else totalIOweCents += -cents
    }

    for (const transfer of settlementPlan) {
      if (transfer.fromMemberId === myMember.id || transfer.toMemberId === myMember.id) {
        pendingSettlements.push({
          groupId: group.id,
          groupName: group.name,
          currency: group.currency,
          youOwe: transfer.fromMemberId === myMember.id,
          otherDisplayName: transfer.fromMemberId === myMember.id ? transfer.toDisplayName : transfer.fromDisplayName,
          amount: transfer.amount,
        })
      }
    }

    const expenses = await listRecentExpensesForGroup(group.id, RECENT_SPLITS_LIMIT)
    for (const expense of expenses) {
      recentSplits.push({ ...expense, groupName: group.name, currency: group.currency })
    }
  }

  recentSplits.sort((a, b) => new Date(b.expenseDate).getTime() - new Date(a.expenseDate).getTime())

  return {
    activeGroupCount: activeGroups.length,
    totalOwedToMe: totalOwedToMeCents / 100,
    totalIOwe: totalIOweCents / 100,
    recentSplits: recentSplits.slice(0, RECENT_SPLITS_LIMIT),
    pendingSettlements,
  }
}

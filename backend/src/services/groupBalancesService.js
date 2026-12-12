import { findGroupById, isGroupMember, listMembersForGroup } from '../repositories/groups.js'
import { listExpensesForGroup, listSharesForExpenses } from '../repositories/groupExpenses.js'
import { listSettlementsForBalances } from '../repositories/groupSettlements.js'
import { computeNetBalances, computeSettlementPlan } from '../lib/settlementCalculator.js'
import { GroupNotFoundError, GroupAuthError } from './groupsService.js'

async function requireGroupMember(userId, groupId) {
  const group = await findGroupById(groupId)
  if (!group) throw new GroupNotFoundError()
  if (group.createdBy === userId) return group
  if (!(await isGroupMember(groupId, userId))) throw new GroupAuthError('Not a member of this group')
  return group
}

export async function getGroupBalances(userId, groupId) {
  await requireGroupMember(userId, groupId)

  const members = await listMembersForGroup(groupId)
  const expenses = await listExpensesForGroup(groupId)
  const [shares, settlements] = await Promise.all([
    listSharesForExpenses(expenses.map((e) => e.id)),
    listSettlementsForBalances(groupId),
  ])

  const expenseInputs = expenses.map((e) => ({ paidBy: e.paidBy, amountCents: Math.round(e.amount * 100) }))
  const shareInputs = shares.map((s) => ({ groupMemberId: s.groupMemberId, shareCents: Math.round(s.amount * 100) }))
  const settlementInputs = settlements.map((s) => ({
    fromMemberId: s.fromMemberId,
    toMemberId: s.toMemberId,
    amountCents: Math.round(s.amount * 100),
  }))

  const rawBalances = computeNetBalances(expenseInputs, shareInputs, settlementInputs)
  const memberById = new Map(members.map((m) => [m.id, m]))
  const nameFor = (memberId) => memberById.get(memberId)?.displayName ?? 'Unknown'

  const balances = rawBalances.map((b) => ({
    groupMemberId: b.groupMemberId,
    displayName: nameFor(b.groupMemberId),
    isActive: memberById.get(b.groupMemberId)?.isActive ?? false,
    net: b.netCents / 100,
  }))

  const settlementPlan = computeSettlementPlan(rawBalances).map((t) => ({
    fromMemberId: t.fromMemberId,
    fromDisplayName: nameFor(t.fromMemberId),
    toMemberId: t.toMemberId,
    toDisplayName: nameFor(t.toMemberId),
    amount: t.amountCents / 100,
  }))

  return { balances, settlementPlan }
}

import { createShareLink, revokeShareLink, resolveShareLink } from '../repositories/groupMemberShareLinks.js'
import { findGroupById, findMemberById, listMembersForGroup } from '../repositories/groups.js'
import { listExpensesForGroup, listSharesForExpenses } from '../repositories/groupExpenses.js'
import { listSettlementsForBalances } from '../repositories/groupSettlements.js'
import { computeNetBalances, computeSettlementPlan } from '../lib/settlementCalculator.js'
import { insertAuditEvent } from '../repositories/auditLog.js'
import { env } from '../config/env.js'
import { withUserDbContext } from '../config/postgres.js'
import { GroupNotFoundError, GroupAuthError, GroupMemberNotFoundError } from './groupsService.js'

async function requireCreatorAndMember(userId, groupId, memberId) {
  const group = await findGroupById(groupId)
  if (!group) throw new GroupNotFoundError()
  if (group.createdBy !== userId) throw new GroupAuthError('Only the group creator can do this')
  const member = await findMemberById(memberId)
  if (!member || member.groupId !== groupId) throw new GroupMemberNotFoundError()
  return { group, member }
}

export async function generateMemberShareLink(userId, groupId, memberId) {
  const { group, member } = await requireCreatorAndMember(userId, groupId, memberId)
  const link = await createShareLink(groupId, memberId, userId)
  await insertAuditEvent(userId, 'splitly.share_link_created', {
    targetType: 'group_member',
    targetId: memberId,
    metadata: { groupId },
  })
  return {
    url: `${env.APP_URL}/splitly/view/${link.rawToken}`,
    expiresAt: link.expiresAt,
    memberName: member.displayName,
    groupName: group.name,
  }
}

export async function revokeMemberShareLink(userId, groupId, memberId) {
  await requireCreatorAndMember(userId, groupId, memberId)
  await revokeShareLink(memberId)
  await insertAuditEvent(userId, 'splitly.share_link_revoked', {
    targetType: 'group_member',
    targetId: memberId,
    metadata: { groupId },
  })
}

export async function getPublicShareView(rawToken) {
  const link = await resolveShareLink(rawToken)
  if (!link) return null
  return withUserDbContext(link.createdBy, () => buildShareView(link))
}

async function buildShareView(link) {
  const group = await findGroupById(link.groupId)
  const members = await listMembersForGroup(link.groupId)
  const member = members.find((m) => m.id === link.groupMemberId)
  if (!group || !member || !member.isActive) return null

  const expenses = await listExpensesForGroup(link.groupId)
  const [shares, settlements] = await Promise.all([
    listSharesForExpenses(expenses.map((e) => e.id)),
    listSettlementsForBalances(link.groupId),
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
  const nameFor = (id) => memberById.get(id)?.displayName ?? 'Unknown'

  const netBalance = (rawBalances.find((b) => b.groupMemberId === member.id)?.netCents ?? 0) / 100

  const settlementPlan = computeSettlementPlan(rawBalances)
    .filter((t) => t.fromMemberId === member.id || t.toMemberId === member.id)
    .map((t) => ({
      counterpartyName: t.fromMemberId === member.id ? nameFor(t.toMemberId) : nameFor(t.fromMemberId),
      amount: t.amountCents / 100,
      youOwe: t.fromMemberId === member.id,
    }))

  const myShareByExpense = new Map(shares.filter((s) => s.groupMemberId === member.id).map((s) => [s.groupExpenseId, s.amount]))
  const myExpenses = expenses
    .filter((e) => myShareByExpense.has(e.id))
    .map((e) => ({
      id: e.id,
      description: e.description,
      expenseDate: e.expenseDate,
      paidByName: nameFor(e.paidBy),
      yourShare: myShareByExpense.get(e.id),
      totalAmount: e.amount,
    }))

  return {
    groupName: group.name,
    currency: group.currency,
    memberName: member.displayName,
    netBalance,
    settlementPlan,
    expenses: myExpenses,
  }
}

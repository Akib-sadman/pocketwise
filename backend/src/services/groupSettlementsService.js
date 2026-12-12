import { findGroupById, isGroupMember, listMembersForGroup } from '../repositories/groups.js'
import {
  createGroupSettlement as createGroupSettlementRepo,
  listSettlementsForGroup,
  findGroupSettlementById,
  deleteGroupSettlement as deleteGroupSettlementRepo,
} from '../repositories/groupSettlements.js'
import { GroupNotFoundError, GroupAuthError } from './groupsService.js'
import { InvalidMemberError } from './groupExpensesService.js'

class GroupSettlementNotFoundError extends Error {
  constructor() {
    super('Settlement not found')
    this.name = 'GroupSettlementNotFoundError'
    this.status = 404
  }
}

async function requireGroupMember(userId, groupId) {
  const group = await findGroupById(groupId)
  if (!group) throw new GroupNotFoundError()
  if (group.createdBy === userId) return group
  if (!(await isGroupMember(groupId, userId))) throw new GroupAuthError('Not a member of this group')
  return group
}

export async function createGroupSettlement(userId, groupId, data) {
  await requireGroupMember(userId, groupId)
  const members = await listMembersForGroup(groupId)
  const activeMemberIds = new Set(members.filter((m) => m.isActive).map((m) => m.id))

  if (!activeMemberIds.has(data.fromMemberId)) throw new InvalidMemberError('fromMemberId must be an active member of this group')
  if (!activeMemberIds.has(data.toMemberId)) throw new InvalidMemberError('toMemberId must be an active member of this group')

  return createGroupSettlementRepo(groupId, userId, {
    fromMemberId: data.fromMemberId,
    toMemberId: data.toMemberId,
    amountCents: Math.round(data.amount * 100),
    note: data.note,
    settledAt: data.settledAt,
  })
}

export async function listGroupSettlements(userId, groupId) {
  await requireGroupMember(userId, groupId)
  return listSettlementsForGroup(groupId)
}

async function getSettlementScopedToGroup(groupId, settlementId) {
  const settlement = await findGroupSettlementById(settlementId)
  if (!settlement || settlement.groupId !== groupId) throw new GroupSettlementNotFoundError()
  return settlement
}

export async function deleteGroupSettlement(userId, groupId, settlementId) {
  const group = await requireGroupMember(userId, groupId)
  const settlement = await getSettlementScopedToGroup(groupId, settlementId)
  if (settlement.createdBy !== userId && group.createdBy !== userId) {
    throw new GroupAuthError('Only the person who recorded this settlement, or the group creator, can remove it')
  }
  return deleteGroupSettlementRepo(settlementId)
}

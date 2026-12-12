import {
  createGroup as createGroupRepo,
  findGroupById,
  listGroupsForUser,
  isGroupMember,
  updateGroup as updateGroupRepo,
  deleteGroup as deleteGroupRepo,
  listMembersForGroup,
  findMemberById,
  addMember as addMemberRepo,
  updateMemberDisplayName,
  deactivateMember,
  findMemberByUser,
  reactivateMember,
} from '../repositories/groups.js'
import { findProfileById, findProfileByEmail } from '../repositories/profiles.js'
import { revokeShareLink } from '../repositories/groupMemberShareLinks.js'

export class GroupNotFoundError extends Error {
  constructor() {
    super('Group not found')
    this.name = 'GroupNotFoundError'
    this.status = 404
  }
}

export class GroupAuthError extends Error {
  constructor(message) {
    super(message)
    this.name = 'GroupAuthError'
    this.status = 403
  }
}

export class GroupMemberNotFoundError extends Error {
  constructor() {
    super('Group member not found')
    this.name = 'GroupMemberNotFoundError'
    this.status = 404
  }
}

class UserNotFoundError extends Error {
  constructor() {
    super('No account found with that email')
    this.name = 'UserNotFoundError'
    this.status = 400
  }
}

class MemberAlreadyExistsError extends Error {
  constructor() {
    super('That account is already a member of this group')
    this.name = 'MemberAlreadyExistsError'
    this.status = 400
  }
}

class CannotRemoveCreatorError extends Error {
  constructor() {
    super('The group creator cannot be removed - delete the group instead')
    this.name = 'CannotRemoveCreatorError'
    this.status = 400
  }
}

async function requireGroup(groupId) {
  const group = await findGroupById(groupId)
  if (!group) throw new GroupNotFoundError()
  return group
}

async function requireGroupMember(userId, groupId) {
  const group = await requireGroup(groupId)
  if (group.createdBy === userId) return group
  if (!(await isGroupMember(groupId, userId))) throw new GroupAuthError('Not a member of this group')
  return group
}

async function requireGroupCreator(userId, groupId) {
  const group = await requireGroup(groupId)
  if (group.createdBy !== userId) throw new GroupAuthError('Only the group creator can do this')
  return group
}

export async function createGroup(userId, data) {
  const group = await createGroupRepo(userId, data)
  const creatorProfile = await findProfileById(userId)
  await addMemberRepo(group.id, { userId, displayName: creatorProfile.name })
  return group
}

export async function listGroups(userId) {
  const groups = await listGroupsForUser(userId)
  const withMembers = await Promise.all(
    groups.map(async (group) => ({
      ...group,
      members: await listMembersForGroup(group.id),
    }))
  )
  return withMembers
}

export async function getGroup(userId, groupId) {
  const group = await requireGroupMember(userId, groupId)
  return { ...group, members: await listMembersForGroup(groupId) }
}

export async function updateGroup(userId, groupId, data) {
  await requireGroupCreator(userId, groupId)
  return updateGroupRepo(groupId, data)
}

export async function deleteGroup(userId, groupId) {
  await requireGroupCreator(userId, groupId)
  return deleteGroupRepo(groupId)
}

export async function addGroupMember(userId, groupId, { displayName, email }) {
  await requireGroupCreator(userId, groupId)

  if (email) {
    const profile = await findProfileByEmail(email)
    if (!profile) throw new UserNotFoundError()
    const existing = await isGroupMember(groupId, profile.id)
    if (existing) throw new MemberAlreadyExistsError()
    // A removed member keeps their row (expenses and balances point at it), so adding them again brings it back.
    const removed = await findMemberByUser(groupId, profile.id)
    if (removed) return reactivateMember(removed.id, displayName || removed.displayName)
    return addMemberRepo(groupId, { userId: profile.id, displayName: displayName || profile.name })
  }

  return addMemberRepo(groupId, { userId: null, displayName })
}

async function getMemberScopedToGroup(groupId, memberId) {
  const member = await findMemberById(memberId)
  if (!member || member.groupId !== groupId) throw new GroupMemberNotFoundError()
  return member
}

export async function renameGroupMember(userId, groupId, memberId, displayName) {
  await requireGroupCreator(userId, groupId)
  await getMemberScopedToGroup(groupId, memberId)
  return updateMemberDisplayName(memberId, displayName)
}

export async function removeGroupMember(userId, groupId, memberId) {
  const group = await requireGroupCreator(userId, groupId)
  const member = await getMemberScopedToGroup(groupId, memberId)
  if (member.userId === group.createdBy) throw new CannotRemoveCreatorError()
  await revokeShareLink(memberId)
  return deactivateMember(memberId)
}

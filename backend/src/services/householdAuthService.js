import { findMembership } from '../repositories/households.js'

const RANK = {
  owner: 4,
  admin: 3,
  adult_member: 2,
  limited_member: 1,
  read_only_member: 0,
}

export class HouseholdAuthError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export async function requireHouseholdRole(userId, householdId, minRole) {
  const membership = await findMembership(householdId, userId)
  if (!membership) throw new HouseholdAuthError('Not a member of this household', 403)
  if (RANK[membership.role] < RANK[minRole]) {
    throw new HouseholdAuthError('Insufficient household role', 403)
  }
  return membership
}

export function canWriteSharedData(role) {
  return RANK[role] > RANK.read_only_member
}

export function canEditOthersSharedItems(role) {
  return RANK[role] >= RANK.adult_member
}

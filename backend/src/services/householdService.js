import {
  createHousehold,
  findHouseholdById,
  listHouseholdsForUser,
  updateHouseholdName,
  deleteHousehold as deleteHouseholdRepo,
  findMembership,
  listMembers,
  addMember,
  updateMemberRole as updateMemberRoleRepo,
  removeMember as removeMemberRepo,
  createInvitation,
  findInvitationById,
  listPendingInvitationsForHousehold,
  listPendingInvitationsForEmail,
  setInvitationStatusIfPending,
  revokeInvitation as revokeInvitationRepo,
  revokePendingInvitationsBy,
} from '../repositories/households.js'
import { findProfileByEmail, findProfileById } from '../repositories/profiles.js'
import { notifyUser } from './notificationService.js'
import { HouseholdAuthError } from './householdAuthService.js'
import { withUserDbContext } from '../config/postgres.js'

export async function createHouseholdForUser(userId, name) {
  return createHousehold(name, userId)
}

export async function getHouseholdsForUser(userId) {
  return listHouseholdsForUser(userId)
}

export async function listMyInvitations(userId) {
  const profile = await findProfileById(userId)
  if (!profile) return []
  return listPendingInvitationsForEmail(profile.email)
}

export async function getHouseholdDetail(householdId) {
  const [household, members] = await Promise.all([findHouseholdById(householdId), listMembers(householdId)])
  return { household, members }
}

export async function renameHousehold(householdId, name) {
  return updateHouseholdName(householdId, name)
}

export async function deleteHouseholdById(householdId) {
  return deleteHouseholdRepo(householdId)
}

export async function inviteMember(householdId, inviterId, email, role) {
  const existingProfile = await findProfileByEmail(email)
  if (existingProfile) {
    const existingMembership = await findMembership(householdId, existingProfile.id)
    if (existingMembership) {
      throw new HouseholdAuthError('This person is already a member - use the role-change endpoint instead', 400)
    }
  }

  const invitation = await createInvitation(householdId, email, inviterId, role)

  if (existingProfile) {
    const household = await findHouseholdById(householdId)
    const inviter = await findProfileById(inviterId)
    await withUserDbContext(existingProfile.id, () =>
      notifyUser(existingProfile.id, {
        title: 'Household invitation',
        message: `${inviter?.name || 'Someone'} invited you to join "${household?.name}" as ${role.replace('_', ' ')}`,
        type: 'info',
        iconColor: 'text-primary',
        category: 'family',
        link: '/family-dashboard',
      })
    ).catch(() => {
    })
  }

  return invitation
}

export async function listInvitations(householdId) {
  return listPendingInvitationsForHousehold(householdId)
}

export async function revokeInvitation(householdId, invitationId) {
  return revokeInvitationRepo(householdId, invitationId)
}

const INVITATION_TTL_DAYS = 14

async function respondToInvitation(invitationId, userId, accept) {
  const invitation = await findInvitationById(invitationId)
  if (!invitation) throw new HouseholdAuthError('Invitation not found', 404)

  const profile = await findProfileById(userId)
  if (!profile || profile.email !== invitation.invited_email) {
    throw new HouseholdAuthError('Invitation not found', 404)
  }

  if (accept) {
    // An address is only proven to belong to this account once it is verified; otherwise whoever registered
    // an invited address first could accept in the real owner's place.
    if (!profile.email_verified) throw new HouseholdAuthError('Verify your email address to accept this invitation', 403)
    if (Date.now() - new Date(invitation.created_at).getTime() > INVITATION_TTL_DAYS * 86_400_000) {
      throw new HouseholdAuthError('This invitation has expired', 400)
    }
  }

  const updated = await setInvitationStatusIfPending(invitationId, accept ? 'accepted' : 'declined')
  if (!updated) throw new HouseholdAuthError('Invitation is no longer available', 400)

  if (accept) {
    const existingMembership = await findMembership(invitation.household_id, userId)
    if (existingMembership) {
      await updateMemberRoleRepo(invitation.household_id, userId, invitation.role)
    } else {
      await addMember(invitation.household_id, userId, invitation.role)
    }
  }

  return updated
}

export const acceptInvitation = (invitationId, userId) => respondToInvitation(invitationId, userId, true)
export const declineInvitation = (invitationId, userId) => respondToInvitation(invitationId, userId, false)

export async function changeMemberRole(householdId, targetUserId, newRole) {
  const target = await findMembership(householdId, targetUserId)
  if (!target) throw new HouseholdAuthError('Member not found', 404)
  if (target.role === 'owner') throw new HouseholdAuthError('Cannot change the owner\'s role', 400)
  return updateMemberRoleRepo(householdId, targetUserId, newRole)
}

export async function removeMember(householdId, targetUserId) {
  const target = await findMembership(householdId, targetUserId)
  if (!target) throw new HouseholdAuthError('Member not found', 404)
  if (target.role === 'owner') {
    throw new HouseholdAuthError('The owner cannot be removed - delete the household instead', 400)
  }
  const removed = await removeMemberRepo(householdId, targetUserId)
  // Whoever is removed must not keep the power to bring people in through invitations they already sent.
  await revokePendingInvitationsBy(householdId, targetUserId)
  return removed
}

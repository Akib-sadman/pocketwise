import {
  listTargetsForHousehold,
  setTarget,
  listContributionsForPeriod,
  sumContributionsByUserForPeriod,
  recordContribution,
  findContributionById,
  deleteContribution,
} from '../repositories/householdContributions.js'
import { listMembers, findMembership } from '../repositories/households.js'
import { HouseholdAuthError, canEditOthersSharedItems } from './householdAuthService.js'

function currentPeriod() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

function normalizePeriod(period) {
  return period || currentPeriod()
}

async function assertIsMember(householdId, userId) {
  const membership = await findMembership(householdId, userId)
  if (!membership) throw new HouseholdAuthError('That user is not a member of this household', 400)
}

export async function setContributionTarget(householdId, targetUserId, amount) {
  await assertIsMember(householdId, targetUserId)
  return setTarget(householdId, targetUserId, amount)
}

export async function getContributionSummary(householdId, period) {
  const targetPeriod = normalizePeriod(period)
  const [members, targets, contributions, actualCentsByUser] = await Promise.all([
    listMembers(householdId),
    listTargetsForHousehold(householdId),
    listContributionsForPeriod(householdId, targetPeriod),
    sumContributionsByUserForPeriod(householdId, targetPeriod),
  ])

  const targetByUser = Object.fromEntries(targets.map((t) => [t.userId, t.amount]))

  let householdTargetCents = 0
  let householdActualCents = 0

  const memberSummaries = members.map((member) => {
    const target = targetByUser[member.userId] || 0
    const targetCents = Math.round(target * 100)
    const actualCents = actualCentsByUser[member.userId] || 0
    const actual = actualCents / 100
    householdTargetCents += targetCents
    householdActualCents += actualCents
    return {
      userId: member.userId,
      name: member.name,
      email: member.email,
      avatar: member.avatar,
      role: member.role,
      target,
      actual,
      remaining: Math.max(0, (targetCents - actualCents) / 100),
      percentComplete: targetCents > 0 ? Math.min(100, Math.round((actualCents / targetCents) * 100)) : 0,
      contributions: contributions.filter((c) => c.userId === member.userId),
    }
  })

  return {
    period: targetPeriod,
    members: memberSummaries,
    householdTarget: householdTargetCents / 100,
    householdActual: householdActualCents / 100,
  }
}

export async function recordHouseholdContribution(householdId, actingUserId, actingRole, { userId, amount, period, note }) {
  const targetUserId = userId || actingUserId
  if (targetUserId !== actingUserId && !canEditOthersSharedItems(actingRole)) {
    throw new HouseholdAuthError('Only an adult member or above can record a contribution for someone else', 403)
  }
  await assertIsMember(householdId, targetUserId)
  return recordContribution(householdId, targetUserId, actingUserId, amount, normalizePeriod(period), note)
}

export async function removeHouseholdContribution(householdId, contributionId, requesterId, requesterRole) {
  const contribution = await findContributionById(contributionId)
  if (!contribution || contribution.householdId !== householdId) {
    throw new HouseholdAuthError('Contribution not found', 404)
  }
  if (contribution.recordedBy !== requesterId && !canEditOthersSharedItems(requesterRole)) {
    throw new HouseholdAuthError('Only an adult member or above can remove a contribution recorded by someone else', 403)
  }
  return deleteContribution(contributionId)
}

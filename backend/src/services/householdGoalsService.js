import {
  createGoal,
  findGoalById,
  listGoalsForHousehold,
  updateGoal as updateGoalRepo,
  deleteGoal as deleteGoalRepo,
  listContributionsForGoals,
  sumContributionsForGoals,
  addContribution,
  findContributionById,
  deleteContribution,
} from '../repositories/householdGoals.js'
import { HouseholdAuthError, canEditOthersSharedItems } from './householdAuthService.js'
import { listMembers } from '../repositories/households.js'
import { crossedMilestones } from '../lib/goalMilestones.js'
import { notifyUser } from './notificationService.js'
import { logger } from '../lib/logger.js'
import { withUserDbContext, withDetachedUserDbContext } from '../config/postgres.js'

async function getGoalScopedToHousehold(householdId, goalId) {
  const goal = await findGoalById(goalId)
  if (!goal || goal.householdId !== householdId) {
    throw new HouseholdAuthError('Goal not found', 404)
  }
  return goal
}

export async function createHouseholdGoal(householdId, userId, data) {
  return createGoal(householdId, userId, data)
}

export async function listHouseholdGoals(householdId) {
  const goals = await listGoalsForHousehold(householdId)
  const goalIds = goals.map((g) => g.id)
  const [contributions, savedCentsByGoal] = await Promise.all([
    listContributionsForGoals(goalIds),
    sumContributionsForGoals(goalIds),
  ])

  return goals.map((goal) => {
    const goalContributions = contributions.filter((c) => c.goalId === goal.id)
    const savedCents = savedCentsByGoal[goal.id] || 0
    const targetCents = Math.round(goal.targetAmount * 100)
    const savedAmount = savedCents / 100
    const isAchieved = savedCents >= targetCents
    const percentComplete = targetCents > 0
      ? (isAchieved ? 100 : Math.min(99, Math.round((savedCents / targetCents) * 100)))
      : 0
    return {
      ...goal,
      savedAmount,
      percentComplete,
      isAchieved,
      contributions: goalContributions,
    }
  })
}

export async function updateHouseholdGoal(householdId, goalId, data) {
  await getGoalScopedToHousehold(householdId, goalId)
  return updateGoalRepo(goalId, data)
}

export async function deleteHouseholdGoal(householdId, goalId) {
  await getGoalScopedToHousehold(householdId, goalId)
  return deleteGoalRepo(goalId)
}

export async function addHouseholdGoalContribution(householdId, goalId, userId, { amount, note }) {
  const goal = await getGoalScopedToHousehold(householdId, goalId)
  const targetCents = Math.round(goal.targetAmount * 100)
  const savedCentsBefore = (await sumContributionsForGoals([goalId]))[goalId] || 0

  const contribution = await addContribution(goalId, userId, amount, note)

  withDetachedUserDbContext(userId, async () => {
    try {
      const savedCentsAfter = savedCentsBefore + Math.round(amount * 100)
      const percentBefore = targetCents > 0 ? Math.min(100, Math.floor((savedCentsBefore * 100) / targetCents)) : 0
      const percentAfter = targetCents > 0 ? Math.min(100, Math.floor((savedCentsAfter * 100) / targetCents)) : 0
      const milestones = crossedMilestones(percentBefore, percentAfter)
      if (milestones.length === 0) return

      const members = await listMembers(householdId)
      for (const milestone of milestones) {
        const isComplete = milestone === 100
        for (const m of members) {
          await withUserDbContext(m.userId, () =>
            notifyUser(m.userId, {
              title: isComplete ? `Goal reached: "${goal.name}"` : `"${goal.name}" is ${milestone}% funded`,
              message: isComplete ? `Your household fully funded "${goal.name}"!` : `Your household reached ${milestone}% of the "${goal.name}" goal.`,
              type: 'achievement',
              iconColor: 'text-green-500',
              category: 'family',
              link: '/family-dashboard',
            })
          )
        }
      }
    } catch (err) {
      logger.warn('household_goal_milestone_notification_failed', { householdId, goalId, message: err.message })
    }
  }).catch((err) => {
    logger.warn('household_goal_milestone_context_failed', { householdId, goalId, message: err.message })
  })

  return contribution
}

export async function removeHouseholdGoalContribution(householdId, goalId, contributionId, requesterId, requesterRole) {
  await getGoalScopedToHousehold(householdId, goalId)
  const contribution = await findContributionById(contributionId)
  if (!contribution || contribution.goalId !== goalId) {
    throw new HouseholdAuthError('Contribution not found', 404)
  }
  if (contribution.contributedBy !== requesterId && !canEditOthersSharedItems(requesterRole)) {
    throw new HouseholdAuthError('Only an adult member or above can remove another member\'s contribution', 403)
  }
  return deleteContribution(contributionId)
}

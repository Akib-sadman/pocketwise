import {
  createGoal as createGoalRepo,
  findGoalById,
  listGoalsForUser,
  updateGoal as updateGoalRepo,
  deleteGoal as deleteGoalRepo,
  listContributionsForGoals,
  sumContributionsForGoals,
  addContribution,
  findContributionById,
  deleteContribution,
} from '../repositories/goals.js'
import { crossedMilestones } from '../lib/goalMilestones.js'
import { notifyUser } from './notificationService.js'
import { logger } from '../lib/logger.js'
import { withDetachedUserDbContext } from '../config/postgres.js'

class GoalNotFoundError extends Error {
  constructor() {
    super('Goal not found')
    this.name = 'GoalNotFoundError'
    this.status = 404
  }
}

class GoalFieldMismatchError extends Error {
  constructor(message) {
    super(message)
    this.name = 'GoalFieldMismatchError'
    this.status = 400
  }
}

class GoalContributionNotFoundError extends Error {
  constructor() {
    super('Contribution not found')
    this.name = 'GoalContributionNotFoundError'
    this.status = 404
  }
}

function todayString(now) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-${day}`
}

function daysBetween(fromDateStr, toDateStr) {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number)
  const [ty, tm, td] = toDateStr.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

function clampDay(year, month, day) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return Math.min(day, daysInMonth)
}

function currentCycleDate(day, now) {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth() + 1
  const clamped = clampDay(year, month, day)
  return `${year}-${String(month).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`
}

function monthStartUTC(now) {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
}

async function getGoalScopedToUser(userId, goalId) {
  const goal = await findGoalById(goalId)
  if (!goal || goal.userId !== userId) throw new GoalNotFoundError()
  return goal
}

export async function createGoal(userId, data) {
  return createGoalRepo(userId, data)
}

export async function listGoals(userId, now = new Date()) {
  const goals = await listGoalsForUser(userId)
  const goalIds = goals.map((g) => g.id)
  const [contributions, savedCentsByGoal] = await Promise.all([
    listContributionsForGoals(goalIds),
    sumContributionsForGoals(goalIds),
  ])
  const cycleStart = monthStartUTC(now)

  return goals.map((goal) => {
    const goalContributions = contributions.filter((c) => c.goalId === goal.id)
    const savedCents = savedCentsByGoal[goal.id] || 0
    const targetCents = Math.round(goal.targetAmount * 100)
    const savedAmount = savedCents / 100
    const isAchieved = savedCents >= targetCents
    const percentComplete = targetCents > 0
      ? (isAchieved ? 100 : Math.min(99, Math.round((savedCents / targetCents) * 100)))
      : 0
    const remaining = Math.max(0, targetCents - savedCents) / 100

    const hasSchedule = goal.scheduleAmount != null && goal.scheduleDay != null
    let schedule = null
    if (hasSchedule) {
      const nextContributionDate = currentCycleDate(goal.scheduleDay, now)
      const contributedThisCycle = goalContributions.some((c) => new Date(c.contributedAt).getTime() >= cycleStart)
      const daysUntilNext = daysBetween(todayString(now), nextContributionDate)
      const remainingCents = Math.max(0, targetCents - savedCents)
      const scheduleAmountCents = Math.round(goal.scheduleAmount * 100)
      const active = goal.isActive && !isAchieved
      schedule = {
        amount: goal.scheduleAmount,
        day: goal.scheduleDay,
        nextContributionDate,
        contributedThisCycle,
        contributionsRemaining: remainingCents > 0 ? Math.ceil(remainingCents / scheduleAmountCents) : 0,
        isOverdue: active && !contributedThisCycle && daysUntilNext < 0,
        isDueSoon: active && !contributedThisCycle && daysUntilNext >= 0 && daysUntilNext <= 7,
      }
    }

    return {
      ...goal,
      savedAmount,
      remaining,
      percentComplete,
      isAchieved,
      schedule,
      contributions: goalContributions,
    }
  })
}

export async function updateGoal(userId, goalId, data) {
  const goal = await getGoalScopedToUser(userId, goalId)
  const nextScheduleAmount = Object.prototype.hasOwnProperty.call(data, 'scheduleAmount') ? data.scheduleAmount : goal.scheduleAmount ?? null
  const nextScheduleDay = Object.prototype.hasOwnProperty.call(data, 'scheduleDay') ? data.scheduleDay : goal.scheduleDay ?? null
  if ((nextScheduleAmount == null) !== (nextScheduleDay == null)) {
    throw new GoalFieldMismatchError('scheduleAmount and scheduleDay must be set or cleared together')
  }
  return updateGoalRepo(goalId, data)
}

export async function deleteGoal(userId, goalId) {
  await getGoalScopedToUser(userId, goalId)
  return deleteGoalRepo(goalId)
}

export async function addGoalContribution(userId, goalId, { amount, note }) {
  const goal = await getGoalScopedToUser(userId, goalId)
  const targetCents = Math.round(goal.targetAmount * 100)
  const savedCentsBefore = (await sumContributionsForGoals([goalId]))[goalId] || 0

  const contribution = await addContribution(goalId, amount, note)

  withDetachedUserDbContext(userId, async () => {
    try {
      const savedCentsAfter = savedCentsBefore + Math.round(amount * 100)
      // Whole percent reached, rounded down: 99.5% funded is not "100% funded". Integer cents avoid float drift.
      const percentBefore = targetCents > 0 ? Math.min(100, Math.floor((savedCentsBefore * 100) / targetCents)) : 0
      const percentAfter = targetCents > 0 ? Math.min(100, Math.floor((savedCentsAfter * 100) / targetCents)) : 0
      for (const milestone of crossedMilestones(percentBefore, percentAfter)) {
        const isComplete = milestone === 100
        await notifyUser(userId, {
          title: isComplete ? `Goal reached: "${goal.name}"` : `"${goal.name}" is ${milestone}% funded`,
          message: isComplete ? `You've fully funded "${goal.name}"!` : `You've reached ${milestone}% of your "${goal.name}" goal.`,
          type: 'achievement',
          iconColor: 'text-green-500',
          category: 'financial',
          link: '/planning?tab=goals',
        })
      }
    } catch (err) {
      logger.warn('goal_milestone_notification_failed', { userId, goalId, message: err.message })
    }
  }).catch((err) => {
    logger.warn('goal_milestone_context_failed', { userId, goalId, message: err.message })
  })

  return contribution
}

export async function removeGoalContribution(userId, goalId, contributionId) {
  await getGoalScopedToUser(userId, goalId)
  const contribution = await findContributionById(contributionId)
  if (!contribution || contribution.goalId !== goalId) throw new GoalContributionNotFoundError()
  return deleteContribution(contributionId)
}

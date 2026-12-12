import { getHouseholdReport } from './householdReportsService.js'
import { listHouseholdGoals } from './householdGoalsService.js'
import { getHouseholdCategoryAverages } from '../repositories/transactions.js'

const BUDGET_NEARING_THRESHOLD = 0.8
const UNUSUAL_SPENDING_MULTIPLIER = 1.5
const GOAL_BEHIND_TOLERANCE_PERCENT = 15
const MONTHS_BACK_FOR_AVERAGE = 3

function currentPeriod() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

function parseDateOnlyUTC(dateString) {
  const [year, month, day] = dateString.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

export async function computeHouseholdInsights(householdId, period) {
  const targetPeriod = period || currentPeriod()
  const [report, goals, categoryAverages] = await Promise.all([
    getHouseholdReport(householdId, targetPeriod),
    listHouseholdGoals(householdId),
    getHouseholdCategoryAverages(householdId, targetPeriod, MONTHS_BACK_FOR_AVERAGE),
  ])

  const insights = []

  for (const cat of report.budgetPerformance.byCategory) {
    if (cat.budget <= 0) continue
    if (cat.spent > cat.budget) {
      insights.push({ type: 'alert', category: cat.category, message: `${cat.category} has exceeded its shared budget`, iconColor: 'text-red-500' })
    } else if (cat.spent > cat.budget * BUDGET_NEARING_THRESHOLD) {
      insights.push({ type: 'suggestion', category: cat.category, message: `${cat.category} is nearing its shared budget (${cat.percentComplete}% used)`, iconColor: 'text-orange-500' })
    }
  }

  if (report.billBurden.unpaidCount > 0) {
    insights.push({
      type: 'alert',
      message: `${report.billBurden.unpaidCount} recurring bill${report.billBurden.unpaidCount === 1 ? '' : 's'}/subscription${report.billBurden.unpaidCount === 1 ? '' : 's'} still unpaid this cycle`,
      iconColor: 'text-red-500',
    })
  }

  for (const cat of report.householdSpending.byCategory) {
    const average = categoryAverages[cat.category]
    if (average && average > 0 && cat.amount > average * UNUSUAL_SPENDING_MULTIPLIER) {
      insights.push({ type: 'alert', category: cat.category, message: `${cat.category} spending is unusually high this month compared to recent months`, iconColor: 'text-orange-500' })
    }
  }

  const now = Date.now()
  for (const goal of goals) {
    if (!goal.isActive || goal.isAchieved || !goal.targetDate) continue
    const createdMs = new Date(goal.createdAt).getTime()
    const targetMs = parseDateOnlyUTC(goal.targetDate)
    const totalMs = targetMs - createdMs
    if (totalMs <= 0) continue
    const timeElapsedPercent = Math.min(100, Math.max(0, ((now - createdMs) / totalMs) * 100))
    if (timeElapsedPercent - goal.percentComplete > GOAL_BEHIND_TOLERANCE_PERCENT) {
      insights.push({ type: 'suggestion', goalId: goal.id, message: `"${goal.name}" is falling behind schedule (${goal.percentComplete}% saved, ${Math.round(timeElapsedPercent)}% of the way to its target date)`, iconColor: 'text-orange-500' })
    }
  }

  for (const member of report.contributionAnalysis.members) {
    if (member.target > 0 && member.actual === 0) {
      insights.push({ type: 'alert', userId: member.userId, message: `${member.name || 'A member'} hasn't recorded a contribution yet this month`, iconColor: 'text-red-500' })
    }
  }

  if (insights.length === 0) {
    insights.push({ type: 'pattern', message: 'Everything looks steady for the household this month', iconColor: 'text-blue-500' })
  }

  return {
    period: targetPeriod,
    insights: insights.map((insight, index) => ({ id: `${targetPeriod}-${index}`, ...insight })),
  }
}

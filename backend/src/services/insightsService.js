import { listTransactionsSince, effectiveSpendAmount, getPersonalCategoryAverages } from '../repositories/transactions.js'
import { getBudgets } from '../repositories/budgets.js'
import { getAllUpcomingBillsForUser } from './dashboardService.js'

const UNUSUAL_SPENDING_MULTIPLIER = 1.5

function currentMonthStartUTC() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

function currentPeriod() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

export async function computeInsights(userId) {
  const [currentMonthExpenses, budgets, categoryAverages, upcomingBills] = await Promise.all([
    listTransactionsSince(userId, currentMonthStartUTC()),
    getBudgets(userId),
    getPersonalCategoryAverages(userId, currentPeriod()),
    getAllUpcomingBillsForUser(userId),
  ])

  const insights = []

  // Budgets are monthly, so they are compared with this calendar month (the same window as Budget Status).
  const sumCentsByCategory = (transactions) => {
    const totals = new Map()
    for (const e of transactions) totals.set(e.category, (totals.get(e.category) || 0) + Math.round(effectiveSpendAmount(e) * 100))
    return totals
  }
  const currentMonthCents = sumCentsByCategory(currentMonthExpenses)

  for (const [category, cents] of currentMonthCents.entries()) {
    const spent = cents / 100
    const budget = budgets[category]
    if (budget && spent > budget) {
      insights.push({ id: insights.length + 1, type: 'alert', period: 'month', message: `${category} exceeded budget`, chartType: 'bar', chartData: [{ amount: spent }], iconColor: 'text-red-500' })
    } else if (budget && spent > budget * 0.8) {
      insights.push({ id: insights.length + 1, type: 'suggestion', period: 'month', message: `${category} nearing budget`, chartType: 'line', chartData: [{ amount: spent }], iconColor: 'text-orange-500' })
    }
  }

  if (upcomingBills.length > 0) {
    insights.push({
      id: insights.length + 1,
      type: 'alert',
      period: 'month',
      message: `${upcomingBills.length} bill${upcomingBills.length === 1 ? '' : 's'} due this cycle`,
      chartType: 'bar',
      chartData: upcomingBills.map((b) => ({ amount: b.amount })),
      iconColor: 'text-orange-500',
    })
  }

  for (const [category, cents] of currentMonthCents.entries()) {
    const spent = cents / 100
    const average = categoryAverages[category]
    if (average > 0 && spent > average * UNUSUAL_SPENDING_MULTIPLIER) {
      insights.push({
        id: insights.length + 1,
        type: 'alert',
        period: 'month',
        message: `${category} spending is unusually high this month`,
        chartType: 'bar',
        chartData: [{ amount: spent }, { amount: average }],
        iconColor: 'text-red-500',
      })
    }
  }

  if (insights.length === 0) {
    const total = currentMonthExpenses.reduce((s, e) => s + Math.round(effectiveSpendAmount(e) * 100), 0) / 100
    insights.push({ id: 1, type: 'pattern', period: 'month', message: 'Spending is steady this month', chartType: 'line', chartData: [{ amount: total }], iconColor: 'text-blue-500' })
  }

  return insights
}

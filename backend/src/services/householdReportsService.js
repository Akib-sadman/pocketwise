import { sumHouseholdSpendingByCategory } from '../repositories/transactions.js'
import { getHouseholdBudgets, computeTotal } from '../repositories/householdBudgets.js'
import { listHouseholdBills } from './householdBillsService.js'
import { listHouseholdGoals } from './householdGoalsService.js'
import { listHouseholdSubscriptions } from './householdSubscriptionsService.js'
import { getContributionSummary } from './householdContributionsService.js'

function currentPeriod() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

function sumCents(items, getAmount) {
  return items.reduce((sum, item) => sum + Math.round(getAmount(item) * 100), 0) / 100
}

export async function getHouseholdReport(householdId, period) {
  const targetPeriod = period || currentPeriod()

  const [spendingByCategory, budgets, bills, goals, subscriptions, contributions] = await Promise.all([
    sumHouseholdSpendingByCategory(householdId, targetPeriod),
    getHouseholdBudgets(householdId),
    listHouseholdBills(householdId),
    listHouseholdGoals(householdId),
    listHouseholdSubscriptions(householdId),
    getContributionSummary(householdId, targetPeriod),
  ])

  const totalSpent = sumCents(spendingByCategory, (c) => c.amount)

  const householdSpending = {
    total: totalSpent,
    byCategory: spendingByCategory,
  }

  const budgetPerformance = {
    totalBudget: computeTotal(budgets),
    totalSpent,
    byCategory: Object.entries(budgets).map(([category, budget]) => {
      const spent = spendingByCategory.find((c) => c.category === category)?.amount || 0
      return {
        category,
        budget,
        spent,
        percentComplete: budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0,
      }
    }),
  }

  const activeBills = bills.filter((b) => b.isActive)
  const activeSubscriptions = subscriptions.filter((s) => s.isActive)
  const billBurden = {
    totalMonthlyCommitted:
      sumCents(activeBills, (b) => b.amount) +
      sumCents(activeSubscriptions, (s) => (s.billingCycle === 'yearly' ? s.amount / 12 : s.amount)),
    bills: activeBills.map((b) => ({ id: b.id, name: b.name, amount: b.amount, paidThisPeriod: b.paidThisPeriod })),
    subscriptions: activeSubscriptions.map((s) => ({
      id: s.id,
      name: s.name,
      amount: s.amount,
      billingCycle: s.billingCycle,
      paidForCurrentCycle: s.paidForCurrentCycle,
    })),
    paidCount: activeBills.filter((b) => b.paidThisPeriod).length + activeSubscriptions.filter((s) => s.paidForCurrentCycle).length,
    unpaidCount: activeBills.filter((b) => !b.paidThisPeriod).length + activeSubscriptions.filter((s) => !s.paidForCurrentCycle).length,
  }

  const activeGoals = goals.filter((g) => g.isActive)
  const savingsProgress = {
    totalTarget: sumCents(activeGoals, (g) => g.targetAmount),
    totalSaved: sumCents(activeGoals, (g) => g.savedAmount),
    goals: activeGoals.map((g) => ({
      id: g.id,
      name: g.name,
      targetAmount: g.targetAmount,
      savedAmount: g.savedAmount,
      percentComplete: g.percentComplete,
      isAchieved: g.isAchieved,
    })),
  }

  return {
    period: targetPeriod,
    householdSpending,
    budgetPerformance,
    billBurden,
    savingsProgress,
    contributionAnalysis: contributions,
  }
}

import { listAccounts } from '../repositories/accounts.js'
import { getMonthlySummary, getCategorySpendCentsForMonth } from '../repositories/transactions.js'
import { listDebts } from './debtsService.js'
import { getBudgetStatus } from './budgetsService.js'
import { sumUserBalance } from './accountTotalsService.js'

function currentPeriod() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

export async function getPersonalReport(userId, period) {
  const targetPeriod = period || currentPeriod()
  const now = new Date(`${targetPeriod}T00:00:00Z`)

  const [accounts, debts, monthly, spendCentsByCategory, budgetStatuses] = await Promise.all([
    listAccounts(userId),
    listDebts(userId, now),
    getMonthlySummary(userId, targetPeriod),
    getCategorySpendCentsForMonth(userId, targetPeriod),
    getBudgetStatus(userId, now),
  ])

  const activeAccounts = accounts.filter((a) => a.isActive)
  const totalBalance = await sumUserBalance(userId, activeAccounts)
  const totalDebt = debts.filter((d) => d.isActive).reduce((sum, d) => sum + Math.round(d.remainingPrincipal * 100), 0) / 100

  const spendingByCategory = Array.from(spendCentsByCategory.entries())
    .filter(([, cents]) => cents > 0)
    .map(([category, cents]) => ({ category, amount: cents / 100 }))

  const budgetPerformance = {
    totalBudget: budgetStatuses.reduce((sum, b) => sum + Math.round(b.effectiveLimit * 100), 0) / 100,
    totalSpent: monthly.expenses,
    byCategory: budgetStatuses
      .filter((b) => b.effectiveLimit > 0)
      .map((b) => ({ category: b.category, budget: b.effectiveLimit, spent: b.spent, percentComplete: b.pct })),
  }

  const savingsRate = monthly.income > 0 ? Math.round(((monthly.income - monthly.expenses) / monthly.income) * 100) : null

  return {
    period: targetPeriod,
    spending: { total: monthly.expenses, byCategory: spendingByCategory },
    income: monthly.income,
    cashFlow: monthly.income - monthly.expenses,
    budgetPerformance,
    savingsRate,
    netWorth: { total: totalBalance - totalDebt, totalBalance, totalDebt },
  }
}

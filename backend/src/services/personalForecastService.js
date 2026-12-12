import { getMonthlySummary } from '../repositories/transactions.js'
import { listAccounts } from '../repositories/accounts.js'
import { listGoals } from './goalsService.js'
import { listBills } from './billsService.js'
import { getBudgetStatus } from './budgetsService.js'
import { detectBudgetRisk } from '../lib/proactiveDetection.js'
import { averageOf, forecastNextMonthSpending, forecastCashFlow, forecastGoalCompletion, applyWhatIfScenario } from '../lib/forecasting.js'
import { createChatCompletion } from '../lib/aiProviderRouter.js'
import { logger } from '../lib/logger.js'
import { sumUserBalance } from './accountTotalsService.js'

const TRAILING_MONTHS = 3
const FORECAST_MONTHS_AHEAD = 3

function round2(n) {
  return Math.round(n * 100) / 100
}

function periodStringFor(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`
}

async function trailingMonthlySummaries(userId, now) {
  const dates = []
  for (let i = TRAILING_MONTHS; i >= 1; i--) {
    dates.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)))
  }
  const summaries = await Promise.all(dates.map((d) => getMonthlySummary(userId, periodStringFor(d))))
  return dates.map((d, idx) => ({ month: d.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), ...summaries[idx] }))
}

function averageMonthlyContributionPace(contributions, now) {
  const trailingStart = now.getTime() - 90 * 86_400_000
  const trailingTotal = contributions
    .filter((c) => new Date(c.contributedAt).getTime() >= trailingStart)
    .reduce((sum, c) => sum + Math.round(c.amount * 100), 0) / 100
  return round2(trailingTotal / 3)
}

export async function getPersonalForecast(userId, now = new Date()) {
  const [trailing, accounts, budgetStatuses, goals, bills] = await Promise.all([
    trailingMonthlySummaries(userId, now),
    listAccounts(userId),
    getBudgetStatus(userId, now),
    listGoals(userId, now),
    listBills(userId, now),
  ])

  const avgMonthlyIncome = round2(averageOf(trailing.map((t) => t.income)))
  const avgMonthlyExpense = round2(averageOf(trailing.map((t) => t.expenses)))

  const historicalCashFlow = trailing.map((t) => ({ month: t.month, income: t.income, expenses: t.expenses, cashFlow: round2(t.income - t.expenses) }))

  const spendingForecast = {
    trailingMonths: TRAILING_MONTHS,
    averageMonthlyIncome: avgMonthlyIncome,
    averageMonthlyExpense: avgMonthlyExpense,
    projectedNextMonthSpending: forecastNextMonthSpending(trailing.map((t) => t.expenses)),
  }

  const availableBalance = await sumUserBalance(userId, accounts)
  const cashFlowForecast = {
    currentBalance: availableBalance,
    months: forecastCashFlow({ currentBalance: availableBalance, avgMonthlyIncome, avgMonthlyExpense, monthsAhead: FORECAST_MONTHS_AHEAD }),
  }

  const budgetOverrunRisk = detectBudgetRisk(budgetStatuses, now)

  const goalForecasts = goals
    .filter((g) => g.isActive && !g.isAchieved)
    .map((g) => {
      const avgMonthlyContribution = averageMonthlyContributionPace(g.contributions, now)
      return {
        goalId: g.id,
        name: g.name,
        remaining: g.remaining,
        averageMonthlyContribution: avgMonthlyContribution,
        ...forecastGoalCompletion({ remaining: g.remaining, avgMonthlyContribution, now }),
      }
    })

  const upcomingBills = bills
    .filter((b) => b.isActive && !b.paid)
    .sort((a, b) => a.daysUntilDue - b.daysUntilDue)
    .slice(0, 5)
    .map((b) => ({ id: b.id, name: b.name, amount: b.amount, dueDate: b.dueDate, isOverdue: b.isOverdue, isDueSoon: b.isDueSoon }))

  return { spendingForecast, cashFlowForecast, historicalCashFlow, upcomingBills, budgetOverrunRisk, goalForecasts }
}

const WHAT_IF_SYSTEM_PROMPT = `You are a financial analysis assistant inside a personal finance app. You will be given a "what-if" scenario as JSON: the assumptions the user chose, a baseline cash-flow projection (assuming nothing changes), and the scenario's adjusted projection (assuming those assumptions apply). Every number you were given is already correct and computed by the app - never state a number that isn't in the data given to you, and never calculate a new one yourself.

Write amounts as plain numbers with no currency symbol: the data does not say which currency they are in. Explain in plain language, under 100 words, plain text only (no markdown, no bullet points): what the scenario means in practice, how the adjusted projection differs from the baseline, and one practical consideration the user should keep in mind.`

async function explainWhatIf(payload) {
  try {
    const response = await createChatCompletion([
      { role: 'system', content: WHAT_IF_SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(payload) },
    ])
    return response.content || null
  } catch (err) {
    logger.warn('what_if_explanation_failed', { message: err.message })
    return null
  }
}

export async function getPersonalWhatIf(userId, scenario, now = new Date()) {
  const [trailing, accounts] = await Promise.all([trailingMonthlySummaries(userId, now), listAccounts(userId)])
  const avgMonthlyIncome = round2(averageOf(trailing.map((t) => t.income)))
  const avgMonthlyExpense = round2(averageOf(trailing.map((t) => t.expenses)))
  const currentBalance = await sumUserBalance(userId, accounts)
  const monthsAhead = scenario.monthsAhead ?? FORECAST_MONTHS_AHEAD

  const baseline = {
    currentBalance,
    avgMonthlyIncome,
    avgMonthlyExpense,
    months: forecastCashFlow({ currentBalance, avgMonthlyIncome, avgMonthlyExpense, monthsAhead }),
  }

  const scenarioResult = applyWhatIfScenario({
    currentBalance,
    avgMonthlyIncome,
    avgMonthlyExpense,
    monthsAhead,
    oneTimeExpense: scenario.oneTimeExpense ?? 0,
    incomeChangePct: scenario.monthlyIncomeChangePct ?? 0,
    expenseChangePct: scenario.monthlyExpenseChangePct ?? 0,
    additionalMonthlyCommitment: scenario.newMonthlyContribution ?? 0,
  })

  const assumptions = { ...scenario, monthsAhead }
  const aiExplanation = await explainWhatIf({ assumptions, baseline, scenario: scenarioResult })

  return { assumptions, baseline, scenario: scenarioResult, aiExplanation }
}

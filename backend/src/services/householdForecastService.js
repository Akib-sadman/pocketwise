import { getHouseholdMonthlySummary } from '../repositories/transactions.js'
import { listAccounts } from '../repositories/accounts.js'
import { listMembers } from '../repositories/households.js'
import { getHouseholdReport } from './householdReportsService.js'
import { listHouseholdGoals } from './householdGoalsService.js'
import { listHouseholdBills } from './householdBillsService.js'
import { listHouseholdSubscriptions } from './householdSubscriptionsService.js'
import { detectHouseholdBudgetRisk } from '../lib/householdProactiveDetection.js'
import { nextBillDueDate } from '../lib/proactiveAlertShared.js'
import { averageOf, forecastNextMonthSpending, forecastCashFlow, forecastGoalCompletion, applyWhatIfScenario } from '../lib/forecasting.js'
import { createChatCompletion } from '../lib/aiProviderRouter.js'
import { logger } from '../lib/logger.js'
import { withUserDbContext } from '../config/postgres.js'
import { sumBalanceCents, userBaseCurrency } from './accountTotalsService.js'

const TRAILING_MONTHS = 3
const FORECAST_MONTHS_AHEAD = 3

function round2(n) {
  return Math.round(n * 100) / 100
}

function periodStringFor(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`
}

async function trailingMonthlySummaries(householdId, now) {
  const dates = []
  for (let i = TRAILING_MONTHS; i >= 1; i--) {
    dates.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)))
  }
  const summaries = await Promise.all(dates.map((d) => getHouseholdMonthlySummary(householdId, periodStringFor(d))))
  return dates.map((d, idx) => ({ month: d.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), ...summaries[idx] }))
}

async function combinedMemberBalance(members) {
  const balances = []
  for (const m of members) {
    balances.push(await withUserDbContext(m.userId, () => listAccounts(m.userId)))
  }
  const owner = members.find((m) => m.role === 'owner') ?? members[0]
  return (await sumBalanceCents(balances.flat(), await userBaseCurrency(owner.userId))) / 100
}

function averageMonthlyContributionPace(contributions, now) {
  const trailingStart = now.getTime() - 90 * 86_400_000
  const trailingTotal = contributions
    .filter((c) => new Date(c.contributedAt).getTime() >= trailingStart)
    .reduce((sum, c) => sum + Math.round(c.amount * 100), 0) / 100
  return round2(trailingTotal / 3)
}

export async function getHouseholdForecast(householdId, now = new Date()) {
  const period = periodStringFor(now)
  const [trailing, members, report, goals, bills, subscriptions] = await Promise.all([
    trailingMonthlySummaries(householdId, now),
    listMembers(householdId),
    getHouseholdReport(householdId, period),
    listHouseholdGoals(householdId),
    listHouseholdBills(householdId),
    listHouseholdSubscriptions(householdId),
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

  const combinedBalance = await combinedMemberBalance(members)
  const cashFlowForecast = {
    currentBalance: round2(combinedBalance),
    months: forecastCashFlow({ currentBalance: combinedBalance, avgMonthlyIncome, avgMonthlyExpense, monthsAhead: FORECAST_MONTHS_AHEAD }),
  }

  const budgetOverrunRisk = detectHouseholdBudgetRisk(report.budgetPerformance.byCategory, now)

  const goalForecasts = goals
    .filter((g) => g.isActive && !g.isAchieved)
    .map((g) => {
      const remaining = round2(g.targetAmount - g.savedAmount)
      const avgMonthlyContribution = averageMonthlyContributionPace(g.contributions, now)
      return {
        goalId: g.id,
        name: g.name,
        remaining,
        averageMonthlyContribution: avgMonthlyContribution,
        ...forecastGoalCompletion({ remaining, avgMonthlyContribution, now }),
      }
    })

  const unpaidBills = bills.filter((b) => b.isActive && !b.paidThisPeriod)
  const unpaidSubscriptions = subscriptions.filter((s) => s.isActive && !s.paidForCurrentCycle)
  const upcomingBills = [
    ...unpaidBills.map((b) => ({ id: `bill:${b.id}`, name: b.name, amount: b.amount, dueDate: nextBillDueDate(b, now) })),
    ...unpaidSubscriptions
      .filter((s) => s.nextBillingDate)
      .map((s) => ({ id: `subscription:${s.id}`, name: s.name, amount: s.amount, dueDate: s.nextBillingDate })),
  ]
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))
    .slice(0, 5)

  return { spendingForecast, cashFlowForecast, historicalCashFlow, upcomingBills, budgetOverrunRisk, goalForecasts }
}

const WHAT_IF_SYSTEM_PROMPT = `You are a financial analysis assistant inside a household finance app. You will be given a "what-if" scenario as JSON: the assumptions chosen for the household, a baseline combined cash-flow projection (assuming nothing changes), and the scenario's adjusted projection (assuming those assumptions apply). Every number you were given is already correct and computed by the app - never state a number that isn't in the data given to you, and never calculate a new one yourself.

Write amounts as plain numbers with no currency symbol: the data does not say which currency they are in. Explain in plain language, under 100 words, plain text only (no markdown, no bullet points): what the scenario means for the household in practice, how the adjusted projection differs from the baseline, and one practical consideration the household should keep in mind.`

async function explainWhatIf(payload) {
  try {
    const response = await createChatCompletion([
      { role: 'system', content: WHAT_IF_SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(payload) },
    ])
    return response.content || null
  } catch (err) {
    logger.warn('household_what_if_explanation_failed', { message: err.message })
    return null
  }
}

export async function getHouseholdWhatIf(householdId, scenario, now = new Date()) {
  const [trailing, members] = await Promise.all([trailingMonthlySummaries(householdId, now), listMembers(householdId)])
  const avgMonthlyIncome = round2(averageOf(trailing.map((t) => t.income)))
  const avgMonthlyExpense = round2(averageOf(trailing.map((t) => t.expenses)))
  const currentBalance = await combinedMemberBalance(members)
  const monthsAhead = scenario.monthsAhead ?? FORECAST_MONTHS_AHEAD

  const baseline = {
    currentBalance: round2(currentBalance),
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

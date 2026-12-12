
function round2(n) {
  return Math.round(n * 100) / 100
}

export function averageOf(numbers) {
  if (numbers.length === 0) return 0
  return numbers.reduce((sum, n) => sum + n, 0) / numbers.length
}

export function forecastNextMonthSpending(trailingMonthlyTotals) {
  return round2(averageOf(trailingMonthlyTotals))
}

export function forecastCashFlow({ currentBalance, avgMonthlyIncome, avgMonthlyExpense, monthsAhead }) {
  const netMonthly = avgMonthlyIncome - avgMonthlyExpense
  const months = []
  let balance = currentBalance
  for (let i = 1; i <= monthsAhead; i++) {
    balance = round2(balance + netMonthly)
    months.push({ monthsAhead: i, projectedBalance: balance })
  }
  return months
}

export function forecastGoalCompletion({ remaining, avgMonthlyContribution, now = new Date() }) {
  if (remaining <= 0) {
    const todayStr = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
    return { monthsToComplete: 0, projectedDate: todayStr }
  }
  if (avgMonthlyContribution <= 0) {
    return { monthsToComplete: null, projectedDate: null }
  }
  const monthsToComplete = Math.ceil(remaining / avgMonthlyContribution)
  // Clamp to the end of a shorter month: Jan 31 plus one month is Feb 28, not Mar 3.
  const targetMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthsToComplete, 1))
  const daysInTargetMonth = new Date(Date.UTC(targetMonthStart.getUTCFullYear(), targetMonthStart.getUTCMonth() + 1, 0)).getUTCDate()
  const projected = new Date(Date.UTC(targetMonthStart.getUTCFullYear(), targetMonthStart.getUTCMonth(), Math.min(now.getUTCDate(), daysInTargetMonth)))
  const projectedDate = `${projected.getUTCFullYear()}-${String(projected.getUTCMonth() + 1).padStart(2, '0')}-${String(projected.getUTCDate()).padStart(2, '0')}`
  return { monthsToComplete, projectedDate }
}

export function applyWhatIfScenario({ currentBalance, avgMonthlyIncome, avgMonthlyExpense, monthsAhead, oneTimeExpense = 0, incomeChangePct = 0, expenseChangePct = 0, additionalMonthlyCommitment = 0 }) {
  const adjustedBalance = round2(currentBalance - oneTimeExpense)
  const adjustedIncome = round2(avgMonthlyIncome * (1 + incomeChangePct / 100))
  const adjustedExpense = round2(avgMonthlyExpense * (1 + expenseChangePct / 100) + additionalMonthlyCommitment)
  return {
    adjustedBalance,
    adjustedIncome,
    adjustedExpense,
    months: forecastCashFlow({ currentBalance: adjustedBalance, avgMonthlyIncome: adjustedIncome, avgMonthlyExpense: adjustedExpense, monthsAhead }),
  }
}

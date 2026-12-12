
function round2(n) {
  return Math.round(n * 100) / 100
}

const BUDGET_RISK_MIN_DAY_OF_MONTH = 5
const BUDGET_RISK_PROJECTION_MULTIPLIER = 1.0

const UNUSUAL_TRANSACTION_MULTIPLIER = 3
const UNUSUAL_TRANSACTION_MIN_SAMPLES = 3

const DUPLICATE_TRANSACTION_WINDOW_MS = 48 * 60 * 60 * 1000

const SUBSCRIPTION_INCREASE_THRESHOLD_PCT = 10

const CASH_FLOW_LOOKAHEAD_DAYS = 7

const GOAL_DELAY_PACE_BUFFER = 1.2

export function detectOverspending(budgetStatuses) {
  return budgetStatuses
    .filter((b) => b.isOverBudget)
    .map((b) => ({
      type: 'overspending',
      severity: 'critical',
      subjectId: b.category,
      title: `${b.category} is over budget`,
      summary: `You've spent ${b.spent} against a ${b.effectiveLimit} budget for ${b.category} this month (${b.pct}%).`,
      evidence: { category: b.category, spent: b.spent, effectiveLimit: b.effectiveLimit, pct: b.pct },
    }))
}

export function detectBudgetRisk(budgetStatuses, now = new Date()) {
  const dayOfMonth = now.getUTCDate()
  if (dayOfMonth < BUDGET_RISK_MIN_DAY_OF_MONTH) return []
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate()

  return budgetStatuses
    .filter((b) => b.effectiveLimit > 0 && !b.isOverBudget)
    .map((b) => {
      const projected = round2((b.spent / dayOfMonth) * daysInMonth)
      return { b, projected }
    })
    .filter(({ b, projected }) => projected > b.effectiveLimit * BUDGET_RISK_PROJECTION_MULTIPLIER)
    .map(({ b, projected }) => ({
      type: 'budget_risk',
      severity: 'warning',
      subjectId: b.category,
      title: `${b.category} is on track to exceed budget`,
      summary: `At the current pace, ${b.category} spending is projected to reach ${projected} by month end, above the ${b.effectiveLimit} budget.`,
      evidence: { category: b.category, spentSoFar: b.spent, projectedMonthEnd: projected, effectiveLimit: b.effectiveLimit, dayOfMonth, daysInMonth },
    }))
}

export function detectCashFlowShortage({ availableBalance, obligations, now = new Date() }) {
  const todayStr = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
  const cutoff = new Date(now.getTime() + CASH_FLOW_LOOKAHEAD_DAYS * 86_400_000)
  const cutoffStr = `${cutoff.getUTCFullYear()}-${String(cutoff.getUTCMonth() + 1).padStart(2, '0')}-${String(cutoff.getUTCDate()).padStart(2, '0')}`

  const dueSoon = obligations.filter((o) => o.dueDate >= todayStr && o.dueDate <= cutoffStr)
  if (dueSoon.length === 0) return []

  const totalDue = dueSoon.reduce((sum, o) => sum + Math.round(o.amount * 100), 0) / 100
  if (totalDue <= availableBalance) return []

  return [
    {
      type: 'cash_flow_shortage',
      severity: 'critical',
      subjectId: 'available_balance',
      title: 'Upcoming bills may exceed your available balance',
      summary: `${dueSoon.length} obligation${dueSoon.length === 1 ? '' : 's'} totaling ${totalDue} are due in the next ${CASH_FLOW_LOOKAHEAD_DAYS} days, but your available balance is ${round2(availableBalance)}.`,
      evidence: { availableBalance: round2(availableBalance), totalDue, lookaheadDays: CASH_FLOW_LOOKAHEAD_DAYS, obligations: dueSoon },
    },
  ]
}

export function detectUnusualTransaction(transactions) {
  const findings = []
  const byCategory = new Map()
  for (const t of transactions) {
    if (!byCategory.has(t.category)) byCategory.set(t.category, [])
    byCategory.get(t.category).push(t)
  }

  for (const [category, txns] of byCategory.entries()) {
    if (txns.length <= UNUSUAL_TRANSACTION_MIN_SAMPLES) continue
    for (const candidate of txns) {
      const others = txns.filter((t) => t.id !== candidate.id)
      const avg = others.reduce((sum, t) => sum + Math.round(t.amount * 100), 0) / 100 / others.length
      if (avg > 0 && candidate.amount > avg * UNUSUAL_TRANSACTION_MULTIPLIER) {
        findings.push({
          type: 'unusual_transaction',
          severity: 'warning',
          subjectId: candidate.id,
          title: `Unusually large ${category} transaction`,
          summary: `A ${candidate.amount} transaction at "${candidate.vendor}" is well above your typical ${round2(avg)} ${category} transaction.`,
          evidence: { transactionId: candidate.id, category, amount: candidate.amount, categoryAverage: round2(avg), vendor: candidate.vendor, date: candidate.date },
        })
      }
    }
  }
  return findings
}

export function detectDuplicateTransaction(transactions) {
  const findings = []
  const seen = new Set()
  for (let i = 0; i < transactions.length; i++) {
    for (let j = i + 1; j < transactions.length; j++) {
      const a = transactions[i]
      const b = transactions[j]
      const pairKey = [a.id, b.id].sort().join(':')
      if (seen.has(pairKey)) continue
      const sameVendor = a.vendor.trim().toLowerCase() === b.vendor.trim().toLowerCase()
      const sameAmount = Math.round(a.amount * 100) === Math.round(b.amount * 100)
      const withinWindow = Math.abs(new Date(a.date).getTime() - new Date(b.date).getTime()) <= DUPLICATE_TRANSACTION_WINDOW_MS
      if (sameVendor && sameAmount && withinWindow) {
        seen.add(pairKey)
        const [older, newer] = new Date(a.date) <= new Date(b.date) ? [a, b] : [b, a]
        findings.push({
          type: 'duplicate_transaction',
          severity: 'warning',
          subjectId: pairKey,
          title: `Possible duplicate charge at ${older.vendor}`,
          summary: `Two ${older.amount} transactions at "${older.vendor}" were recorded within 48 hours of each other.`,
          evidence: { firstTransactionId: older.id, secondTransactionId: newer.id, amount: older.amount, vendor: older.vendor, firstDate: older.date, secondDate: newer.date },
        })
      }
    }
  }
  return findings
}

export function detectSubscriptionIncrease(subscriptions) {
  const findings = []
  for (const sub of subscriptions) {
    if (!sub.payments || sub.payments.length < 2) continue
    const [latest, previous] = sub.payments
    if (previous.amount <= 0) continue
    const increasePct = ((latest.amount - previous.amount) / previous.amount) * 100
    if (increasePct > SUBSCRIPTION_INCREASE_THRESHOLD_PCT) {
      findings.push({
        type: 'subscription_increase',
        severity: 'warning',
        subjectId: sub.id,
        title: `${sub.name} price increased`,
        summary: `${sub.name} charged ${latest.amount} this period, up from ${previous.amount} (${Math.round(increasePct)}% increase).`,
        evidence: { subscriptionId: sub.id, name: sub.name, previousAmount: previous.amount, latestAmount: latest.amount, increasePct: Math.round(increasePct) },
      })
    }
  }
  return findings
}

export function detectSavingsSlowdown(goals, now = new Date()) {
  const findings = []
  for (const goal of goals) {
    if (!goal.isActive || goal.isAchieved) continue
    if (goal.schedule && goal.schedule.isOverdue) {
      findings.push({
        type: 'savings_slowdown',
        severity: 'warning',
        subjectId: goal.id,
        title: `Missed contribution to "${goal.name}"`,
        summary: `"${goal.name}" has a scheduled ${goal.schedule.amount}/${goal.schedule.day ? 'month' : ''} contribution that wasn't made this cycle.`,
        evidence: { goalId: goal.id, name: goal.name, scheduleAmount: goal.schedule.amount, nextContributionDate: goal.schedule.nextContributionDate },
      })
      continue
    }
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    const prevMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)
    const thisMonthTotal = goal.contributions
      .filter((c) => new Date(c.contributedAt).getTime() >= monthStart)
      .reduce((sum, c) => sum + Math.round(c.amount * 100), 0) / 100
    const prevMonthTotal = goal.contributions
      .filter((c) => {
        const t = new Date(c.contributedAt).getTime()
        return t >= prevMonthStart && t < monthStart
      })
      .reduce((sum, c) => sum + Math.round(c.amount * 100), 0) / 100
    const dayOfMonth = now.getUTCDate()
    if (prevMonthTotal > 0 && dayOfMonth >= 20 && thisMonthTotal < prevMonthTotal * 0.5) {
      findings.push({
        type: 'savings_slowdown',
        severity: 'info',
        subjectId: goal.id,
        title: `Slower saving toward "${goal.name}"`,
        summary: `Only ${round2(thisMonthTotal)} has gone toward "${goal.name}" this month, versus ${round2(prevMonthTotal)} last month.`,
        evidence: { goalId: goal.id, name: goal.name, thisMonthTotal: round2(thisMonthTotal), prevMonthTotal: round2(prevMonthTotal) },
      })
    }
  }
  return findings
}

export function detectGoalDelay(goals, now = new Date()) {
  const findings = []
  for (const goal of goals) {
    if (!goal.isActive || goal.isAchieved || !goal.targetDate) continue
    const [ty, tm, td] = goal.targetDate.split('-').map(Number)
    const targetMs = Date.UTC(ty, tm - 1, td)
    const monthsRemaining = (targetMs - now.getTime()) / (30 * 86_400_000)
    if (monthsRemaining <= 0) continue

    const trailingStart = now.getTime() - 90 * 86_400_000
    const trailingTotal = goal.contributions.filter((c) => new Date(c.contributedAt).getTime() >= trailingStart).reduce((sum, c) => sum + Math.round(c.amount * 100), 0) / 100
    const actualMonthlyPace = trailingTotal / 3
    const requiredMonthlyPace = goal.remaining / monthsRemaining

    if (requiredMonthlyPace > actualMonthlyPace * GOAL_DELAY_PACE_BUFFER) {
      findings.push({
        type: 'goal_delay',
        severity: 'warning',
        subjectId: goal.id,
        title: `"${goal.name}" is behind pace`,
        summary: `Reaching "${goal.name}" by ${goal.targetDate} needs about ${round2(requiredMonthlyPace)}/month, but recent saving has averaged ${round2(actualMonthlyPace)}/month.`,
        evidence: { goalId: goal.id, name: goal.name, targetDate: goal.targetDate, requiredMonthlyPace: round2(requiredMonthlyPace), actualMonthlyPace: round2(actualMonthlyPace), remaining: goal.remaining },
      })
    }
  }
  return findings
}

export function detectDebtPressure(debts, now = new Date()) {
  const todayStr = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
  const findings = []
  for (const debt of debts) {
    if (!debt.isActive || debt.isPaidOff) continue
    if (debt.payoff && debt.payoff.payoffPossible === false) {
      findings.push({
        type: 'debt_pressure',
        severity: 'critical',
        subjectId: debt.id,
        title: `"${debt.name}" will never pay off at this rate`,
        summary: `The current monthly payment on "${debt.name}" doesn't cover its accruing interest, so the balance will grow instead of shrink.`,
        evidence: { debtId: debt.id, name: debt.name, monthlyPayment: debt.monthlyPayment, remainingPrincipal: debt.remainingPrincipal },
      })
    } else if (debt.nextScheduledDueDate && debt.nextScheduledDueDate < todayStr) {
      findings.push({
        type: 'debt_pressure',
        severity: 'critical',
        subjectId: debt.id,
        title: `Missed payment on "${debt.name}"`,
        summary: `"${debt.name}" had a payment scheduled for ${debt.nextScheduledDueDate} that hasn't been recorded yet.`,
        evidence: { debtId: debt.id, name: debt.name, dueDate: debt.nextScheduledDueDate, monthlyPayment: debt.monthlyPayment },
      })
    }
  }
  return findings
}

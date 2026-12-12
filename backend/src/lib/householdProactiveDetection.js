
function round2(n) {
  return Math.round(n * 100) / 100
}

const BUDGET_RISK_MIN_DAY_OF_MONTH = 5
const BUDGET_RISK_PROJECTION_MULTIPLIER = 1.0
const CASH_FLOW_LOOKAHEAD_DAYS = 7
const UNUSUAL_SPENDING_MULTIPLIER = 1.5
const GROCERY_UTILITY_CATEGORIES = new Set(['groceries', 'bills'])
const GOAL_BEHIND_TOLERANCE_PERCENT = 15
const BILL_COLLISION_MIN_COUNT = 2

export function detectHouseholdBudgetRisk(budgetPerformance, now = new Date()) {
  const findings = []
  const dayOfMonth = now.getUTCDate()
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate()

  for (const cat of budgetPerformance) {
    if (cat.budget <= 0) continue
    if (cat.spent > cat.budget) {
      findings.push({
        type: 'household_budget_risk',
        severity: 'critical',
        subjectId: cat.category,
        title: `${cat.category} has exceeded its shared budget`,
        summary: `The household has spent ${cat.spent} against a ${cat.budget} shared budget for ${cat.category} (${cat.percentComplete}%).`,
        evidence: { category: cat.category, spent: cat.spent, budget: cat.budget, percentComplete: cat.percentComplete },
      })
    } else if (dayOfMonth >= BUDGET_RISK_MIN_DAY_OF_MONTH) {
      const projected = round2((cat.spent / dayOfMonth) * daysInMonth)
      if (projected > cat.budget * BUDGET_RISK_PROJECTION_MULTIPLIER) {
        findings.push({
          type: 'household_budget_risk',
          severity: 'warning',
          subjectId: cat.category,
          title: `${cat.category} is on track to exceed its shared budget`,
          summary: `At the current pace, shared ${cat.category} spending is projected to reach ${projected} by month end, above the ${cat.budget} budget.`,
          evidence: { category: cat.category, spentSoFar: cat.spent, projectedMonthEnd: projected, budget: cat.budget, dayOfMonth, daysInMonth },
        })
      }
    }
  }
  return findings
}

export function detectSharedCashFlowRisk({ combinedBalance, obligations, now = new Date() }) {
  const todayStr = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
  const cutoff = new Date(now.getTime() + CASH_FLOW_LOOKAHEAD_DAYS * 86_400_000)
  const cutoffStr = `${cutoff.getUTCFullYear()}-${String(cutoff.getUTCMonth() + 1).padStart(2, '0')}-${String(cutoff.getUTCDate()).padStart(2, '0')}`

  const dueSoon = obligations.filter((o) => o.dueDate >= todayStr && o.dueDate <= cutoffStr)
  if (dueSoon.length === 0) return []

  const totalDue = dueSoon.reduce((sum, o) => sum + Math.round(o.amount * 100), 0) / 100
  if (totalDue <= combinedBalance) return []

  return [
    {
      type: 'shared_cash_flow_risk',
      severity: 'critical',
      subjectId: 'combined_balance',
      title: 'Shared bills may exceed the household\'s combined balance',
      summary: `${dueSoon.length} shared obligation${dueSoon.length === 1 ? '' : 's'} totaling ${totalDue} are due in the next ${CASH_FLOW_LOOKAHEAD_DAYS} days, but members' combined available balance is ${round2(combinedBalance)}.`,
      evidence: { combinedBalance: round2(combinedBalance), totalDue, lookaheadDays: CASH_FLOW_LOOKAHEAD_DAYS, obligations: dueSoon },
    },
  ]
}

export function detectUnusualHouseholdSpending(householdSpendingByCategory, categoryAverages) {
  const findings = []
  for (const cat of householdSpendingByCategory) {
    if (!GROCERY_UTILITY_CATEGORIES.has(cat.category)) continue
    const average = categoryAverages[cat.category]
    if (average && average > 0 && cat.amount > average * UNUSUAL_SPENDING_MULTIPLIER) {
      findings.push({
        type: 'unusual_household_spending',
        severity: 'warning',
        subjectId: cat.category,
        title: `Unusually high shared ${cat.category} spending`,
        summary: `Shared ${cat.category} spending is ${cat.amount} this month, well above the recent average of ${round2(average)}.`,
        evidence: { category: cat.category, amount: cat.amount, average: round2(average) },
      })
    }
  }
  return findings
}

export function detectContributionGap(members) {
  return members
    .filter((m) => m.target > 0 && m.actual === 0)
    .map((m) => ({
      type: 'contribution_gap',
      severity: 'warning',
      subjectId: m.userId,
      title: `${m.name || 'A member'} hasn't contributed this month`,
      summary: `${m.name || 'A member'} has a ${m.target}/month contribution target but hasn't recorded anything yet this month.`,
      evidence: { userId: m.userId, name: m.name, target: m.target },
    }))
}

export function detectHouseholdGoalDelay(goals, now = new Date()) {
  const findings = []
  const nowMs = now.getTime()
  for (const goal of goals) {
    if (!goal.isActive || goal.isAchieved || !goal.targetDate) continue
    const createdMs = new Date(goal.createdAt).getTime()
    const [ty, tm, td] = goal.targetDate.split('-').map(Number)
    const targetMs = Date.UTC(ty, tm - 1, td)
    const totalMs = targetMs - createdMs
    if (totalMs <= 0) continue
    const timeElapsedPercent = Math.min(100, Math.max(0, ((nowMs - createdMs) / totalMs) * 100))
    if (timeElapsedPercent - goal.percentComplete > GOAL_BEHIND_TOLERANCE_PERCENT) {
      findings.push({
        type: 'household_goal_delay',
        severity: 'warning',
        subjectId: goal.id,
        title: `"${goal.name}" is falling behind schedule`,
        summary: `"${goal.name}" is ${goal.percentComplete}% saved but ${Math.round(timeElapsedPercent)}% of the way to its target date.`,
        evidence: { goalId: goal.id, name: goal.name, percentComplete: goal.percentComplete, timeElapsedPercent: Math.round(timeElapsedPercent), targetDate: goal.targetDate },
      })
    }
  }
  return findings
}

export function detectUpcomingBillCollision(obligations) {
  const byDate = new Map()
  for (const o of obligations) {
    if (!byDate.has(o.dueDate)) byDate.set(o.dueDate, [])
    byDate.get(o.dueDate).push(o)
  }

  const findings = []
  for (const [dueDate, group] of byDate.entries()) {
    if (group.length < BILL_COLLISION_MIN_COUNT) continue
    const total = group.reduce((sum, o) => sum + Math.round(o.amount * 100), 0) / 100
    findings.push({
      type: 'upcoming_bill_collision',
      severity: 'info',
      subjectId: dueDate,
      title: `${group.length} bills due on the same day`,
      summary: `${group.map((o) => o.name).join(', ')} are all due on ${dueDate}, totaling ${total}.`,
      evidence: { dueDate, count: group.length, total, obligations: group },
    })
  }
  return findings
}

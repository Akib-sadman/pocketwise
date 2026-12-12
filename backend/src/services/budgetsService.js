import { getBudgetRows } from '../repositories/budgets.js'
import { getCategorySpendCentsForMonth } from '../repositories/transactions.js'

function computeRolloverCents(row, prevMonthSpendCents) {
  if (!row.rolloverEnabled || row.monthlyLimitCents <= 0) return 0
  return Math.max(0, row.monthlyLimitCents - prevMonthSpendCents)
}

function periodString(date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${date.getUTCFullYear()}-${month}-01`
}

function previousMonthOf(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1))
}

export async function getBudgetStatus(userId, now = new Date()) {
  const thisMonth = periodString(now)
  const prevMonth = periodString(previousMonthOf(now))

  const [rows, thisMonthSpend, prevMonthSpend] = await Promise.all([
    getBudgetRows(userId),
    getCategorySpendCentsForMonth(userId, thisMonth),
    getCategorySpendCentsForMonth(userId, prevMonth),
  ])

  return rows.map((row) => {
    const spentCents = thisMonthSpend.get(row.category) || 0
    const rolledOverCents = computeRolloverCents(row, prevMonthSpend.get(row.category) || 0)
    const effectiveLimitCents = row.monthlyLimitCents + rolledOverCents
    const hasLimit = row.monthlyLimitCents > 0
    const pct = effectiveLimitCents > 0 ? Math.round((spentCents / effectiveLimitCents) * 100) : 0

    return {
      category: row.category,
      limit: row.monthlyLimitCents / 100,
      rolledOver: rolledOverCents / 100,
      effectiveLimit: effectiveLimitCents / 100,
      spent: spentCents / 100,
      remaining: (effectiveLimitCents - spentCents) / 100,
      pct,
      alertThresholdPct: row.alertThresholdPct,
      rolloverEnabled: row.rolloverEnabled,
      isOverBudget: hasLimit && spentCents > effectiveLimitCents,
      isNearThreshold: hasLimit && !(spentCents > effectiveLimitCents) && pct >= row.alertThresholdPct,
    }
  })
}

import { listTransactionsSince, effectiveSpendAmount } from '../repositories/transactions.js'

const DAY_MS = 86_400_000

export async function computeAnalytics(userId) {
  const now = new Date()
  // Calendar months and day-aligned weeks, all in UTC: transactions are stored as UTC instants, and a window that
  // starts at the current time of day would drop part of its first day.
  const startOfMonth = (monthsBack) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 1))
  const start6Months = startOfMonth(5)
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const start4Weeks = new Date(startOfToday + DAY_MS - 28 * DAY_MS)

  const expenses = await listTransactionsSince(userId, start6Months)

  const monthlyTotals = Array.from({ length: 6 }).map((_, idx) => {
    const d = startOfMonth(5 - idx)
    const month = d.getUTCMonth()
    const year = d.getUTCFullYear()
    const amount = expenses
      .filter((e) => {
        const ed = new Date(e.date)
        return ed.getUTCMonth() === month && ed.getUTCFullYear() === year
      })
      .reduce((s, e) => s + Math.round(effectiveSpendAmount(e) * 100), 0) / 100
    return { month: d.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), amount }
  })

  const weeklyTotals = Array.from({ length: 4 }).map((_, idx) => {
    const start = new Date(start4Weeks.getTime() + idx * 7 * DAY_MS)
    const end = new Date(start.getTime() + 7 * DAY_MS)
    const amount = expenses
      .filter((e) => {
        const ed = new Date(e.date)
        return ed >= start && ed < end
      })
      .reduce((s, e) => s + Math.round(effectiveSpendAmount(e) * 100), 0) / 100
    return { week: `Week ${idx + 1}`, amount }
  })

  const start30 = new Date(now)
  start30.setDate(now.getDate() - 30)
  const byCategoryMap = new Map()
  for (const e of expenses) {
    const ed = new Date(e.date)
    if (ed >= start30) {
      byCategoryMap.set(e.category, (byCategoryMap.get(e.category) || 0) + Math.round(effectiveSpendAmount(e) * 100))
    }
  }
  const byCategory = Array.from(byCategoryMap.entries())
    .filter(([, cents]) => cents > 0)
    .map(([name, cents]) => ({ name, value: cents / 100 }))

  const byMerchantMap = new Map()
  for (const e of expenses) {
    const ed = new Date(e.date)
    if (ed >= start30 && e.vendor) {
      byMerchantMap.set(e.vendor, (byMerchantMap.get(e.vendor) || 0) + Math.round(effectiveSpendAmount(e) * 100))
    }
  }
  const byMerchant = Array.from(byMerchantMap.entries())
    .filter(([, cents]) => cents > 0)
    .map(([name, cents]) => ({ name, value: cents / 100 }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10)

  const curMonth = now.getUTCMonth()
  const curYear = now.getUTCFullYear()
  const prevMonth = (curMonth + 11) % 12
  const prevYear = prevMonth === 11 ? curYear - 1 : curYear
  const categories = Array.from(new Set(expenses.map((e) => e.category)))
  const categoryBarData = categories.map((cat) => {
    const current = expenses
      .filter((e) => e.category === cat && new Date(e.date).getUTCMonth() === curMonth && new Date(e.date).getUTCFullYear() === curYear)
      .reduce((s, e) => s + Math.round(effectiveSpendAmount(e) * 100), 0) / 100
    const previous = expenses
      .filter((e) => e.category === cat && new Date(e.date).getUTCMonth() === prevMonth && new Date(e.date).getUTCFullYear() === prevYear)
      .reduce((s, e) => s + Math.round(effectiveSpendAmount(e) * 100), 0) / 100
    return { category: cat, current, previous }
  })

  return { monthly: monthlyTotals, weekly: weeklyTotals, byCategory, byMerchant, comparison: categoryBarData }
}

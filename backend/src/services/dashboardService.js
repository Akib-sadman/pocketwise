import { listAccounts } from '../repositories/accounts.js'
import { getMonthlySummary } from '../repositories/transactions.js'
import { listHouseholdsForUser } from '../repositories/households.js'
import { listHouseholdBills } from './householdBillsService.js'
import { listBills as listPersonalBills } from './billsService.js'
import { sumUserBalance } from './accountTotalsService.js'





function currentPeriod() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

function previousPeriod() {
  const now = new Date()



  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
  const month = String(prev.getUTCMonth() + 1).padStart(2, '0')
  return `${prev.getUTCFullYear()}-${month}-01`
}






function dayOfMonthFromDateString(dateStr) {
  return Number(dateStr.slice(8, 10))
}































export async function getAllUpcomingBillsForUser(userId) {
  const households = await listHouseholdsForUser(userId)
  const [householdBillLists, personalBills] = await Promise.all([
    Promise.all(
      households.map(async (h) => {
        const bills = await listHouseholdBills(h.id)
        return bills
          .filter((b) => b.isActive && !b.paidThisPeriod)
          .map((b) => ({
            id: b.id,
            name: b.name,
            category: b.category,
            amount: b.amount,
            dueDay: b.dueDay,
            householdId: h.id,
            householdName: h.name,
            personal: false,
          }))
      })
    ),
    listPersonalBills(userId),
  ])

  const personalUpcoming = personalBills
    .filter((b) => b.isActive && !b.paid)
    .map((b) => ({
      id: b.id,
      name: b.name,
      category: b.category,
      amount: b.amount,
      dueDay: b.recurrence === 'monthly' ? b.dueDay : dayOfMonthFromDateString(b.dueDate),
      recurrence: b.recurrence,
      dueDate: b.dueDate,
      householdId: null,
      householdName: null,
      personal: true,
    }))

  return [...householdBillLists.flat(), ...personalUpcoming].sort((a, b) => a.dueDay - b.dueDay)
}













const UPCOMING_BILLS_DISPLAY_LIMIT = 5

export async function getDashboardSummary(userId) {
  const [accounts, monthly, previousMonthly, allUpcomingBills] = await Promise.all([
    listAccounts(userId),
    getMonthlySummary(userId, currentPeriod()),
    getMonthlySummary(userId, previousPeriod()),
    getAllUpcomingBillsForUser(userId),
  ])







  const activeAccounts = accounts.filter((a) => a.isActive)






  const availableBalance = await sumUserBalance(userId, activeAccounts)






  const expenseChangePercent =
    previousMonthly.expenses > 0 ? Math.round(((monthly.expenses - previousMonthly.expenses) / previousMonthly.expenses) * 100) : null

  return {
    availableBalance,
    accountCount: activeAccounts.length,
    monthIncome: monthly.income,
    monthExpenses: monthly.expenses,
    // Income minus spending, so it includes what was put into savings; monthSaved says how much of it that was.
    monthSavings: monthly.income - monthly.expenses,
    monthSaved: monthly.saved,
    previousMonthExpenses: previousMonthly.expenses,
    expenseChangePercent,
    upcomingBills: allUpcomingBills.slice(0, UPCOMING_BILLS_DISPLAY_LIMIT),
    upcomingBillsTotalCount: allUpcomingBills.length,

    upcomingBillsTotalAmount: allUpcomingBills.reduce((sum, b) => sum + Math.round(b.amount * 100), 0) / 100,
  }
}

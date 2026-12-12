import {
  createBill as createBillRepo,
  findBillById,
  listBillsForUser,
  updateBill as updateBillRepo,
  deleteBill as deleteBillRepo,
  listPaymentsForBills,
  recordPayment,
  findPayment,
  deletePayment,
} from '../repositories/bills.js'

class BillNotFoundError extends Error {
  constructor() {
    super('Bill not found')
    this.name = 'BillNotFoundError'
    this.status = 404
  }
}

class BillFieldMismatchError extends Error {
  constructor(message) {
    super(message)
    this.name = 'BillFieldMismatchError'
    this.status = 400
  }
}

class BillAlreadyPaidError extends Error {
  constructor() {
    super('This bill is already marked paid for that period')
    this.name = 'BillAlreadyPaidError'
    this.status = 400
  }
}

class BillPaymentNotFoundError extends Error {
  constructor() {
    super('No payment recorded for that period')
    this.name = 'BillPaymentNotFoundError'
    this.status = 404
  }
}

function todayString(now) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-${day}`
}

function currentMonthPeriod(now) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

function daysBetween(fromDateStr, toDateStr) {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number)
  const [ty, tm, td] = toDateStr.split('-').map(Number)
  const fromUTC = Date.UTC(fy, fm - 1, fd)
  const toUTC = Date.UTC(ty, tm - 1, td)
  return Math.round((toUTC - fromUTC) / 86_400_000)
}

function clampDueDay(year, month, dueDay) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return Math.min(dueDay, daysInMonth)
}

function currentCycleDueDate(dueDay, now) {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth() + 1
  const day = clampDueDay(year, month, dueDay)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// A monthly bill is paid per calendar month, whatever day of it the client names.
function monthlyPeriod(period, now) {
  return period ? `${period.slice(0, 7)}-01` : currentMonthPeriod(now)
}

function periodForBill(bill, now) {
  return bill.recurrence === 'one_time' ? bill.dueDate : currentMonthPeriod(now)
}

function computeStatus(bill, paid, now) {
  const dueDate = bill.recurrence === 'monthly' ? currentCycleDueDate(bill.dueDay, now) : bill.dueDate
  const daysUntilDue = daysBetween(todayString(now), dueDate)
  return {
    dueDate,
    paid,
    daysUntilDue,
    isOverdue: bill.isActive && !paid && daysUntilDue < 0,
    isDueSoon: bill.isActive && !paid && daysUntilDue >= 0 && daysUntilDue <= 7,
  }
}

async function getBillScopedToUser(userId, billId) {
  const bill = await findBillById(billId)
  if (!bill || bill.userId !== userId) throw new BillNotFoundError()
  return bill
}

export async function createBill(userId, data) {
  return createBillRepo(userId, data)
}

export async function listBills(userId, now = new Date()) {
  const bills = await listBillsForUser(userId)
  const payments = await listPaymentsForBills(bills.map((b) => b.id))

  return bills.map((bill) => {
    const period = periodForBill(bill, now)
    const currentPayment = payments.find((p) => p.billId === bill.id && p.period === period)
    return {
      ...bill,
      ...computeStatus(bill, Boolean(currentPayment), now),
      currentPayment: currentPayment || null,
    }
  })
}

export async function updateBill(userId, billId, data) {
  const bill = await getBillScopedToUser(userId, billId)
  if (data.dueDay != null && bill.recurrence !== 'monthly') {
    throw new BillFieldMismatchError('dueDay can only be set on a monthly bill')
  }
  if (data.dueDate != null && bill.recurrence !== 'one_time') {
    throw new BillFieldMismatchError('dueDate can only be set on a one_time bill')
  }
  return updateBillRepo(billId, data)
}

export async function deleteBill(userId, billId) {
  await getBillScopedToUser(userId, billId)
  return deleteBillRepo(billId)
}

export async function payBill(userId, billId, { period, amount } = {}, now = new Date()) {
  const bill = await getBillScopedToUser(userId, billId)
  const targetPeriod = bill.recurrence === 'one_time' ? bill.dueDate : monthlyPeriod(period, now)
  const payment = await recordPayment(billId, amount ?? bill.amount, targetPeriod)
  if (!payment) throw new BillAlreadyPaidError()
  return payment
}

export async function undoBillPayment(userId, billId, period, now = new Date()) {
  const bill = await getBillScopedToUser(userId, billId)
  const targetPeriod = bill.recurrence === 'one_time' ? bill.dueDate : monthlyPeriod(period, now)
  const existing = await findPayment(billId, targetPeriod)
  if (!existing) throw new BillPaymentNotFoundError()
  return deletePayment(billId, targetPeriod)
}

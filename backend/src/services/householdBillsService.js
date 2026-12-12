import {
  createBill,
  findBillById,
  listBillsForHousehold,
  updateBill as updateBillRepo,
  deleteBill as deleteBillRepo,
  listPaymentsForBills,
  recordPayment,
  findPayment,
  deletePayment,
} from '../repositories/householdBills.js'
import { HouseholdAuthError, canEditOthersSharedItems } from './householdAuthService.js'

function currentPeriod() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-01`
}

function normalizePeriod(period) {
  return period || currentPeriod()
}

async function getBillScopedToHousehold(householdId, billId) {
  const bill = await findBillById(billId)
  if (!bill || bill.householdId !== householdId) {
    throw new HouseholdAuthError('Bill not found', 404)
  }
  return bill
}

export async function createHouseholdBill(householdId, userId, data) {
  return createBill(householdId, userId, data)
}

export async function listHouseholdBills(householdId) {
  const bills = await listBillsForHousehold(householdId)
  const payments = await listPaymentsForBills(bills.map((b) => b.id))
  const period = currentPeriod()

  return bills.map((bill) => {
    const billPayments = payments.filter((p) => p.billId === bill.id)
    const currentPayment = billPayments.find((p) => p.period === period)
    return {
      ...bill,
      paidThisPeriod: Boolean(currentPayment),
      currentPayment: currentPayment || null,
      recentPayments: billPayments.slice(0, 6),
    }
  })
}

export async function updateHouseholdBill(householdId, billId, data) {
  await getBillScopedToHousehold(householdId, billId)
  return updateBillRepo(billId, data)
}

export async function deleteHouseholdBill(householdId, billId) {
  await getBillScopedToHousehold(householdId, billId)
  return deleteBillRepo(billId)
}

export async function payHouseholdBill(householdId, billId, userId, { period, amount } = {}) {
  const bill = await getBillScopedToHousehold(householdId, billId)
  const targetPeriod = normalizePeriod(period)
  const payment = await recordPayment(billId, userId, amount ?? bill.amount, targetPeriod)
  if (!payment) throw new HouseholdAuthError('This bill is already marked paid for that period', 400)
  return payment
}

export async function undoHouseholdBillPayment(householdId, billId, requesterId, requesterRole, period) {
  await getBillScopedToHousehold(householdId, billId)
  const targetPeriod = normalizePeriod(period)
  const existing = await findPayment(billId, targetPeriod)
  if (!existing) throw new HouseholdAuthError('No payment recorded for that period', 404)
  if (existing.paidBy !== requesterId && !canEditOthersSharedItems(requesterRole)) {
    throw new HouseholdAuthError('Only an adult member or above can undo another member\'s payment', 403)
  }
  return deletePayment(billId, targetPeriod)
}

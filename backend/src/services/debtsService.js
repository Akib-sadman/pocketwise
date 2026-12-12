import {
  createDebt as createDebtRepo,
  findDebtById,
  listDebtsForUser,
  updateDebt as updateDebtRepo,
  deleteDebt as deleteDebtRepo,
  listPaymentsForDebts,
  addPayment,
  findPaymentById,
  deletePayment,
} from '../repositories/debts.js'
import {
  computeFixedMonthlyPaymentCents,
  applyPayments,
  projectPayoff,
  addMonthsToDate,
  buildAmortizationSchedule,
} from '../lib/amortization.js'

class DebtNotFoundError extends Error {
  constructor() {
    super('Debt not found')
    this.name = 'DebtNotFoundError'
    this.status = 404
  }
}

class DebtPaymentNotFoundError extends Error {
  constructor() {
    super('Payment not found')
    this.name = 'DebtPaymentNotFoundError'
    this.status = 404
  }
}

function todayString(now) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-${day}`
}

function annualBpsOf(debt) {
  return Math.round(debt.interestRatePct * 100)
}

async function getDebtScopedToUser(userId, debtId) {
  const debt = await findDebtById(debtId)
  if (!debt || debt.userId !== userId) throw new DebtNotFoundError()
  return debt
}

export async function createDebt(userId, data) {
  return createDebtRepo(userId, data)
}

export async function listDebts(userId, now = new Date()) {
  const debts = await listDebtsForUser(userId)
  const payments = await listPaymentsForDebts(debts.map((d) => d.id))

  return debts.map((debt) => {
    const debtPayments = payments.filter((p) => p.debtId === debt.id)
    const principalCents = Math.round(debt.principal * 100)
    const annualBps = annualBpsOf(debt)

    const { remainingPrincipalCents, totalInterestPaidCents, totalPrincipalPaidCents, paymentsApplied } = applyPayments(
      principalCents,
      annualBps,
      debtPayments.map((p) => ({ amountCents: Math.round(p.amount * 100), paidAt: p.paidAt }))
    )

    const monthlyPaymentCents = computeFixedMonthlyPaymentCents(principalCents, annualBps, debt.termMonths)
    const { monthsRemaining, payoffPossible } = projectPayoff(remainingPrincipalCents, annualBps, monthlyPaymentCents)

    return {
      ...debt,
      monthlyPayment: monthlyPaymentCents / 100,
      remainingPrincipal: remainingPrincipalCents / 100,
      totalInterestPaid: totalInterestPaidCents / 100,
      totalPrincipalPaid: totalPrincipalPaidCents / 100,
      paymentsMade: paymentsApplied,
      isPaidOff: remainingPrincipalCents <= 0,
      payments: [...debtPayments].reverse(),
      nextScheduledDueDate: remainingPrincipalCents > 0 ? addMonthsToDate(debt.startDate, paymentsApplied + 1) : undefined,
      payoff:
        remainingPrincipalCents > 0
          ? {
              monthsRemaining,
              payoffPossible,
              projectedPayoffDate: payoffPossible ? addMonthsToDate(todayString(now), monthsRemaining) : undefined,
            }
          : undefined,
    }
  })
}

export async function updateDebt(userId, debtId, data) {
  await getDebtScopedToUser(userId, debtId)
  return updateDebtRepo(debtId, data)
}

export async function deleteDebt(userId, debtId) {
  await getDebtScopedToUser(userId, debtId)
  return deleteDebtRepo(debtId)
}

// paidAt is for callers inside the app (such as the sample data); the API's schema never lets a client set it.
export async function addDebtPayment(userId, debtId, { amount, note, idempotencyKey, paidAt }) {
  await getDebtScopedToUser(userId, debtId)
  return addPayment(debtId, amount, note, idempotencyKey, paidAt)
}

export async function removeDebtPayment(userId, debtId, paymentId) {
  await getDebtScopedToUser(userId, debtId)
  const payment = await findPaymentById(paymentId)
  if (!payment || payment.debtId !== debtId) throw new DebtPaymentNotFoundError()
  return deletePayment(paymentId)
}

export async function getAmortizationSchedule(userId, debtId) {
  const debt = await getDebtScopedToUser(userId, debtId)
  const principalCents = Math.round(debt.principal * 100)
  return buildAmortizationSchedule(principalCents, annualBpsOf(debt), debt.termMonths, debt.startDate).map((period) => ({
    period: period.period,
    dueDate: period.dueDate,
    payment: period.paymentCents / 100,
    principal: period.principalCents / 100,
    interest: period.interestCents / 100,
    remainingBalance: period.remainingBalanceCents / 100,
  }))
}

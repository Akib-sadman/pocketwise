
export function monthlyRateFromAnnualBps(annualBps) {
  return annualBps / 10_000 / 12
}

export function computeFixedMonthlyPaymentCents(principalCents, annualBps, termMonths) {
  const r = monthlyRateFromAnnualBps(annualBps)
  if (r === 0) return Math.round(principalCents / termMonths)
  const factor = Math.pow(1 + r, termMonths)
  return Math.round((principalCents * r * factor) / (factor - 1))
}

export function applyPayments(principalCents, annualBps, payments) {
  const r = monthlyRateFromAnnualBps(annualBps)
  let balance = principalCents
  let totalInterestCents = 0
  let totalPrincipalCents = 0

  for (const payment of payments) {
    const interestPortion = Math.round(balance * r)
    const principalPortion = Math.min(payment.amountCents - interestPortion, balance)
    balance = Math.max(0, balance - principalPortion)
    totalInterestCents += interestPortion
    totalPrincipalCents += principalPortion
  }

  return {
    remainingPrincipalCents: balance,
    totalInterestPaidCents: totalInterestCents,
    totalPrincipalPaidCents: totalPrincipalCents,
    paymentsApplied: payments.length,
  }
}

const MAX_PROJECTION_MONTHS = 1200 

export function projectPayoff(remainingPrincipalCents, annualBps, monthlyPaymentCents) {
  if (remainingPrincipalCents <= 0) return { monthsRemaining: 0, payoffPossible: true }

  const r = monthlyRateFromAnnualBps(annualBps)
  let balance = remainingPrincipalCents

  for (let month = 1; month <= MAX_PROJECTION_MONTHS; month++) {
    const interestPortion = Math.round(balance * r)
    if (monthlyPaymentCents <= interestPortion && r > 0) {
      return { monthsRemaining: null, payoffPossible: false }
    }
    const principalPortion = Math.min(monthlyPaymentCents - interestPortion, balance)
    balance = Math.max(0, balance - principalPortion)
    if (balance === 0) return { monthsRemaining: month, payoffPossible: true }
  }
  return { monthsRemaining: null, payoffPossible: false }
}

export function addMonthsToDate(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const targetMonthIndex = m - 1 + months
  const targetYear = y + Math.floor(targetMonthIndex / 12)
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const targetDay = Math.min(d, daysInTargetMonth)
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}

export function buildAmortizationSchedule(principalCents, annualBps, termMonths, startDate) {
  const r = monthlyRateFromAnnualBps(annualBps)
  const paymentCents = computeFixedMonthlyPaymentCents(principalCents, annualBps, termMonths)
  let balance = principalCents
  const schedule = []

  for (let period = 1; period <= termMonths; period++) {
    const interestPortion = Math.round(balance * r)
    const isFinalPeriod = period === termMonths
    const principalPortion = isFinalPeriod ? balance : Math.min(paymentCents - interestPortion, balance)
    const actualPaymentCents = isFinalPeriod ? principalPortion + interestPortion : paymentCents
    balance = Math.max(0, balance - principalPortion)
    schedule.push({
      period,
      dueDate: addMonthsToDate(startDate, period),
      paymentCents: actualPaymentCents,
      principalCents: principalPortion,
      interestCents: interestPortion,
      remainingBalanceCents: balance,
    })
  }

  return schedule
}

// Moves a YYYY-MM-DD billing date one cycle forward or back, clamping to the end of a shorter month
// (Jan 31 + 1 month = Feb 28/29).
export function shiftBillingDate(dateStr, billingCycle, direction) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const monthsDelta = (billingCycle === 'yearly' ? 12 : 1) * direction
  const index = y * 12 + (m - 1) + monthsDelta
  const year = Math.floor(index / 12)
  const month = index - year * 12
  const day = Math.min(d, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// The calendar month (or year) a date falls in, which is how payments are keyed.
function cycleKey(dateStr, billingCycle) {
  return billingCycle === 'yearly' ? dateStr.slice(0, 4) : dateStr.slice(0, 7)
}

// Paying a cycle moves the renewal date past it. Backfilling an older cycle leaves the date alone.
export function billingDateAfterPayment(nextBillingDate, billingCycle, paidPeriod) {
  const paidKey = cycleKey(paidPeriod, billingCycle)
  let next = nextBillingDate
  let moved = false
  while (cycleKey(next, billingCycle) <= paidKey) {
    next = shiftBillingDate(next, billingCycle, 1)
    moved = true
  }
  return moved ? next : null
}

// Undoing a payment restores the date it recorded, unless the date has been edited since: an edit is newer and wins.
// A payment from before that was recorded has only the date to go on, which is right unless paying left the date alone.
export function billingDateAfterUndo(nextBillingDate, billingCycle, undonePeriod, recordedDate = null) {
  if (recordedDate) {
    const setByPayment = billingDateAfterPayment(recordedDate, billingCycle, undonePeriod) ?? recordedDate
    return nextBillingDate === setByPayment && recordedDate !== nextBillingDate ? recordedDate : null
  }
  const previous = shiftBillingDate(nextBillingDate, billingCycle, -1)
  return cycleKey(previous, billingCycle) === cycleKey(undonePeriod, billingCycle) ? previous : null
}

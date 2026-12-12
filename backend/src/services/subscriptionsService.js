import {
  createSubscription as createSubscriptionRepo,
  findSubscriptionById,
  listSubscriptionsForUser,
  updateSubscription as updateSubscriptionRepo,
  deleteSubscription as deleteSubscriptionRepo,
  listPaymentsForSubscriptions,
  recordPayment,
  findPayment,
  deletePayment,
} from '../repositories/subscriptions.js'
import { listTransactionsSince, isSavings } from '../repositories/transactions.js'
import { listBillsForUser } from '../repositories/bills.js'
import { billingDateAfterPayment, billingDateAfterUndo } from '../lib/billingCycle.js'

class SubscriptionNotFoundError extends Error {
  constructor() {
    super('Subscription not found')
    this.name = 'SubscriptionNotFoundError'
    this.status = 404
  }
}

class SubscriptionAlreadyPaidError extends Error {
  constructor() {
    super('This subscription is already marked paid for that cycle')
    this.name = 'SubscriptionAlreadyPaidError'
    this.status = 400
  }
}

class SubscriptionPaymentNotFoundError extends Error {
  constructor() {
    super('No payment recorded for that cycle')
    this.name = 'SubscriptionPaymentNotFoundError'
    this.status = 404
  }
}

function currentDateString(now) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-${day}`
}

function cycleFor(billingCycle, period, now) {
  const truncateTo = billingCycle === 'yearly' ? 'year' : 'month'
  return { truncateTo, period: period || currentDateString(now) }
}

async function getSubscriptionScopedToUser(userId, subscriptionId) {
  const subscription = await findSubscriptionById(subscriptionId)
  if (!subscription || subscription.userId !== userId) throw new SubscriptionNotFoundError()
  return subscription
}

export async function createSubscription(userId, data) {
  return createSubscriptionRepo(userId, data)
}

export async function listSubscriptions(userId, now = new Date()) {
  const subscriptions = await listSubscriptionsForUser(userId)
  const payments = await listPaymentsForSubscriptions(subscriptions.map((s) => s.id))

  return subscriptions.map((subscription) => {
    const { truncateTo, period } = cycleFor(subscription.billingCycle, undefined, now)
    const cyclePeriod = truncateTo === 'year' ? `${period.slice(0, 4)}-01-01` : `${period.slice(0, 7)}-01`
    const subscriptionPayments = payments.filter((p) => p.subscriptionId === subscription.id)
    const currentPayment = subscriptionPayments.find((p) => p.period === cyclePeriod)
    return {
      ...subscription,
      paidForCurrentCycle: Boolean(currentPayment),
      currentPayment: currentPayment || null,
      recentPayments: subscriptionPayments.slice(0, 6),
    }
  })
}

export async function updateSubscription(userId, subscriptionId, data) {
  await getSubscriptionScopedToUser(userId, subscriptionId)
  return updateSubscriptionRepo(subscriptionId, data)
}

export async function deleteSubscription(userId, subscriptionId) {
  await getSubscriptionScopedToUser(userId, subscriptionId)
  return deleteSubscriptionRepo(subscriptionId)
}

export async function paySubscription(userId, subscriptionId, { period, amount } = {}, now = new Date()) {
  const subscription = await getSubscriptionScopedToUser(userId, subscriptionId)
  const { truncateTo, period: targetPeriod } = cycleFor(subscription.billingCycle, period, now)
  const payment = await recordPayment(subscriptionId, amount ?? subscription.amount, targetPeriod, truncateTo, subscription.nextBillingDate)
  if (!payment) throw new SubscriptionAlreadyPaidError()
  const next = subscription.nextBillingDate && billingDateAfterPayment(subscription.nextBillingDate, subscription.billingCycle, targetPeriod)
  if (next) await updateSubscriptionRepo(subscriptionId, { nextBillingDate: next })
  return payment
}

export async function undoSubscriptionPayment(userId, subscriptionId, period, now = new Date()) {
  const subscription = await getSubscriptionScopedToUser(userId, subscriptionId)
  const { truncateTo, period: targetPeriod } = cycleFor(subscription.billingCycle, period, now)
  const existing = await findPayment(subscriptionId, targetPeriod, truncateTo)
  if (!existing) throw new SubscriptionPaymentNotFoundError()
  const removed = await deletePayment(subscriptionId, targetPeriod, truncateTo)
  const previous = subscription.nextBillingDate && billingDateAfterUndo(subscription.nextBillingDate, subscription.billingCycle, targetPeriod, existing.previousBillingDate)
  if (previous) await updateSubscriptionRepo(subscriptionId, { nextBillingDate: previous })
  return removed
}

const LOOKBACK_DAYS = 400 
const MIN_OCCURRENCES = 2
const MONTHLY_INTERVAL_DAYS = [25, 35]
const YEARLY_INTERVAL_DAYS = [350, 380]

function daysBetweenInstants(a, b) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000)
}

function classifyIntervals(deltas) {
  if (deltas.every((d) => d >= MONTHLY_INTERVAL_DAYS[0] && d <= MONTHLY_INTERVAL_DAYS[1])) return 'monthly'
  if (deltas.every((d) => d >= YEARLY_INTERVAL_DAYS[0] && d <= YEARLY_INTERVAL_DAYS[1])) return 'yearly'
  return null
}

function addToDate(dateStr, { months = 0, years = 0 }) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const targetMonthIndex = m - 1 + months
  const targetYear = y + years + Math.floor(targetMonthIndex / 12)
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const targetDay = Math.min(d, daysInTargetMonth)
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}

function normalizedVendorKey(vendor) {
  return (vendor || '').trim().toLowerCase()
}

export async function detectRecurringCharges(userId, now = new Date()) {
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000)
  const [transactions, existingSubscriptions, existingBills] = await Promise.all([
    listTransactionsSince(userId, since),
    listSubscriptionsForUser(userId),
    listBillsForUser(userId),
  ])
  // A charge already tracked as a bill is a known recurring payment, whatever its amount drifts to.
  const billNames = new Set(existingBills.map((b) => normalizedVendorKey(b.name)))

  const alreadyTracked = new Set(
    existingSubscriptions.map((s) => `${normalizedVendorKey(s.provider || s.name)}|${Math.round(s.amount * 100)}`)
  )

  const groups = new Map()
  for (const t of transactions) {
    // A monthly saving is regular, but it is not a subscription.
    if (t.type !== 'expense' || isSavings(t)) continue
    const vendorKey = normalizedVendorKey(t.vendor)
    if (!vendorKey) continue
    const amountCents = Math.round(t.amount * 100)
    const key = `${vendorKey}|${amountCents}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }

  const candidates = []
  for (const [key, group] of groups) {
    if (group.length < MIN_OCCURRENCES) continue
    if (alreadyTracked.has(key) || billNames.has(key.slice(0, key.lastIndexOf('|')))) continue

    const sorted = [...group].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    const deltas = []
    for (let i = 1; i < sorted.length; i++) {
      deltas.push(daysBetweenInstants(sorted[i - 1].date, sorted[i].date))
    }
    const billingCycle = classifyIntervals(deltas)
    if (!billingCycle) continue

    const last = sorted[sorted.length - 1]
    const lastOccurrenceDate = currentDateString(new Date(last.date))
    const suggestedNextBillingDate =
      billingCycle === 'monthly' ? addToDate(lastOccurrenceDate, { months: 1 }) : addToDate(lastOccurrenceDate, { years: 1 })

    candidates.push({
      vendor: last.vendor,
      amount: last.amount,
      category: last.category,
      billingCycle,
      occurrenceCount: sorted.length,
      lastOccurrenceDate,
      suggestedNextBillingDate,
    })
  }

  return candidates.sort((a, b) => b.occurrenceCount - a.occurrenceCount)
}

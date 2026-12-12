import {
  createSubscription,
  findSubscriptionById,
  listSubscriptionsForHousehold,
  updateSubscription as updateSubscriptionRepo,
  deleteSubscription as deleteSubscriptionRepo,
  listPaymentsForSubscriptions,
  recordPayment,
  findPayment,
  deletePayment,
} from '../repositories/householdSubscriptions.js'
import { HouseholdAuthError, canEditOthersSharedItems } from './householdAuthService.js'
import { billingDateAfterPayment, billingDateAfterUndo } from '../lib/billingCycle.js'

function currentDateString() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-${day}`
}

function cycleFor(billingCycle, period) {
  const truncateTo = billingCycle === 'yearly' ? 'year' : 'month'
  return { truncateTo, period: period || currentDateString() }
}

async function getSubscriptionScopedToHousehold(householdId, subscriptionId) {
  const subscription = await findSubscriptionById(subscriptionId)
  if (!subscription || subscription.householdId !== householdId) {
    throw new HouseholdAuthError('Subscription not found', 404)
  }
  return subscription
}

export async function createHouseholdSubscription(householdId, userId, data) {
  return createSubscription(householdId, userId, data)
}

export async function listHouseholdSubscriptions(householdId) {
  const subscriptions = await listSubscriptionsForHousehold(householdId)
  const payments = await listPaymentsForSubscriptions(subscriptions.map((s) => s.id))

  return subscriptions.map((subscription) => {
    const { truncateTo, period } = cycleFor(subscription.billingCycle)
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

export async function updateHouseholdSubscription(householdId, subscriptionId, data) {
  await getSubscriptionScopedToHousehold(householdId, subscriptionId)
  return updateSubscriptionRepo(subscriptionId, data)
}

export async function deleteHouseholdSubscription(householdId, subscriptionId) {
  await getSubscriptionScopedToHousehold(householdId, subscriptionId)
  return deleteSubscriptionRepo(subscriptionId)
}

export async function payHouseholdSubscription(householdId, subscriptionId, userId, { period, amount } = {}) {
  const subscription = await getSubscriptionScopedToHousehold(householdId, subscriptionId)
  const { truncateTo, period: targetPeriod } = cycleFor(subscription.billingCycle, period)
  const payment = await recordPayment(subscriptionId, userId, amount ?? subscription.amount, targetPeriod, truncateTo, subscription.nextBillingDate)
  if (!payment) throw new HouseholdAuthError('This subscription is already marked paid for that cycle', 400)
  const next = subscription.nextBillingDate && billingDateAfterPayment(subscription.nextBillingDate, subscription.billingCycle, targetPeriod)
  if (next) await updateSubscriptionRepo(subscriptionId, { nextBillingDate: next })
  return payment
}

export async function undoHouseholdSubscriptionPayment(householdId, subscriptionId, requesterId, requesterRole, period) {
  const subscription = await getSubscriptionScopedToHousehold(householdId, subscriptionId)
  const { truncateTo, period: targetPeriod } = cycleFor(subscription.billingCycle, period)
  const existing = await findPayment(subscriptionId, targetPeriod, truncateTo)
  if (!existing) throw new HouseholdAuthError('No payment recorded for that cycle', 404)
  if (existing.paidBy !== requesterId && !canEditOthersSharedItems(requesterRole)) {
    throw new HouseholdAuthError('Only an adult member or above can undo another member\'s payment', 403)
  }
  const removed = await deletePayment(subscriptionId, targetPeriod, truncateTo)
  const previous = subscription.nextBillingDate && billingDateAfterUndo(subscription.nextBillingDate, subscription.billingCycle, targetPeriod, existing.previousBillingDate)
  if (previous) await updateSubscriptionRepo(subscriptionId, { nextBillingDate: previous })
  return removed
}

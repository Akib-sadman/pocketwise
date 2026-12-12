import { listSharedTransactionsForHousehold } from '../repositories/transactions.js'
import { listMembers } from '../repositories/households.js'
import { listBillsForHousehold, listPaymentsForBills } from '../repositories/householdBills.js'
import { listSubscriptionsForHousehold, listPaymentsForSubscriptions } from '../repositories/householdSubscriptions.js'
import { listRecentContributionsForHousehold } from '../repositories/householdContributions.js'

export async function getHouseholdActivity(householdId, limit = 30) {
  const [transactions, members, bills, subscriptions, contributions] = await Promise.all([
    listSharedTransactionsForHousehold(householdId, { limit: 50 }),
    listMembers(householdId),
    listBillsForHousehold(householdId),
    listSubscriptionsForHousehold(householdId),
    listRecentContributionsForHousehold(householdId, 20),
  ])

  const nameByUserId = new Map(members.map((m) => [m.userId, m.name || m.email || 'Unknown']))
  const nameFor = (userId) => nameByUserId.get(userId) ?? 'Unknown'

  const billById = new Map(bills.map((b) => [b.id, b]))
  const subscriptionById = new Map(subscriptions.map((s) => [s.id, s]))

  const [billPayments, subscriptionPayments] = await Promise.all([
    listPaymentsForBills(bills.map((b) => b.id)),
    listPaymentsForSubscriptions(subscriptions.map((s) => s.id)),
  ])

  const events = [
    ...transactions.map((t) => ({
      id: `transaction-${t.id}`,
      type: 'transaction',
      occurredAt: t.date,
      actorName: nameFor(t.userId),
      description: t.vendor,
      amount: t.amount,
      transactionType: t.type,
    })),
    ...billPayments.map((p) => ({
      id: `bill_payment-${p.id}`,
      type: 'bill_payment',
      occurredAt: p.paidAt,
      actorName: nameFor(p.paidBy),
      description: `${billById.get(p.billId)?.name ?? 'A bill'} paid`,
      amount: p.amount,
    })),
    ...subscriptionPayments.map((p) => ({
      id: `subscription_payment-${p.id}`,
      type: 'subscription_payment',
      occurredAt: p.paidAt,
      actorName: nameFor(p.paidBy),
      description: `${subscriptionById.get(p.subscriptionId)?.name ?? 'A subscription'} paid`,
      amount: p.amount,
    })),
    ...contributions.map((c) => ({
      id: `contribution-${c.id}`,
      type: 'contribution',
      occurredAt: c.createdAt,
      actorName: nameFor(c.userId),
      description: c.note || `${nameFor(c.userId)}'s contribution`,
      amount: c.amount,
    })),
  ]

  events.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())

  return events.slice(0, limit)
}

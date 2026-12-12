
export class SettlementError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SettlementError'
    this.status = 500
  }
}

export function computeNetBalances(expenses, shares, settlements = []) {
  const balances = new Map()
  const bump = (groupMemberId, deltaCents) => balances.set(groupMemberId, (balances.get(groupMemberId) || 0) + deltaCents)

  for (const expense of expenses) bump(expense.paidBy, expense.amountCents)
  for (const share of shares) bump(share.groupMemberId, -share.shareCents)
  for (const settlement of settlements) {
    bump(settlement.fromMemberId, settlement.amountCents)
    bump(settlement.toMemberId, -settlement.amountCents)
  }

  return Array.from(balances.entries()).map(([groupMemberId, netCents]) => ({ groupMemberId, netCents }))
}

export function computeSettlementPlan(balances) {
  const totalCents = balances.reduce((sum, b) => sum + b.netCents, 0)
  if (totalCents !== 0) {
    throw new SettlementError(`Balances must sum to zero, got ${totalCents} - this indicates a bug in expense/share bookkeeping, not bad input`)
  }

  const creditors = balances.filter((b) => b.netCents > 0).map((b) => ({ ...b })).sort((a, b) => b.netCents - a.netCents)
  const debtors = balances.filter((b) => b.netCents < 0).map((b) => ({ groupMemberId: b.groupMemberId, netCents: -b.netCents })).sort((a, b) => b.netCents - a.netCents)

  const transfers = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i]
    const creditor = creditors[j]
    const amountCents = Math.min(debtor.netCents, creditor.netCents)
    if (amountCents > 0) {
      transfers.push({ fromMemberId: debtor.groupMemberId, toMemberId: creditor.groupMemberId, amountCents })
    }
    debtor.netCents -= amountCents
    creditor.netCents -= amountCents
    if (debtor.netCents === 0) i += 1
    if (creditor.netCents === 0) j += 1
  }

  return transfers
}

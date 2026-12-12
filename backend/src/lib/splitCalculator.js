
export class SplitValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SplitValidationError'
    this.status = 400
  }
}

export function computeEqualSplit(totalCents, memberIds) {
  if (memberIds.length === 0) throw new SplitValidationError('At least one member is required')
  const base = Math.floor(totalCents / memberIds.length)
  const remainder = totalCents - base * memberIds.length
  return memberIds.map((groupMemberId, index) => ({
    groupMemberId,
    shareCents: base + (index < remainder ? 1 : 0),
  }))
}

export function computeExactSplit(totalCents, shares) {
  if (shares.length === 0) throw new SplitValidationError('At least one member is required')
  const sum = shares.reduce((acc, s) => acc + s.amountCents, 0)
  if (sum !== totalCents) {
    throw new SplitValidationError(`Exact amounts must sum to the total (${totalCents}), got ${sum}`)
  }
  return shares.map((s) => ({ groupMemberId: s.groupMemberId, shareCents: s.amountCents }))
}

export function computePercentageSplit(totalCents, shares) {
  if (shares.length === 0) throw new SplitValidationError('At least one member is required')
  const totalPct = shares.reduce((acc, s) => acc + s.percentage, 0)
  if (Math.abs(totalPct - 100) > 1e-9) {
    throw new SplitValidationError(`Percentages must sum to 100, got ${totalPct}`)
  }
  const exact = shares.map((s) => (totalCents * s.percentage) / 100)
  const base = exact.map(Math.floor)
  let remainder = totalCents - base.reduce((acc, c) => acc + c, 0)
  // Leftover cents go to whoever lost the most to rounding down, never to a member who owes 0%.
  const receivers = shares
    .map((_, index) => index)
    .filter((index) => shares[index].percentage > 0)
    .sort((a, b) => exact[b] - base[b] - (exact[a] - base[a]) || a - b)
  for (let k = 0; remainder > 0; k++, remainder--) base[receivers[k % receivers.length]] += 1
  return shares.map((s, index) => ({ groupMemberId: s.groupMemberId, shareCents: base[index] }))
}

export function computeItemSplit(totalCents, items) {
  if (items.length === 0) throw new SplitValidationError('At least one item is required')
  const itemsTotal = items.reduce((acc, item) => acc + item.amountCents, 0)
  if (itemsTotal !== totalCents) {
    throw new SplitValidationError(`Item amounts must sum to the total (${totalCents}), got ${itemsTotal}`)
  }

  const totals = new Map()
  const order = []
  for (const item of items) {
    if (item.memberIds.length === 0) throw new SplitValidationError('Every item needs at least one assigned member')
    const itemShares = computeEqualSplit(item.amountCents, item.memberIds)
    for (const { groupMemberId, shareCents } of itemShares) {
      if (!totals.has(groupMemberId)) {
        totals.set(groupMemberId, 0)
        order.push(groupMemberId)
      }
      totals.set(groupMemberId, totals.get(groupMemberId) + shareCents)
    }
  }

  return order.map((groupMemberId) => ({ groupMemberId, shareCents: totals.get(groupMemberId) }))
}

export function computeSplitShares(splitType, totalCents, input) {
  if (splitType === 'equal') return computeEqualSplit(totalCents, input)
  if (splitType === 'exact') return computeExactSplit(totalCents, input)
  if (splitType === 'percentage') return computePercentageSplit(totalCents, input)
  if (splitType === 'item') return computeItemSplit(totalCents, input)
  throw new SplitValidationError(`Unknown split type: ${splitType}`)
}

interface OrderableBill {
  name: string
  isActive: boolean
  paid: boolean
  daysUntilDue: number
}

// Unpaid bills come first, soonest due first (overdue ones lead), then paid ones, then inactive ones. Ties by name.
export function sortBillsForDisplay<T extends OrderableBill>(bills: T[]): T[] {
  const rank = (b: OrderableBill) => (!b.isActive ? 2 : b.paid ? 1 : 0)
  return [...bills].sort((a, b) => {
    const byRank = rank(a) - rank(b)
    if (byRank !== 0) return byRank
    if (rank(a) === 0 && a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue
    return a.name.localeCompare(b.name)
  })
}

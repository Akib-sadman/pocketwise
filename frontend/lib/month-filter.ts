// Keeps the items dated in the same UTC calendar month as `now`. The server buckets everything by UTC month,
// so the family screens use the same boundary.
export function inCurrentMonth<T extends { date: string }>(items: T[], now: Date = new Date()): T[] {
  const y = now.getUTCFullYear()
  const m = now.getUTCMonth()
  return items.filter((t) => {
    const d = new Date(t.date)
    return !Number.isNaN(d.getTime()) && d.getUTCFullYear() === y && d.getUTCMonth() === m
  })
}

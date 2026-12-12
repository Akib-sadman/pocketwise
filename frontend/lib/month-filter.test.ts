import { describe, it, expect } from "vitest"
import { inCurrentMonth } from "./month-filter"

describe("inCurrentMonth", () => {
  const now = new Date("2026-12-02T10:00:00Z")
  it("keeps only items from the current month", () => {
    const items = [
      { id: "a", date: "2026-12-01T12:00:00.000Z" },
      { id: "b", date: "2026-11-30T12:00:00.000Z" },
      { id: "c", date: "2025-12-15T12:00:00.000Z" },
      { id: "d", date: "2026-12-31T23:59:59.000Z" },
    ]
    expect(inCurrentMonth(items, now).map((i) => i.id)).toEqual(["a", "d"])
  })
  it("ignores unparseable dates", () => {
    expect(inCurrentMonth([{ date: "nope" }], now)).toEqual([])
  })
})

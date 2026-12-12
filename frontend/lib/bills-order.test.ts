import { describe, it, expect } from "vitest"
import { sortBillsForDisplay } from "./bills-order"

const bill = (name: string, daysUntilDue: number, extra: Partial<{ paid: boolean; isActive: boolean }> = {}) => ({
  name,
  daysUntilDue,
  paid: false,
  isActive: true,
  ...extra,
})

describe("sortBillsForDisplay", () => {
  it("lists unpaid bills by how soon they are due, not alphabetically", () => {
    const sorted = sortBillsForDisplay([bill("Electricity", 23), bill("Car insurance", 18), bill("Internet", 1)])
    expect(sorted.map((b) => b.name)).toEqual(["Internet", "Car insurance", "Electricity"])
  })

  it("puts overdue bills first, then paid bills, then inactive ones", () => {
    const sorted = sortBillsForDisplay([
      bill("Rent", 30, { paid: true }),
      bill("Old plan", 2, { isActive: false }),
      bill("Water", 5),
      bill("Phone", -3),
    ])
    expect(sorted.map((b) => b.name)).toEqual(["Phone", "Water", "Rent", "Old plan"])
  })

  it("does not change the list it was given", () => {
    const original = [bill("B", 2), bill("A", 1)]
    sortBillsForDisplay(original)
    expect(original.map((b) => b.name)).toEqual(["B", "A"])
  })
})

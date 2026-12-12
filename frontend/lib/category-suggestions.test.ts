import { describe, it, expect } from "vitest"
import { suggestCategory } from "./category-suggestions"

const history = [
  { vendor: "Corner Stall", category: "groceries", type: "expense" as const, date: new Date("2026-01-01") },
  { vendor: "Corner Stall", category: "food", type: "expense" as const, date: new Date("2026-02-01") },
]

describe("suggestCategory", () => {
  it("prefers the category used most recently for the same payee", () => {
    expect(suggestCategory("corner stall", history)).toBe("food")
  })
  it("falls back to merchant keywords", () => {
    expect(suggestCategory("Uber trip", [])).toBe("transport")
    expect(suggestCategory("DESCO bill", [])).toBe("bills")
  })
  it("returns undefined when it cannot tell", () => {
    expect(suggestCategory("Zzz Unknown", [])).toBeUndefined()
    expect(suggestCategory("a", [])).toBeUndefined()
  })
})

import { describe, it, expect } from "vitest"
import { formatMoney } from "./currency"

describe("formatMoney", () => {
  it("puts the minus sign before the symbol", () => {
    expect(formatMoney(-17760, "৳")).toBe("−৳17,760")
  })
  it("rounds and shows plus only when asked", () => {
    expect(formatMoney(4200.4, "৳")).toBe("৳4,200")
    expect(formatMoney(4200, "৳", { showPlus: true })).toBe("+৳4,200")
    expect(formatMoney(0, "৳", { showPlus: true })).toBe("৳0")
  })
  it("shows cents when asked to be exact, and only when there are some", () => {
    expect(formatMoney(7.5, "৳", { exact: true })).toBe("৳7.50")
    expect(formatMoney(1234.56, "৳", { exact: true })).toBe("৳1,234.56")
    expect(formatMoney(-7.5, "৳", { exact: true })).toBe("−৳7.50")
    expect(formatMoney(8, "৳", { exact: true })).toBe("৳8")
    expect(formatMoney(7.5, "৳")).toBe("৳8")
  })
})

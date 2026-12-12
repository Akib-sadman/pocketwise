import { describe, it, expect } from "vitest"
import { vendorPrefix } from "./transaction-label"

describe("vendorPrefix", () => {
  it("separates the vendor from a description with a dot", () => {
    expect(vendorPrefix("Netflix", "Monthly plan")).toBe("Netflix · ")
  })
  it("has no dangling dot when the description is empty", () => {
    expect(vendorPrefix("Corner Store", "")).toBe("Corner Store")
    expect(vendorPrefix("Corner Store", undefined)).toBe("Corner Store")
    expect(vendorPrefix("Corner Store", "   ")).toBe("Corner Store")
  })
  it("shows nothing when the vendor repeats the description or is missing", () => {
    expect(vendorPrefix("Netflix", "Netflix")).toBeNull()
    expect(vendorPrefix("", "Rent")).toBeNull()
    expect(vendorPrefix(null, null)).toBeNull()
  })
})

import { describe, it, expect, vi } from "vitest"
import { renderHook, waitFor } from "@testing-library/react"
import { useMonthExpenses } from "./use-month-expenses"

const mockAxios = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("axios", () => ({ default: mockAxios }))

describe("useMonthExpenses", () => {
  it("returns this month's spending from the server summary", async () => {
    mockAxios.get.mockResolvedValueOnce({ data: { data: { monthExpenses: 1234.5 } } })
    const { result } = renderHook(() => useMonthExpenses())
    await waitFor(() => expect(result.current).toBe(1234.5))
    expect(mockAxios.get).toHaveBeenCalledWith(expect.stringContaining("/api/v1/dashboard/summary"), expect.anything())
  })

  it("falls back to 0 when the summary cannot be loaded", async () => {
    mockAxios.get.mockRejectedValueOnce(new Error("offline"))
    const { result } = renderHook(() => useMonthExpenses())
    await waitFor(() => expect(mockAxios.get).toHaveBeenCalled())
    expect(result.current).toBe(0)
  })
})

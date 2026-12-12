import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, waitFor, act } from "@testing-library/react"
import Insights from "./insights"

const { axiosGet, refreshReport, refreshForecast, expenseState } = vi.hoisted(() => ({
  axiosGet: vi.fn(),
  refreshReport: vi.fn(),
  refreshForecast: vi.fn(),
  expenseState: { current: { expenses: [] as unknown[] } },
}))

vi.mock("axios", () => ({ default: { get: axiosGet } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}))
vi.mock("./components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock("./contexts/reports-context", () => ({
  useReports: () => ({ state: { report: null, forecast: null }, refreshReport, refreshForecast }),
}))
vi.mock("./contexts/expense-context", () => ({ useExpense: () => ({ state: expenseState.current }) }))
vi.mock("@/components/insights/overview-tab", () => ({ InsightsOverview: () => null }))
vi.mock("@/components/insights/spending-tab", () => ({ InsightsSpending: () => null }))
vi.mock("@/components/insights/cash-flow-tab", () => ({ InsightsCashFlow: () => null }))
vi.mock("@/components/insights/reports-tab", () => ({ InsightsReports: () => null }))
vi.mock("./expense-history", () => ({ default: () => null }))
vi.mock("./accounts", () => ({ default: () => null }))

beforeEach(() => {
  vi.clearAllMocks()
  expenseState.current = { expenses: [] }
  axiosGet.mockResolvedValue({ data: { data: {} } })
})

describe("Insights page", () => {
  it("reloads the analytics cards when a transaction is added, edited or deleted", async () => {
    const { rerender } = render(<Insights />)
    await waitFor(() => expect(axiosGet).toHaveBeenCalledTimes(1))
    expect(refreshReport).toHaveBeenCalledTimes(1)

    expenseState.current = { expenses: [{ id: "new" }] }
    await act(async () => rerender(<Insights />))

    await waitFor(() => expect(axiosGet).toHaveBeenCalledTimes(2))
    expect(refreshReport).toHaveBeenCalledTimes(2)
    expect(refreshForecast).toHaveBeenCalledTimes(2)
  })
})

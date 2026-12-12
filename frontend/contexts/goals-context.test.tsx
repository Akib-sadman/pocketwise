import { describe, it, expect, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { GoalsProvider, useGoals } from "./goals-context"

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock("axios", () => ({ default: mockAxios }))
vi.mock("./auth-context", () => ({ useAuth: () => ({ state: { isAuthenticated: false } }) }))

function Probe() {
  const { addContribution } = useGoals()
  return (
    <div>
      <span data-testid="outcome" />
      <button
        onClick={async () => {
          const r = await addContribution("goal-1", { amount: 100 })
          document.querySelector('[data-testid="outcome"]')!.textContent = JSON.stringify(r)
        }}
      >
        Contribute
      </button>
    </div>
  )
}

describe("goal mutations", () => {
  it("still report success when the contribution saved but refreshing the list failed", async () => {
    mockAxios.post.mockResolvedValueOnce({ data: { data: {} } })
    mockAxios.get.mockRejectedValueOnce(new Error("network blip"))
    render(
      <GoalsProvider>
        <Probe />
      </GoalsProvider>
    )

    await userEvent.click(screen.getByText("Contribute"))

    await waitFor(() => expect(screen.getByTestId("outcome")).toHaveTextContent('"success":true'))
    expect(mockAxios.post).toHaveBeenCalledTimes(1)
  })

  it("reports failure when the contribution itself was rejected", async () => {
    mockAxios.post.mockRejectedValueOnce({ response: { data: { error: { message: "Goal not found" } } } })
    render(
      <GoalsProvider>
        <Probe />
      </GoalsProvider>
    )

    await userEvent.click(screen.getByText("Contribute"))

    await waitFor(() => expect(screen.getByTestId("outcome")).toHaveTextContent("Goal not found"))
  })
})

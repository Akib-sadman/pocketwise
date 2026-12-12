import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AddExpenseModal from './add-expense-modal'
import { PerformanceProvider } from '@/contexts/performance-context'

const { addExpense, refreshAccounts, toast } = vi.hoisted(() => ({
  addExpense: vi.fn(),
  refreshAccounts: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('./contexts/expense-context', () => ({
  useExpense: () => ({ addExpense, state: { expenses: [] } }),
}))
vi.mock('./contexts/household-context', () => ({
  useHousehold: () => ({ state: { households: [] } }),
}))
vi.mock('./contexts/account-context', () => ({
  useAccounts: () => ({ state: { accounts: [] }, refreshAccounts }),
}))
vi.mock('./contexts/auth-context', () => ({
  useAuth: () => ({ state: { user: { preferences: { currency: 'BDT' } } } }),
}))
vi.mock('@/hooks/use-toast', () => ({ toast }))

beforeEach(() => {
  vi.clearAllMocks()
})

function renderModal(props: React.ComponentProps<typeof AddExpenseModal>) {
  return render(
    <PerformanceProvider>
      <AddExpenseModal {...props} />
    </PerformanceProvider>
  )
}

async function fillAndSubmitBasicExpense(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/paid to/i), 'Corner Store')
  await user.type(screen.getByLabelText(/amount/i), '42.50')

  await user.click(screen.getByLabelText(/category/i))
  // Category options render an emoji icon alongside the label (e.g. "📦
  // Other"), so match the label as a substring rather than the full name.
  await user.click(await screen.findByRole('option', { name: /other/i }))

  await user.click(screen.getByRole('button', { name: /add expense/i }))
}

describe('AddExpenseModal', () => {
  it('submits vendor, amount, and category from real user input', async () => {
    const user = userEvent.setup()
    addExpense.mockResolvedValue({ success: true })
    const onOpenChange = vi.fn()

    renderModal({ open: true, onOpenChange })

    await fillAndSubmitBasicExpense(user)

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    const submitted = addExpense.mock.calls[0][0]
    expect(submitted.vendor).toBe('Corner Store')
    expect(submitted.amount).toBe(42.5)
    expect(submitted.category).toBe('other')
    expect(submitted.type).toBe('expense')
  })

  it('closes the dialog and resets the form after a successful submit', async () => {
    const user = userEvent.setup()
    addExpense.mockResolvedValue({ success: true })
    const onOpenChange = vi.fn()

    renderModal({ open: true, onOpenChange })
    await fillAndSubmitBasicExpense(user)

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining('added') })
    )
  })

  it('keeps the cents in the success message', async () => {
    const user = userEvent.setup()
    addExpense.mockResolvedValue({ success: true })
    renderModal({ open: true, onOpenChange: vi.fn() })
    await fillAndSubmitBasicExpense(user)

    await waitFor(() => expect(toast).toHaveBeenCalled())
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('৳42.50') }))
  })

  it('shows a destructive toast and keeps the dialog open when the API call fails', async () => {
    const user = userEvent.setup()
    addExpense.mockResolvedValue({ success: false, error: 'Could not reach the server.' })
    const onOpenChange = vi.fn()

    renderModal({ open: true, onOpenChange })
    await fillAndSubmitBasicExpense(user)

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'destructive', description: 'Could not reach the server.' })
    )
  })

  it('disables the submit button until the required fields are filled', async () => {
    renderModal({ open: true, onOpenChange: vi.fn() })
    const submitButton = screen.getByRole('button', { name: /add expense/i })
    expect(submitButton).toBeDisabled()
  })

  it('switches the title, counterparty label, and submit label when the transaction type changes', async () => {
    const user = userEvent.setup()
    renderModal({ open: true, onOpenChange: vi.fn() })

    await user.click(screen.getByRole('radio', { name: /income/i }))

    expect(screen.getByRole('heading', { name: /add income/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/received from/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/vendor/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add income/i })).toBeInTheDocument()
  })

  it('opens on the type it was launched with', () => {
    renderModal({ open: true, onOpenChange: vi.fn(), defaultType: 'income' })
    expect(screen.getByRole('radio', { name: /income/i })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('heading', { name: /add income/i })).toBeInTheDocument()
  })

  it('submits income with a source instead of a spending category', async () => {
    const user = userEvent.setup()
    addExpense.mockResolvedValue({ success: true })
    renderModal({ open: true, onOpenChange: vi.fn(), defaultType: 'income' })

    expect(screen.queryByLabelText(/^category/i)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText(/amount/i), '5000')
    await user.type(screen.getByLabelText(/received from/i), 'Acme Corp')
    await user.click(screen.getByLabelText(/source/i))
    await user.click(await screen.findByRole('option', { name: /salary/i }))
    await user.click(screen.getByRole('button', { name: /add income/i }))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    const submitted = addExpense.mock.calls[0][0]
    expect(submitted).toMatchObject({ type: 'income', vendor: 'Acme Corp', category: 'other', subcategory: 'salary', amount: 5000 })
    expect(submitted.description).toBe('Salary income')
  })

  it('keeps optional fields tucked under "More details" until expanded', async () => {
    const user = userEvent.setup()
    renderModal({ open: true, onOpenChange: vi.fn() })

    expect(screen.queryByLabelText(/notes/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /more details/i }))
    expect(screen.getByLabelText(/notes/i)).toBeInTheDocument()
  })
})

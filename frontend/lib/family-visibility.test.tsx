import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useShowFamilyFeatures } from './family-visibility'

const { mockUseAuth, mockUseHousehold } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUseHousehold: vi.fn(),
}))

vi.mock('@/contexts/auth-context', () => ({ useAuth: mockUseAuth }))
vi.mock('@/contexts/household-context', () => ({ useHousehold: mockUseHousehold }))

function setup(context: string[] | undefined, householdCount: number) {
  mockUseAuth.mockReturnValue({ state: { user: { onboarding: { answers: context ? { context } : null } } } })
  mockUseHousehold.mockReturnValue({ state: { households: Array(householdCount).fill({}) } })
}

function Probe() {
  return <span data-testid="result">{String(useShowFamilyFeatures())}</span>
}

describe('useShowFamilyFeatures', () => {
  it('shows family features when onboarding never recorded a context (legacy users)', () => {
    setup(undefined, 0)
    render(<Probe />)
    expect(screen.getByTestId('result')).toHaveTextContent('true')
  })

  it('shows family features when the user picked family or both', () => {
    setup(['family'], 0)
    render(<Probe />)
    expect(screen.getByTestId('result')).toHaveTextContent('true')
  })

  it('hides family features when personal-only and no household', () => {
    setup(['personal'], 0)
    render(<Probe />)
    expect(screen.getByTestId('result')).toHaveTextContent('false')
  })

  it('re-shows family features once a personal-only user actually has a household', () => {
    setup(['personal'], 1)
    render(<Probe />)
    expect(screen.getByTestId('result')).toHaveTextContent('true')
  })
})

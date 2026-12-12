import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import AuthGuard from './auth-guard'
import { AuthProvider } from '@/contexts/auth-context'
import { ThemeProvider } from '@/contexts/theme-context'

const { mockAxios, mockReplace, mockUsePathname } = vi.hoisted(() => ({
  mockAxios: {
    get: vi.fn(),
    post: vi.fn(),
    defaults: { timeout: 0 },
    interceptors: { response: { use: vi.fn() } },
  },
  mockReplace: vi.fn(),
  mockUsePathname: vi.fn(() => '/'),
}))

vi.mock('axios', () => ({ default: mockAxios }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: mockUsePathname,
}))

function renderGuard() {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <AuthGuard>
          <div>Dashboard content</div>
        </AuthGuard>
      </AuthProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockUsePathname.mockReturnValue('/')
})

describe('AuthGuard onboarding gate', () => {
  it('redirects to /onboarding instead of flashing dashboard content when onboarding is incomplete', async () => {
    mockAxios.get.mockResolvedValueOnce({
      data: { data: { user: { id: '1', email: 'a@b.com', onboarding: { completedAt: null } } } },
    })
    renderGuard()

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/onboarding'))
    expect(screen.queryByText('Dashboard content')).not.toBeInTheDocument()
  })

  it('renders children on the onboarding page itself, without redirecting', async () => {
    mockUsePathname.mockReturnValue('/onboarding')
    mockAxios.get.mockResolvedValueOnce({
      data: { data: { user: { id: '1', email: 'a@b.com', onboarding: { completedAt: null } } } },
    })
    renderGuard()

    await waitFor(() => expect(screen.getByText('Dashboard content')).toBeInTheDocument())
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('renders children directly once onboarding is complete', async () => {
    mockAxios.get.mockResolvedValueOnce({
      data: { data: { user: { id: '1', email: 'a@b.com', onboarding: { completedAt: '2026-01-01T00:00:00.000Z' } } } },
    })
    renderGuard()

    await waitFor(() => expect(screen.getByText('Dashboard content')).toBeInTheDocument())
    expect(mockReplace).not.toHaveBeenCalled()
  })
})

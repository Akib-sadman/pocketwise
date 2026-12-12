import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthProvider, useAuth, authErrorMessage, SERVER_UNREACHABLE_MESSAGE } from './auth-context'

const mockAxios = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  defaults: { timeout: 0 },
  interceptors: { response: { use: vi.fn() } },
}))

vi.mock('axios', () => ({ default: mockAxios }))

const testUser = {
  id: 'user-1',
  email: 'demo@example.com',
  name: 'Demo User',
  createdAt: '2026-01-01T00:00:00.000Z',
  preferences: { currency: 'BDT', theme: 'system', notifications: true, language: 'en' },
}

function Probe() {
  const { state, login, logout } = useAuth()
  return (
    <div>
      <span data-testid="loading">{String(state.isLoading)}</span>
      <span data-testid="authed">{String(state.isAuthenticated)}</span>
      <span data-testid="user-email">{state.user?.email ?? 'none'}</span>
      <button onClick={() => login('demo@example.com', 'password123')}>Log in</button>
      <button onClick={() => logout()}>Log out</button>
    </div>
  )
}

function renderAuth() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('AuthProvider session bootstrap', () => {
  it('authenticates on mount when the session check succeeds', async () => {
    mockAxios.get.mockResolvedValueOnce({ data: { data: { user: testUser } } })
    renderAuth()

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'))
    expect(screen.getByTestId('authed')).toHaveTextContent('true')
    expect(screen.getByTestId('user-email')).toHaveTextContent('demo@example.com')
  })

  it('stays logged out (without erroring) when there is no session', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockAxios.get.mockRejectedValueOnce({ response: { status: 401 } })
    renderAuth()

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'))
    expect(screen.getByTestId('authed')).toHaveTextContent('false')
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })
})

describe('login', () => {
  it('sets the authenticated user on a successful login', async () => {
    mockAxios.get.mockRejectedValueOnce({ response: { status: 401 } })
    mockAxios.post.mockResolvedValueOnce({ data: { data: { user: testUser } } })
    renderAuth()
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'))

    await userEvent.click(screen.getByText('Log in'))

    await waitFor(() => expect(screen.getByTestId('authed')).toHaveTextContent('true'))
    expect(screen.getByTestId('user-email')).toHaveTextContent('demo@example.com')
  })

  it('leaves the user logged out and surfaces the server error message on failure', async () => {
    mockAxios.get.mockRejectedValueOnce({ response: { status: 401 } })
    mockAxios.post.mockRejectedValueOnce({
      response: { data: { error: { message: 'Invalid email or password.' } } },
    })

    let loginResult: { success: boolean; error?: string } | undefined
    function LoginProbe() {
      const { login, state } = useAuth()
      return (
        <div>
          <span data-testid="authed">{String(state.isAuthenticated)}</span>
          <button
            onClick={async () => {
              loginResult = await login('demo@example.com', 'wrong-password')
            }}
          >
            Log in
          </button>
        </div>
      )
    }
    render(
      <AuthProvider>
        <LoginProbe />
      </AuthProvider>
    )
    await waitFor(() => expect(mockAxios.get).toHaveBeenCalled())

    await userEvent.click(screen.getByText('Log in'))

    await waitFor(() => expect(loginResult).toBeDefined())
    expect(loginResult).toEqual({ success: false, error: 'Invalid email or password.' })
    expect(screen.getByTestId('authed')).toHaveTextContent('false')
  })
})

describe('authErrorMessage', () => {
  it('prefers the message the API sent', () => {
    const error = { response: { status: 400, data: { error: { message: 'Invalid email or password.' } } } }
    expect(authErrorMessage(error, 'Login failed.')).toBe('Invalid email or password.')
  })

  it('reports the server as unreachable when there is no response', () => {
    expect(authErrorMessage(new Error('Network Error'), 'Login failed.')).toBe(SERVER_UNREACHABLE_MESSAGE)
  })

  it('reports the server as unreachable for a 5xx without an API message (proxy cannot reach the API)', () => {
    expect(authErrorMessage({ response: { status: 500, data: 'Internal Server Error' } }, 'Login failed.')).toBe(
      SERVER_UNREACHABLE_MESSAGE
    )
  })

  it('falls back to the generic message for other failures', () => {
    expect(authErrorMessage({ response: { status: 400, data: {} } }, 'Registration failed.')).toBe('Registration failed.')
  })
})

describe('logout', () => {
  it('clears the session locally even if the server request fails', async () => {
    mockAxios.get.mockResolvedValueOnce({ data: { data: { user: testUser } } })
    mockAxios.post.mockRejectedValueOnce(new Error('network down'))
    localStorage.setItem('pocketwise-data', 'stale')
    localStorage.setItem('pocketwise-user', 'stale')
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    renderAuth()
    await waitFor(() => expect(screen.getByTestId('authed')).toHaveTextContent('true'))

    await userEvent.click(screen.getByText('Log out'))

    await waitFor(() => expect(screen.getByTestId('authed')).toHaveTextContent('false'))
    expect(screen.getByTestId('user-email')).toHaveTextContent('none')
    expect(localStorage.getItem('pocketwise-data')).toBeNull()
    expect(localStorage.getItem('pocketwise-user')).toBeNull()
    consoleWarn.mockRestore()
  })
})

describe('two-factor login', () => {
  function TwoFactorProbe() {
    const { state, login, verifyTwoFactor } = useAuth() as any
    return (
      <div>
        <span data-testid="authed">{String(state.isAuthenticated)}</span>
        <span data-testid="user-email">{state.user?.email ?? 'none'}</span>
        <span data-testid="challenge" />
        <button
          onClick={async () => {
            const r = await login('demo@example.com', 'password123')
            document.querySelector('[data-testid="challenge"]')!.textContent = r.twoFactorChallenge ?? 'no-challenge'
          }}
        >
          Log in
        </button>
        <button onClick={() => verifyTwoFactor('challenge-1', '123456')}>Verify</button>
      </div>
    )
  }

  it('hands back the challenge instead of signing in, then verifyTwoFactor completes the sign-in', async () => {
    mockAxios.get.mockRejectedValueOnce({ response: { status: 401 } })
    mockAxios.post.mockResolvedValueOnce({ data: { data: { requiresTwoFactor: true, challengeToken: 'challenge-1' } } })
    mockAxios.post.mockResolvedValueOnce({ data: { data: { user: testUser } } })

    render(
      <AuthProvider>
        <TwoFactorProbe />
      </AuthProvider>
    )
    await waitFor(() => expect(mockAxios.get).toHaveBeenCalled())

    await userEvent.click(screen.getByText('Log in'))
    await waitFor(() => expect(screen.getByTestId('challenge')).toHaveTextContent('challenge-1'))
    expect(screen.getByTestId('authed')).toHaveTextContent('false')

    await userEvent.click(screen.getByText('Verify'))
    await waitFor(() => expect(screen.getByTestId('authed')).toHaveTextContent('true'))
    expect(screen.getByTestId('user-email')).toHaveTextContent('demo@example.com')
    expect(mockAxios.post).toHaveBeenLastCalledWith(
      expect.stringContaining('/auth/login/2fa'),
      { challengeToken: 'challenge-1', code: '123456' },
      expect.anything()
    )
  })
})

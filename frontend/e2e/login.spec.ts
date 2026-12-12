import { test, expect, type Page } from '@playwright/test'

// A fresh registration now correctly lands on /onboarding (completedAt is null)
// instead of the dashboard - walk the minimal path through it (personal-only,
// skip every optional question) to reach the dashboard for real.
async function completeOnboarding(page: Page) {
  await expect(page.getByText('How will you use Finance?')).toBeVisible()
  await page.getByText('Personal', { exact: true }).click()
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page.getByText('Tell us about your finances')).toBeVisible()
  await page.getByRole('button', { name: 'Skip' }).click()

  await expect(page.getByText('A few preferences')).toBeVisible()
  await page.getByRole('button', { name: 'Skip' }).click()

  await expect(page.getByText('Your dashboard is ready')).toBeVisible()
  await page.getByRole('button', { name: 'Go to Dashboard' }).click()
}

test('a new user can register, land on the dashboard, and reload while staying signed in', async ({ page }) => {
  const email = `e2e-login-${Date.now()}@example.com`

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign up' }).click()

  await page.locator('#name').fill('E2E Login User')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill('a-strong-enough-password')
  await page.locator('#confirmPassword').fill('a-strong-enough-password')
  await page.getByRole('button', { name: 'Create Account' }).click()

  await completeOnboarding(page)
  await expect(page.getByText('Welcome back, E2E Login User!')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Welcome back, E2E Login User!')).toBeVisible()
})

test('rejects the wrong password with a visible error, without navigating away', async ({ page }) => {
  const email = `e2e-wrongpass-${Date.now()}@example.com`

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign up' }).click()
  await page.locator('#name').fill('E2E Wrong Password')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill('a-strong-enough-password')
  await page.locator('#confirmPassword').fill('a-strong-enough-password')
  await page.getByRole('button', { name: 'Create Account' }).click()
  // Registration succeeded if onboarding appears - this test doesn't care about
  // onboarding itself, just that the account now exists for the login attempt below.
  await expect(page.getByText('How will you use Finance?')).toBeVisible()

  await page.context().clearCookies()
  await page.goto('/')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill('the-wrong-password')
  await page.getByRole('button', { name: 'Sign In' }).click()

  await expect(page.getByText(/invalid credentials/i)).toBeVisible()
  await expect(page.locator('#email')).toHaveValue(email)
})

import { test, expect } from '@playwright/test'

test('a logged-in user can add an expense through the real modal and see it reflected on the dashboard', async ({ page }) => {
  const email = `e2e-transaction-${Date.now()}@example.com`

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign up' }).click()
  await page.locator('#name').fill('E2E Transaction User')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill('a-strong-enough-password')
  await page.locator('#confirmPassword').fill('a-strong-enough-password')
  await page.getByRole('button', { name: 'Create Account' }).click()

  await expect(page.getByRole('heading', { name: 'How will you use Finance?' })).toBeVisible()
  await page.getByText('Personal', { exact: true }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Go to Dashboard' }).click()

  await expect(page.getByText('Welcome back, E2E Transaction User!')).toBeVisible()

  await page.getByRole('button', { name: 'Add transaction', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Expense', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  await dialog.locator('#vendor').fill('E2E Test Cafe')
  await dialog.locator('#amount').fill('42')

  // "Cafe" in the payee makes the modal suggest Food & Dining on its own.
  await expect(dialog.getByText('Suggested from payee')).toBeVisible()
  await expect(dialog.getByRole('combobox').filter({ hasText: 'Food & Dining' })).toBeVisible()

  await dialog.getByRole('button', { name: 'Add Expense' }).click()

  await expect(dialog).not.toBeVisible()
  await expect(page.getByText(/Expense added/i).first()).toBeVisible()

  await page.reload()
  await expect(page.getByText('৳42', { exact: false }).first()).toBeVisible()
})

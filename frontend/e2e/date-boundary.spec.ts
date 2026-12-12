import { test, expect } from '@playwright/test'

// 00:30 on 1 November in Dhaka is still 31 October in UTC, where the server buckets months.
test.use({ timezoneId: 'Asia/Dhaka' })

test('an expense added just after local midnight on the 1st is dated the 1st, not the day before', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-31T18:30:00.000Z') })
  const email = `e2e-date-${Date.now()}@example.com`

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign up' }).click()
  await page.locator('#name').fill('E2E Date User')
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
  await expect(page.getByText('Welcome back, E2E Date User!')).toBeVisible()

  await page.getByRole('button', { name: 'Add transaction', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Expense', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#vendor').fill('Midnight Rent')
  await dialog.locator('#amount').fill('500')
  await dialog.getByRole('button', { name: 'Add Expense' }).click()
  await expect(dialog).not.toBeVisible()

  const list = await page.request.get('/api/v1/spending-open')
  const stored = (await list.json()).data.find((e: any) => e.vendor === 'Midnight Rent')
  expect(stored.date).toBe('2026-11-01T12:00:00.000Z')
})

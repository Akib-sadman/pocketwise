import { test, expect } from '@playwright/test'
import { generate } from 'otplib'

test('an account with two-factor authentication on can finish signing in with its code', async ({ page }) => {
  const email = `e2e-2fa-${Date.now()}@example.com`
  const password = 'a-strong-enough-password'

  const registered = await page.request.post('/api/v1/auth/register', { data: { email, password, name: 'E2E TwoFactor' } })
  expect(registered.ok()).toBeTruthy()
  const userId = (await registered.json()).data.user.id

  const setup = await page.request.post(`/api/v1/users/${userId}/2fa/setup`)
  const { secret } = (await setup.json()).data
  const enabled = await page.request.post(`/api/v1/users/${userId}/2fa/enable`, { data: { code: await generate({ secret }) } })
  expect(enabled.ok()).toBeTruthy()
  await page.request.post('/api/v1/auth/logout')

  await page.goto('/')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: 'Sign In' }).click()

  await expect(page.getByRole('heading', { name: 'Two-factor authentication' })).toBeVisible()

  await page.locator('#twoFactorCode').fill('000000')
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByText('Invalid code')).toBeVisible()

  await page.locator('#twoFactorCode').fill(await generate({ secret }))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('heading', { name: 'Two-factor authentication' })).toBeHidden()
  await expect(page.getByText('Welcome back, E2E TwoFactor!').or(page.getByText('How will you use Finance?'))).toBeVisible()
})

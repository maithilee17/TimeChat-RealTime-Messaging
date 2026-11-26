import { expect } from '@playwright/test'

export async function registerUser(page, user) {
  await page.goto('/register')
  await page.getByPlaceholder('Your name').fill(user.displayName)
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('At least 8 characters').fill(user.password)
  await page.getByRole('button', { name: /create account/i }).click()
  await page.waitForURL('**/chat', { timeout: 10000 })
  await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible()
}

export async function loginUser(page, credentials) {
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(credentials.email)
  await page.getByPlaceholder('Your password').fill(credentials.password)
  await page.getByRole('button', { name: /sign in/i }).click()
  await page.waitForURL('**/chat', { timeout: 10000 })
  await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible()
}

export async function logoutUser(page) {
  const logoutPromise = page
    .waitForResponse(resp => resp.url().includes('/api/auth/logout'), { timeout: 5000 })
    .catch(() => null)
  await page.getByRole('button', { name: 'Log out' }).first().click()
  const logoutResp = await logoutPromise
  if (logoutResp) {
    console.info('LOGOUT STATUS:', logoutResp.status())
  } else {
    console.info('NO LOGOUT REQUEST CAPTURED')
  }
  await page.waitForURL(url => url.pathname === '/login' || url.pathname === '/register', {
    timeout: 10000
  })
}

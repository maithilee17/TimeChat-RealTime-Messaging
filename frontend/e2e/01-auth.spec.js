import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser, loginUser, logoutUser } from './helpers/auth.helper'

test.describe('Authentication & Session Management', () => {
  test('User can register with valid details and lands on /chat', async ({ page }) => {
    const user = generateUser('reg')
    await registerUser(page, user)
    await expect(page).toHaveURL(/\/chat/)
    await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible()
  })

  test('Registration displays error for short password', async ({ page }) => {
    await page.goto('/register')
    await page.getByPlaceholder('Your name').fill('Short Pass User')
    await page.getByPlaceholder('you@example.com').fill(`short.${Date.now()}@example.test`)
    await page.getByPlaceholder('At least 8 characters').fill('short')

    // HTML5 validation or submit prevents invalid short password
    await page.getByRole('button', { name: /create account/i }).click()
    const passwordInput = page.getByPlaceholder('At least 8 characters')
    const isValid = await passwordInput.evaluate(el => el.checkValidity())
    expect(isValid).toBe(false)
  })

  test('User can log in with existing credentials', async ({ page }) => {
    const user = generateUser('login')
    await registerUser(page, user)
    await logoutUser(page)

    await loginUser(page, user)
    await expect(page).toHaveURL(/\/chat/)
  })

  test('Login displays error banner for invalid credentials', async ({ page }) => {
    await page.goto('/login')
    await page.getByPlaceholder('you@example.com').fill(`unknown.${Date.now()}@example.test`)
    await page.getByPlaceholder('Your password').fill('WrongPassword123!')
    await page.getByRole('button', { name: /sign in/i }).click()

    const errorBanner = page.locator('.error-banner')
    await expect(errorBanner).toBeVisible({ timeout: 5000 })
    await expect(errorBanner).toContainText(/invalid/i)
  })

  test('Independent browser sessions maintain isolated authentication states', async ({
    browser
  }) => {
    const userA = generateUser('sessA')
    const userB = generateUser('sessB')

    // Context 1 for User A
    const contextA = await browser.newContext()
    const pageA = await contextA.newPage()
    await registerUser(pageA, userA)

    // Context 2 for User B
    const contextB = await browser.newContext()
    const pageB = await contextB.newPage()
    await registerUser(pageB, userB)

    // Navigate to profile in both contexts and verify identity
    await pageA.goto('/profile')
    await expect(pageA.getByRole('heading', { name: userA.displayName })).toBeVisible()

    await pageB.goto('/profile')
    await expect(pageB.getByRole('heading', { name: userB.displayName })).toBeVisible()

    // Clean up
    await contextA.close()
    await contextB.close()
  })

  test('Multi-tab logout synchronization via BroadcastChannel', async ({ browser }) => {
    const user = generateUser('multitab')
    const context = await browser.newContext()
    const tab1 = await context.newPage()
    const tab2 = await context.newPage()

    // Register on Tab 1
    await registerUser(tab1, user)

    // Tab 2 navigates to /chat and is authenticated
    await tab2.goto('/chat')
    await expect(tab2.getByRole('heading', { name: 'Messages' })).toBeVisible()

    // Logout on Tab 1
    await logoutUser(tab1)

    // Tab 2 automatically synchronizes logout within 5 seconds
    await tab2.waitForURL(url => url.pathname === '/login' || url.pathname === '/register', {
      timeout: 7000
    })

    await context.close()
  })
})

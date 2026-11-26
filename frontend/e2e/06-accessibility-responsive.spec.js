import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'

test.describe('Accessibility & Responsive Design', () => {
  test('Keyboard navigation: Escape key closes modal dialogs', async ({ page }) => {
    const user = generateUser('a11y')
    await registerUser(page, user)

    await page.goto('/chat')
    await page.getByRole('button', { name: 'New conversation' }).click()
    const modal = page.getByRole('dialog')
    await expect(modal).toBeVisible()

    // Pressing Escape closes the modal
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0, { timeout: 5000 })
  })

  test('Primary navigation has accessible role and labels', async ({ page }) => {
    const user = generateUser('a11ynav')
    await registerUser(page, user)

    const nav = page.locator('nav[aria-label="Primary"]')
    await expect(nav).toBeVisible()

    await expect(nav.getByRole('link', { name: /chats/i })).toBeVisible()
    await expect(nav.getByRole('link', { name: /scheduled/i })).toBeVisible()
    await expect(nav.getByRole('link', { name: /profile/i })).toBeVisible()
  })

  test('Responsive layout adapts seamlessly to mobile viewports', async ({ page }) => {
    // Set mobile viewport (iPhone SE dimensions)
    await page.setViewportSize({ width: 375, height: 667 })

    await page.goto('/login')
    await expect(page.locator('.mobile-brand')).toBeVisible()
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible()
  })
})

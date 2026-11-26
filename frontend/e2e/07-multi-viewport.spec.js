import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'

const VIEWPORTS = [
  { name: 'Compact Mobile (360x800)', width: 360, height: 800 },
  { name: 'Modern Smartphone (390x844)', width: 390, height: 844 },
  { name: 'Tablet Portrait (768x1024)', width: 768, height: 1024 },
  { name: 'Tablet Landscape (1024x768)', width: 1024, height: 768 },
  { name: 'Desktop Large (1440x900)', width: 1440, height: 900 }
]

test.describe('Multi-Viewport Responsive & Accessibility Verification', () => {
  for (const vp of VIEWPORTS) {
    test(`Viewport ${vp.name}: layout renders without horizontal overflow across all core pages`, async ({
      page
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })

      // 1. Check Login Page
      await page.goto('/login')
      await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible()
      const loginOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth <= window.innerWidth + 1
      })
      expect(loginOverflow).toBe(true)

      // 2. Register fresh user for this viewport test
      const vpUser = generateUser(`vp${vp.width}`)
      await registerUser(page, vpUser)

      // 3. Check Chat Page
      await page.goto('/chat')
      await page.waitForLoadState('networkidle')
      const chatOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth <= window.innerWidth + 1
      })
      expect(chatOverflow).toBe(true)
      await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible()

      // 4. Check Scheduled Page & Filter Tabs
      await page.goto('/scheduled')
      await page.waitForLoadState('networkidle')
      const scheduledOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth <= window.innerWidth + 1
      })
      expect(scheduledOverflow).toBe(true)

      const tabList = page.getByRole('tablist', { name: /filter by schedule status/i })
      await expect(tabList).toBeVisible()
      const allTab = page.getByRole('tab', { name: /all/i })
      await expect(allTab).toBeVisible()
      await expect(allTab).toHaveAttribute('aria-selected', 'true')

      // Test tab switching
      const upcomingTab = page.getByRole('tab', { name: /upcoming/i })
      await expect(upcomingTab).toBeVisible()
      await upcomingTab.click()
      await expect(upcomingTab).toHaveAttribute('aria-selected', 'true')

      // 5. Check Profile Page
      await page.goto('/profile')
      await page.waitForLoadState('networkidle')
      const profileOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth <= window.innerWidth + 1
      })
      expect(profileOverflow).toBe(true)
      await expect(page.getByRole('heading', { name: /profile & settings/i })).toBeVisible()
    })
  }
})

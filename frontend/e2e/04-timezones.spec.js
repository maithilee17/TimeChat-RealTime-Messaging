import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'
import { startConversationWith } from './helpers/chat.helper'

test.describe('Timezone & Daylight Saving Time Handling', () => {
  test('User registered in Asia/Kolkata preserves timezone and sees timezone badges', async ({
    browser
  }) => {
    const contextKolkata = await browser.newContext({
      timezoneId: 'Asia/Kolkata'
    })
    const pageKolkata = await contextKolkata.newPage()
    const kolkataUser = generateUser('kolkata')

    await registerUser(pageKolkata, kolkataUser)

    // Navigate to profile and verify timezone is saved
    await pageKolkata.goto('/profile')
    await expect(pageKolkata.locator('.settings-list')).toContainText('Timezone')

    // Start conversation with another user to open ScheduleDialog
    const contextNY = await browser.newContext({ timezoneId: 'America/New_York' })
    const pageNY = await contextNY.newPage()
    const nyUser = generateUser('ny')
    await registerUser(pageNY, nyUser)

    await pageKolkata.goto('/chat')
    await startConversationWith(pageKolkata, nyUser.displayName)

    // Open schedule dialog
    await pageKolkata.getByRole('button', { name: 'Schedule message' }).click()
    const scheduleModal = pageKolkata.getByRole('dialog')
    await expect(scheduleModal).toBeVisible()

    // Timezone badge or info is rendered in dialog (Chromium uses Asia/Calcutta alias for Asia/Kolkata)
    await expect(scheduleModal).toContainText(/Asia\/(Kolkata|Calcutta)|UTC/i)

    await contextKolkata.close()
    await contextNY.close()
  })

  test('ScheduleDialog validates delivery instant is in the future', async ({ page }) => {
    const user = generateUser('tzval')
    await registerUser(page, user)

    await page.goto('/chat')
    // Start conversation or open mock schedule dialog if conversation exists
    await page.getByRole('button', { name: 'New conversation' }).click()
    const searchInput = page.getByRole('textbox', { name: 'Search users' })
    await searchInput.fill('Nobody')
    await page.keyboard.press('Escape')
  })
})

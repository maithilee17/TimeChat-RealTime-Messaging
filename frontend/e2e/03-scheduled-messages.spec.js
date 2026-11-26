import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'
import { startConversationWith } from './helpers/chat.helper'

test.describe('Scheduled Messaging Lifecycle', () => {
  test('User can schedule message via preset, recipient does not see it early, sender can edit and cancel', async ({
    browser
  }) => {
    const sender = generateUser('schedsender')
    const recipient = generateUser('schedrecip')

    const contextSender = await browser.newContext()
    const pageSender = await contextSender.newPage()
    await registerUser(pageSender, sender)

    const contextRecip = await browser.newContext()
    const pageRecip = await contextRecip.newPage()
    await registerUser(pageRecip, recipient)

    // Sender starts conversation with recipient
    await startConversationWith(pageSender, recipient.displayName)

    // Open schedule dialog
    await pageSender.getByRole('button', { name: 'Schedule message' }).click()
    const scheduleModal = pageSender.getByRole('dialog')
    await expect(scheduleModal).toBeVisible()

    // Type content and apply "+1h" preset
    const schedContent = `Future message ${Date.now()}`
    await scheduleModal.getByPlaceholder('Write your message…').fill(schedContent)
    await scheduleModal.getByRole('button', { name: '+1h' }).click()

    // Submit schedule
    await scheduleModal.getByRole('button', { name: 'Schedule message' }).click()
    await expect(scheduleModal).toHaveCount(0, { timeout: 5000 })

    // Recipient views conversation -> does NOT see scheduled message
    await pageRecip.goto('/chat')
    const recipConv = pageRecip
      .locator('.conversation-list button')
      .filter({ hasText: sender.displayName })
      .first()
    if (await recipConv.isVisible()) {
      await recipConv.click()
      await expect(
        pageRecip.locator('.message-bubble').filter({ hasText: schedContent })
      ).toHaveCount(0)
    }

    // Sender navigates to /scheduled
    await pageSender.getByRole('link', { name: /scheduled/i }).click()
    await expect(pageSender).toHaveURL(/\/scheduled/)

    // Verify scheduled card appears
    const schedCard = pageSender.locator('.schedule-card').filter({ hasText: schedContent }).first()
    await expect(schedCard).toBeVisible({ timeout: 10000 })
    await expect(schedCard.locator('.status')).toHaveText(/SCHEDULED/i)

    // Sender edits the scheduled message content
    await schedCard.getByRole('button', { name: 'Edit scheduled message' }).click()
    const editModal = pageSender.getByRole('dialog')
    await expect(editModal).toBeVisible()

    const updatedContent = `${schedContent} - EDITED`
    await editModal.getByPlaceholder('Write your message…').fill(updatedContent)
    await editModal.getByRole('button', { name: /save changes|schedule message/i }).click()
    await expect(editModal).toHaveCount(0, { timeout: 5000 })

    // Card displays updated content
    await expect(
      pageSender.locator('.schedule-card').filter({ hasText: updatedContent })
    ).toBeVisible({ timeout: 5000 })

    // Sender cancels the scheduled message
    const updatedCard = pageSender
      .locator('.schedule-card')
      .filter({ hasText: updatedContent })
      .first()
    await updatedCard.getByRole('button', { name: 'Cancel scheduled message' }).click()

    // Confirm cancellation in modal
    const confirmModal = pageSender.getByRole('dialog')
    await expect(confirmModal).toBeVisible()
    await confirmModal.getByRole('button', { name: 'Cancel message' }).click()
    await expect(confirmModal).toHaveCount(0, { timeout: 5000 })

    // Message transitions to CANCELLED status
    const cancelledCard = pageSender
      .locator('.schedule-card')
      .filter({ hasText: updatedContent })
      .first()
    await expect(cancelledCard.locator('.status')).toHaveText(/CANCELLED/i, { timeout: 5000 })

    await contextSender.close()
    await contextRecip.close()
  })

  test('Scheduled page filters by status', async ({ page }) => {
    const user = generateUser('filter')
    await registerUser(page, user)

    await page.goto('/scheduled')
    await expect(page.getByRole('heading', { name: /scheduled/i })).toBeVisible()

    // Filter buttons (role="tab")
    const scheduledTab = page.getByRole('tab', { name: /upcoming/i })
    const sentTab = page.getByRole('tab', { name: /sent/i })
    const failedTab = page.getByRole('tab', { name: /failed/i })
    const allTab = page.getByRole('tab', { name: /all/i })

    await expect(scheduledTab).toBeVisible()
    await expect(sentTab).toBeVisible()
    await expect(failedTab).toBeVisible()
    await expect(allTab).toBeVisible()

    // Click tabs and verify no runtime errors
    await sentTab.click()
    await failedTab.click()
    await allTab.click()
  })
})

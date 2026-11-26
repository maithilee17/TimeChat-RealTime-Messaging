import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { generateUser } from './fixtures/test-data'
import { registerUser, loginUser } from './helpers/auth.helper'
import { startConversationWith } from './helpers/chat.helper'

const SCREENSHOT_DIR = path.resolve('e2e/screenshots/phase6c')

test.describe('Phase 6C Portfolio Screenshots', () => {
  test.beforeAll(async () => {
    if (!fs.existsSync(SCREENSHOT_DIR)) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
    }
  })

  test('Capture all required Phase 6C desktop and mobile screenshots', async ({ browser }) => {
    // 1. Prepare Sender and Recipient
    const sender = generateUser('p6c_alice')
    const recipient = generateUser('p6c_bob')

    // Register recipient in separate context
    const contextRecip = await browser.newContext()
    const pageRecip = await contextRecip.newPage()
    await registerUser(pageRecip, recipient)
    await contextRecip.close()

    // Setup desktop context for Alice (1440x900)
    const contextDesktop = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    })
    const pageDesktop = await contextDesktop.newPage()
    await registerUser(pageDesktop, sender)

    // Alice starts conversation with Bob
    await startConversationWith(pageDesktop, recipient.displayName)

    // Schedule Message 1: Project kickoff briefing (Scheduled for future)
    await pageDesktop.getByRole('button', { name: 'Schedule message' }).click()
    const schedModal1 = pageDesktop.getByRole('dialog')
    await expect(schedModal1).toBeVisible()

    await schedModal1
      .getByPlaceholder('Write your message…')
      .fill(
        'Good morning team! The Q4 roadmap presentation has been prepared. Please review the attached slides ahead of our 10 AM sync.'
      )
    await schedModal1.getByRole('button', { name: '+1h' }).click()
    await expect(schedModal1.locator('.schedule-confirmation-text')).toBeVisible()

    // 3. Desktop Schedule Create Dialog Screenshot (1440x900)
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-schedule-create-dialog.png'),
      fullPage: false
    })

    // Submit schedule 1
    await schedModal1.getByRole('button', { name: 'Schedule message' }).click()
    await expect(schedModal1).toHaveCount(0, { timeout: 5000 })

    // Schedule Message 2: Weekly architecture sync check-in
    await pageDesktop.getByRole('button', { name: 'Schedule message' }).click()
    const schedModal2 = pageDesktop.getByRole('dialog')
    await expect(schedModal2).toBeVisible()
    await schedModal2
      .getByPlaceholder('Write your message…')
      .fill(
        'Weekly architectural status report: Database failover drill completed successfully with zero message loss.'
      )
    await schedModal2.getByRole('button', { name: '+15m' }).click()
    await schedModal2.getByRole('button', { name: 'Schedule message' }).click()
    await expect(schedModal2).toHaveCount(0, { timeout: 5000 })

    // Schedule Message 3: To be marked FAILED for retry demonstration
    await pageDesktop.getByRole('button', { name: 'Schedule message' }).click()
    const schedModal3 = pageDesktop.getByRole('dialog')
    await expect(schedModal3).toBeVisible()
    await schedModal3
      .getByPlaceholder('Write your message…')
      .fill('Automated deployment notification: Service cluster migration will commence shortly.')
    await schedModal3.getByRole('button', { name: '+1h' }).click()
    await schedModal3.getByRole('button', { name: 'Schedule message' }).click()
    await expect(schedModal3).toHaveCount(0, { timeout: 5000 })

    // Schedule Message 4: To be marked SENT for delivery timestamp demonstration
    await pageDesktop.getByRole('button', { name: 'Schedule message' }).click()
    const schedModal4 = pageDesktop.getByRole('dialog')
    await expect(schedModal4).toBeVisible()
    await schedModal4
      .getByPlaceholder('Write your message…')
      .fill('Security patch 2026.11 has been successfully rolled out across all production pods.')
    await schedModal4.getByRole('button', { name: '+1h' }).click()
    await schedModal4.getByRole('button', { name: 'Schedule message' }).click()
    await expect(schedModal4).toHaveCount(0, { timeout: 5000 })

    // Navigate to /scheduled
    await pageDesktop.getByRole('link', { name: /scheduled/i }).click()
    await expect(pageDesktop).toHaveURL(/\/scheduled/)
    await expect(pageDesktop.locator('.schedule-card')).toHaveCount(4, { timeout: 10000 })

    // Now update database records for Message 3 (mark FAILED) and Message 4 (mark SENT)
    // using Docker exec psql or an API call so that summary counts and states reflect diverse statuses
    const updateSql = `
      UPDATE scheduled_messages 
      SET status = 'FAILED', attempts = 3, failure_reason = 'Delivery timeout: recipient peer connection closed unexpectedly after 3 retry cycles', failed_at = now() 
      WHERE content LIKE '%Automated deployment notification%';
      
      UPDATE scheduled_messages 
      SET status = 'SENT', delivered_at = now() - interval '5 minutes', attempts = 1 
      WHERE content LIKE '%Security patch 2026.11%';
    `
    const { execFileSync } = await import('node:child_process')
    try {
      execFileSync('docker', [
        'exec',
        'timechat-e2e-postgres',
        'psql',
        '-U',
        'timechat',
        '-d',
        'timechat_e2e',
        '-c',
        updateSql
      ])
    } catch (e) {
      console.warn('Docker exec failed:', e.message)
    }

    // Refresh page to reload state and summary
    await pageDesktop.reload()
    await expect(pageDesktop.locator('.schedule-card')).toHaveCount(4, { timeout: 10000 })

    // 1. Desktop Scheduled Dashboard (1440x900) - showing summary cards and cards
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-scheduled-dashboard.png'),
      fullPage: false
    })

    // 2. Desktop Scheduled Filter Selected (1440x900)
    // Click 'Upcoming' filter pill
    await pageDesktop.getByRole('tab', { name: /upcoming/i }).click()
    await expect(pageDesktop.locator('.schedule-card')).toHaveCount(2, { timeout: 5000 })
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-scheduled-filter-selected.png'),
      fullPage: false
    })

    // Reset to 'All'
    await pageDesktop.getByRole('tab', { name: /all/i }).click()
    await expect(pageDesktop.locator('.schedule-card')).toHaveCount(4, { timeout: 5000 })

    // 4. Desktop Schedule Edit Dialog (1440x900)
    // Find the first upcoming scheduled card and click Edit
    const firstSchedCard = pageDesktop
      .locator('.schedule-card')
      .filter({ hasText: 'Good morning team!' })
      .first()
    await firstSchedCard.getByRole('button', { name: 'Edit scheduled message' }).click()
    const editModal = pageDesktop.getByRole('dialog')
    await expect(editModal).toBeVisible()
    await expect(editModal.getByRole('heading', { name: 'Edit scheduled message' })).toBeVisible()
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-schedule-edit-dialog.png'),
      fullPage: false
    })
    // Close edit modal
    await editModal.getByRole('button', { name: 'Close dialog' }).click()
    await expect(editModal).toHaveCount(0, { timeout: 5000 })

    // 5. Desktop Scheduled Failed Card (1440x900)
    const failedCard = pageDesktop
      .locator('.schedule-card')
      .filter({ hasText: 'Automated deployment notification' })
      .first()
    await expect(failedCard.locator('.failure-banner')).toBeVisible()
    await expect(failedCard.locator('.status')).toHaveText(/FAILED/i)
    await failedCard.scrollIntoViewIfNeeded()
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-scheduled-failed-card.png'),
      fullPage: false
    })

    // 6. Desktop Retry Dialog (1440x900)
    await failedCard.getByRole('button', { name: 'Retry failed message' }).click()
    const retryModal = pageDesktop.getByRole('dialog')
    await expect(retryModal).toBeVisible()
    await expect(retryModal.getByRole('heading', { name: 'Retry failed message' })).toBeVisible()
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-retry-dialog.png'),
      fullPage: false
    })
    // Close retry modal
    await retryModal.getByRole('button', { name: 'Close dialog' }).click()
    await expect(retryModal).toHaveCount(0, { timeout: 5000 })

    // 7. Desktop Cancel Confirmation Dialog (1440x900)
    const cancelTargetCard = pageDesktop
      .locator('.schedule-card')
      .filter({ hasText: 'Weekly architectural status report' })
      .first()
    await cancelTargetCard.getByRole('button', { name: 'Cancel scheduled message' }).click()
    const cancelModal = pageDesktop.getByRole('dialog')
    await expect(cancelModal).toBeVisible()
    await expect(
      cancelModal.getByRole('heading', { name: 'Cancel scheduled message?' })
    ).toBeVisible()
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-cancel-confirmation-dialog.png'),
      fullPage: false
    })
    // Dismiss cancel modal
    await cancelModal.getByRole('button', { name: 'Keep message' }).click()
    await expect(cancelModal).toHaveCount(0, { timeout: 5000 })

    await contextDesktop.close()

    // 8, 9, 10: Mobile Viewports (390x844 - iPhone 14 standard)
    const contextMobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    })
    const pageMobile = await contextMobile.newPage()

    // Log in as sender (Alice) on mobile
    await loginUser(pageMobile, sender)
    await pageMobile.goto('/scheduled')
    await expect(pageMobile.getByRole('heading', { name: 'Scheduled' })).toBeVisible()
    await expect(pageMobile.locator('.schedule-card')).toHaveCount(4, { timeout: 10000 })

    // 8. Mobile Scheduled Dashboard (390x844)
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-scheduled-dashboard.png'),
      fullPage: false
    })

    // Open chat to show mobile schedule creation dialog
    await pageMobile.goto('/chat')
    const bobConv = pageMobile
      .locator('.conversation-list button')
      .filter({ hasText: recipient.displayName })
      .first()
    await expect(bobConv).toBeVisible({ timeout: 5000 })
    await bobConv.click()

    await pageMobile.getByRole('button', { name: 'Schedule message' }).click()
    const mobileSchedModal = pageMobile.getByRole('dialog')
    await expect(mobileSchedModal).toBeVisible()
    await mobileSchedModal
      .getByPlaceholder('Write your message…')
      .fill('Mobile scheduled check-in: Project milestone 3 is ready for staging review.')
    await mobileSchedModal.getByRole('button', { name: '+15m' }).click()

    // 9. Mobile Schedule Create Dialog (390x844)
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-schedule-create-dialog.png'),
      fullPage: false
    })
    await mobileSchedModal.getByRole('button', { name: 'Close dialog' }).click()
    await expect(mobileSchedModal).toHaveCount(0, { timeout: 5000 })

    // 10. Mobile Retry Dialog (390x844)
    await pageMobile.goto('/scheduled')
    const mobileFailedCard = pageMobile
      .locator('.schedule-card')
      .filter({ hasText: 'Automated deployment notification' })
      .first()
    await expect(mobileFailedCard).toBeVisible({ timeout: 8000 })
    await mobileFailedCard.getByRole('button', { name: 'Retry failed message' }).click()

    const mobileRetryModal = pageMobile.getByRole('dialog')
    await expect(mobileRetryModal).toBeVisible()

    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-retry-dialog.png'),
      fullPage: false
    })

    await contextMobile.close()
  })
})

import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'
import { startConversationWith, sendMessage } from './helpers/chat.helper'

const SCREENSHOT_DIR = path.resolve('e2e/screenshots/phase6d')

test.describe('Phase 6D Portfolio Screenshots', () => {
  test.beforeAll(async () => {
    if (!fs.existsSync(SCREENSHOT_DIR)) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
    }
  })

  test('Capture all 6 required Phase 6D screenshots', async ({ browser }) => {
    // 1. Prepare Users
    const userA = generateUser('p6d_alice')
    const userB = generateUser('p6d_bob')

    // Register User B in separate context
    const contextB = await browser.newContext()
    const pageB = await contextB.newPage()
    await registerUser(pageB, userB)

    // Register User A in desktop context (1440x900)
    const contextDesktop = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    })
    const pageDesktop = await contextDesktop.newPage()
    await registerUser(pageDesktop, userA)

    // 1. Desktop Profile Page (1440x900)
    await pageDesktop.goto('/profile')
    await expect(pageDesktop.getByRole('heading', { name: 'Profile & settings' })).toBeVisible()
    await expect(pageDesktop.locator('.settings-list')).toContainText('Timezone')
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-profile.png'),
      fullPage: false
    })

    // Alice connects with Bob to have chat dashboard populated
    await pageDesktop.goto('/chat')
    await startConversationWith(pageDesktop, userB.displayName)
    await sendMessage(
      pageDesktop,
      'Hello Bob! The Phase 6D code quality, linting, and accessibility review is complete.'
    )

    // Bob replies
    await pageB.goto('/chat')
    const bobConv = pageB
      .locator('.conversation-list button')
      .filter({ hasText: userA.displayName })
      .first()
    await expect(bobConv).toBeVisible({ timeout: 8000 })
    await bobConv.click()
    await sendMessage(
      pageB,
      'Excellent! Design token consistency, keyboard tabs, and profile view look pristine.'
    )
    await contextB.close()

    // 3. Desktop Chat Dashboard (1440x900)
    await expect(
      pageDesktop.locator('.message-bubble').filter({ hasText: 'look pristine' })
    ).toBeVisible({ timeout: 8000 })
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-chat-dashboard.png'),
      fullPage: false
    })

    // Schedule a message for Alice so /scheduled has cards
    await pageDesktop.getByRole('button', { name: 'Schedule message' }).click()
    const schedModal = pageDesktop.getByRole('dialog')
    await expect(schedModal).toBeVisible()
    await schedModal
      .getByPlaceholder('Write your message…')
      .fill('Automated check-in: Continuous integration pipeline and Spotless formatting verified.')
    await schedModal.getByRole('button', { name: '+1h' }).click()
    await schedModal.getByRole('button', { name: 'Schedule message' }).click()
    await expect(schedModal).toHaveCount(0, { timeout: 5000 })

    // 5. Desktop Scheduled Dashboard (1440x900)
    await pageDesktop.goto('/scheduled')
    await expect(pageDesktop.getByRole('heading', { name: 'Scheduled' })).toBeVisible()
    await expect(pageDesktop.locator('.schedule-card')).toBeVisible({ timeout: 8000 })
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-scheduled-dashboard.png'),
      fullPage: false
    })

    await contextDesktop.close()

    // Setup Mobile Context (390x844 - iPhone 14 standard)
    const contextMobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    })
    const pageMobile = await contextMobile.newPage()

    // Register mobile user
    const mobileUser = generateUser('p6d_mobile')
    await registerUser(pageMobile, mobileUser)

    // 2. Mobile Profile Page (390x844)
    await pageMobile.goto('/profile')
    await expect(pageMobile.getByRole('heading', { name: 'Profile & settings' })).toBeVisible()
    await expect(pageMobile.locator('.settings-list')).toContainText('Timezone')
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-profile.png'),
      fullPage: false
    })

    // Connect with Bob on mobile for active chat
    await pageMobile.goto('/chat')
    await startConversationWith(pageMobile, userB.displayName)
    await sendMessage(pageMobile, 'Mobile active conversation test with verified touch targets.')

    // 4. Mobile Active Conversation (390x844)
    await expect(pageMobile.locator('.chat-stage')).toBeVisible()
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-active-conversation.png'),
      fullPage: false
    })

    // Schedule a message on mobile so /scheduled is populated
    await pageMobile.getByRole('button', { name: 'Schedule message' }).click()
    const mobileSchedModal = pageMobile.getByRole('dialog')
    await expect(mobileSchedModal).toBeVisible()
    await mobileSchedModal
      .getByPlaceholder('Write your message…')
      .fill('Mobile scheduled notification')
    await mobileSchedModal.getByRole('button', { name: '+15m' }).click()
    await mobileSchedModal.getByRole('button', { name: 'Schedule message' }).click()
    await expect(mobileSchedModal).toHaveCount(0, { timeout: 5000 })

    // 6. Mobile Scheduled Dashboard (390x844)
    await pageMobile.goto('/scheduled')
    await expect(pageMobile.getByRole('heading', { name: 'Scheduled' })).toBeVisible()
    await expect(pageMobile.locator('.schedule-card')).toBeVisible({ timeout: 8000 })
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-scheduled-dashboard.png'),
      fullPage: false
    })

    await contextMobile.close()
  })
})

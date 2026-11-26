import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { generateUser } from './fixtures/test-data'
import { registerUser, loginUser } from './helpers/auth.helper'
import { sendMessage } from './helpers/chat.helper'

const SCREENSHOT_DIR = path.resolve('e2e/screenshots/phase6b')

test.describe('Phase 6B Portfolio Screenshots', () => {
  test.beforeAll(async () => {
    if (!fs.existsSync(SCREENSHOT_DIR)) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
    }
  })

  test('Capture all required desktop and mobile screenshots', async ({ browser }) => {
    // 1. Desktop Login (1440x900)
    const contextDesktop = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    })
    const pageDesktop = await contextDesktop.newPage()

    await pageDesktop.goto('/login')
    await expect(pageDesktop.getByRole('button', { name: /sign in/i })).toBeVisible()
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-login.png'),
      fullPage: false
    })

    // 2. Desktop Register (1440x900)
    await pageDesktop.goto('/register')
    await expect(pageDesktop.getByRole('button', { name: /create account/i })).toBeVisible()
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-register.png'),
      fullPage: false
    })

    // Create User A and User B
    const userA = generateUser('d_alice')
    const userB = generateUser('d_bob')

    // Register User B in a separate context first
    const contextB = await browser.newContext()
    const pageB = await contextB.newPage()
    await registerUser(pageB, userB)
    await contextB.close()

    // Register User A in desktop context
    await registerUser(pageDesktop, userA)

    // 3. Desktop Dashboard (1440x900) - freshly registered, inbox visible
    await expect(pageDesktop.getByRole('heading', { name: 'Messages' })).toBeVisible()
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-dashboard.png'),
      fullPage: false
    })

    // 4. Desktop New Conversation Modal (1440x900)
    await pageDesktop.getByRole('button', { name: 'New conversation' }).click()
    const searchUsersInput = pageDesktop.getByRole('textbox', { name: 'Search users' })
    await expect(searchUsersInput).toBeVisible()
    await searchUsersInput.fill(userB.displayName)
    await expect(
      pageDesktop.locator('.user-row').filter({ hasText: userB.displayName }).first()
    ).toBeVisible({ timeout: 5000 })
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-new-conversation-modal.png'),
      fullPage: false
    })

    // Select User B to start conversation
    await pageDesktop.locator('.user-row').filter({ hasText: userB.displayName }).first().click()
    await expect(pageDesktop.locator('.chat-header')).toBeVisible({ timeout: 5000 })

    // User A sends message
    await sendMessage(pageDesktop, 'Hi Bob! Welcome to TimeChat. Live messaging is ready.')
    await expect(
      pageDesktop.locator('.message-bubble').filter({ hasText: 'Hi Bob!' })
    ).toBeVisible()

    // Log in User B to reply
    const contextReply = await browser.newContext()
    const pageReply = await contextReply.newPage()
    await loginUser(pageReply, userB)
    const convLink = pageReply
      .locator('.conversation-list button')
      .filter({ hasText: userA.displayName })
      .first()
    await expect(convLink).toBeVisible({ timeout: 8000 })
    await convLink.click()
    await expect(pageReply.locator('.message-bubble').filter({ hasText: 'Hi Bob!' })).toBeVisible({
      timeout: 5000
    })
    await sendMessage(
      pageReply,
      'Hey Alice! Great to connect. Real-time updates and scheduling look fantastic.'
    )
    await expect(
      pageReply.locator('.message-bubble').filter({ hasText: 'Hey Alice!' })
    ).toBeVisible()
    await contextReply.close()

    // 5. Desktop Active Chat (1440x900) - both outgoing and incoming bubbles present
    await expect(
      pageDesktop.locator('.message-bubble').filter({ hasText: 'Hey Alice!' })
    ).toBeVisible({ timeout: 8000 })
    await pageDesktop.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-active-chat.png'),
      fullPage: false
    })

    await contextDesktop.close()

    // 6. Mobile Viewports (390x844 - iPhone 14 / modern standard)
    const contextMobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    })
    const pageMobile = await contextMobile.newPage()

    // Mobile Login
    await pageMobile.goto('/login')
    await expect(pageMobile.locator('.mobile-brand')).toBeVisible()
    await expect(pageMobile.getByRole('button', { name: /sign in/i })).toBeVisible()
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-login.png'),
      fullPage: false
    })

    // Mobile Conversation List (logged in as User A)
    await loginUser(pageMobile, userA)
    await expect(pageMobile.getByRole('heading', { name: 'Messages' })).toBeVisible()
    await expect(
      pageMobile.locator('.conversation-list button').filter({ hasText: userB.displayName }).first()
    ).toBeVisible()
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-conversation-list.png'),
      fullPage: false
    })

    // Mobile Active Chat
    await pageMobile
      .locator('.conversation-list button')
      .filter({ hasText: userB.displayName })
      .first()
      .click()
    await expect(pageMobile.locator('.chat-header')).toBeVisible({ timeout: 5000 })
    await expect(pageMobile.locator('.mobile-back')).toBeVisible()
    await expect(
      pageMobile.locator('.message-bubble').filter({ hasText: 'Hey Alice!' })
    ).toBeVisible()
    await pageMobile.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-active-chat.png'),
      fullPage: false
    })

    await contextMobile.close()
  })
})

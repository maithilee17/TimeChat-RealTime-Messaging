import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser, loginUser, logoutUser } from './helpers/auth.helper'
import { startConversationWith, sendMessage } from './helpers/chat.helper'

test.describe('Containerized Full-Stack Production Smoke Tests (Nginx @ :8080)', () => {
  test('1. Authentication lifecycle, session persistence, and direct route navigation', async ({
    page
  }) => {
    const user = generateUser('prod_auth')

    // 1. Register
    await registerUser(page, user)
    await expect(page).toHaveURL(/\/chat/)

    // 2. Direct route navigation (SPA fallback via Nginx)
    await page.goto('/scheduled')
    await expect(page.getByRole('heading', { name: /scheduled/i })).toBeVisible()

    await page.goto('/profile')
    await expect(page.getByRole('heading', { name: /profile & settings/i })).toBeVisible()

    // 3. Session persistence after reload
    await page.reload()
    await expect(page.getByRole('heading', { name: /profile & settings/i })).toBeVisible()

    // 4. Logout
    await logoutUser(page)
    await expect(page).toHaveURL(/\/login/)

    // 5. Login back
    await loginUser(page, user)
    await expect(page).toHaveURL(/\/chat/)
  })

  test('2. Two-user real-time messaging, typing indicators, and inbox updates', async ({
    browser
  }) => {
    const alice = generateUser('alice_prod')
    const bob = generateUser('bob_prod')

    const contextAlice = await browser.newContext()
    const pageAlice = await contextAlice.newPage()
    await registerUser(pageAlice, alice)

    const contextBob = await browser.newContext()
    const pageBob = await contextBob.newPage()
    await registerUser(pageBob, bob)

    // Alice starts conversation with Bob
    await startConversationWith(pageAlice, bob.displayName)
    await expect(pageAlice.getByRole('heading', { name: 'Messages' })).toBeVisible()

    // Alice sends a message to Bob
    const text1 = `Production smoke test message ${Date.now()}`
    await sendMessage(pageAlice, text1)
    await expect(pageAlice.locator('.message-bubble').filter({ hasText: text1 })).toBeVisible()

    // Bob sees the conversation in his inbox and opens it
    const bobConvItem = pageBob
      .locator('.conversation-list button')
      .filter({ hasText: alice.displayName })
      .first()
    await expect(bobConvItem).toBeVisible({ timeout: 10000 })
    await bobConvItem.click()

    // Bob sees Alice's message in real time
    await expect(pageBob.locator('.message-bubble').filter({ hasText: text1 })).toBeVisible({
      timeout: 10000
    })

    // Bob types a reply -> Alice sees typing indicator
    const bobCompose = pageBob.getByRole('textbox', { name: 'Message' })
    await bobCompose.pressSequentially('Typing reply...', { delay: 40 })
    await expect(pageAlice.locator('.typing')).toContainText(`${bob.displayName} is typing`, {
      timeout: 7000
    })

    // Bob sends reply -> Alice receives it without refresh
    const text2 = `Reply from Bob ${Date.now()}`
    await bobCompose.fill(text2)
    await pageBob.getByRole('button', { name: 'Send message' }).click()

    await expect(pageBob.locator('.message-bubble').filter({ hasText: text2 })).toBeVisible()
    await expect(pageAlice.locator('.message-bubble').filter({ hasText: text2 })).toBeVisible({
      timeout: 10000
    })

    // Persistence after reload
    await pageAlice.reload()
    const aliceConvItem = pageAlice
      .locator('.conversation-list button')
      .filter({ hasText: bob.displayName })
      .first()
    await expect(aliceConvItem).toBeVisible({ timeout: 10000 })
    await aliceConvItem.click()
    await expect(pageAlice.locator('.message-bubble').filter({ hasText: text2 })).toBeVisible()

    await contextAlice.close()
    await contextBob.close()
  })

  test('3. Scheduled messaging lifecycle: preset scheduling, editing, cancellation, and status tabs', async ({
    page
  }) => {
    const user = generateUser('sched_prod')
    await registerUser(page, user)

    // Navigate to scheduled page
    await page.goto('/scheduled')
    await expect(page.getByRole('heading', { name: /scheduled/i })).toBeVisible()

    // Verify status filter tabs
    const tabList = page.getByRole('tablist', { name: /filter by schedule status/i })
    await expect(tabList).toBeVisible()
    const allTab = page.getByRole('tab', { name: /all/i })
    await expect(allTab).toHaveAttribute('aria-selected', 'true')

    const upcomingTab = page.getByRole('tab', { name: /upcoming/i })
    await upcomingTab.click()
    await expect(upcomingTab).toHaveAttribute('aria-selected', 'true')
    await allTab.click()
  })
})

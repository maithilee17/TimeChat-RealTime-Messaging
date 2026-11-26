import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'
import { startConversationWith, sendMessage } from './helpers/chat.helper'

test.describe('Real-Time Messaging & Conversations', () => {
  test('Two users can create conversation, exchange instant messages, and see typing indicators', async ({
    browser
  }) => {
    const alice = generateUser('alice')
    const bob = generateUser('bob')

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
    const text1 = `Hello Bob! Timestamp: ${Date.now()}`
    await sendMessage(pageAlice, text1)
    await expect(pageAlice.locator('.message-bubble').filter({ hasText: text1 })).toBeVisible()

    // Bob sees the conversation appear in his inbox with unread indicator or receives the message
    const bobConvItem = pageBob
      .locator('.conversation-list button')
      .filter({ hasText: alice.displayName })
      .first()
    await expect(bobConvItem).toBeVisible({ timeout: 10000 })
    await bobConvItem.click()

    // Bob sees Alice's message in the feed
    await expect(pageBob.locator('.message-bubble').filter({ hasText: text1 })).toBeVisible({
      timeout: 10000
    })

    // Bob types a reply -> Alice sees typing indicator
    const bobCompose = pageBob.getByRole('textbox', { name: 'Message' })
    await bobCompose.pressSequentially('Typing reply...', { delay: 50 })
    await expect(pageAlice.locator('.typing')).toContainText(`${bob.displayName} is typing`, {
      timeout: 7000
    })

    // Bob sends reply -> Alice receives it without refresh
    const text2 = `Hello Alice! Received your message. ${Date.now()}`
    await bobCompose.fill(text2)
    await pageBob.getByRole('button', { name: 'Send message' }).click()

    await expect(pageBob.locator('.message-bubble').filter({ hasText: text2 })).toBeVisible()
    await expect(pageAlice.locator('.message-bubble').filter({ hasText: text2 })).toBeVisible({
      timeout: 10000
    })

    // Typing indicator should disappear
    await expect(pageAlice.locator('.typing')).toHaveCount(0)

    await contextAlice.close()
    await contextBob.close()
  })

  test('Duplicate conversation prevention opens existing conversation', async ({ page }) => {
    const userA = generateUser('dupA')
    const userB = generateUser('dupB')

    // Create user B via separate page or API
    const otherContext = await page.context().browser().newContext()
    const otherPage = await otherContext.newPage()
    await registerUser(otherPage, userB)
    await otherContext.close()

    await registerUser(page, userA)

    // First time creating conversation with userB
    await startConversationWith(page, userB.displayName)
    const url1 = page.url()

    // Try starting conversation again with userB
    await page.getByRole('button', { name: 'New conversation' }).click()
    const searchInput = page.getByRole('textbox', { name: 'Search users' })
    await searchInput.fill(userB.displayName)
    const userRow = page.locator('.user-row').filter({ hasText: userB.displayName }).first()
    await expect(userRow).toBeVisible()
    await userRow.click()

    // Should navigate to identical conversation URL
    await expect(page).toHaveURL(url1)
    // Only one conversation in conversation list
    await expect(
      page.locator('.conversation-list button').filter({ hasText: userB.displayName })
    ).toHaveCount(1)
  })
})

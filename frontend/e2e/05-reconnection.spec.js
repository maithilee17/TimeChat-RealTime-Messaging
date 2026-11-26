import { test, expect } from '@playwright/test'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'
import { startConversationWith } from './helpers/chat.helper'

test.describe('Network Interruption & Connection Recovery', () => {
  test('Connection status transitions to offline when network drops and recovers on reconnect', async ({
    browser
  }) => {
    const alice = generateUser('netalice')
    const bob = generateUser('netbob')

    const contextAlice = await browser.newContext()
    const pageAlice = await contextAlice.newPage()
    await registerUser(pageAlice, alice)

    const contextBob = await browser.newContext()
    const pageBob = await contextBob.newPage()
    await registerUser(pageBob, bob)

    await startConversationWith(pageAlice, bob.displayName)
    await expect(pageAlice.locator('.chat-header')).toBeVisible()

    // Status is connected initially
    const statusEl = pageAlice.locator('.chat-header small')
    await expect(statusEl).toContainText(/connected/i, { timeout: 10000 })

    // Simulate network disconnect on Alice's context
    await contextAlice.setOffline(true)

    // Status reflects offline or reconnecting
    await expect(statusEl).toContainText(/offline|reconnecting/i, { timeout: 10000 })

    // Restore network
    await contextAlice.setOffline(false)

    // Status recovers to connected
    await expect(statusEl).toContainText(/connected/i, { timeout: 15000 })

    await contextAlice.close()
    await contextBob.close()
  })
})

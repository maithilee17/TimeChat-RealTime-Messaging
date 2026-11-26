import { test, expect } from '@playwright/test'
import { execSync } from 'child_process'
import { generateUser } from './fixtures/test-data'
import { registerUser } from './helpers/auth.helper'
import { startConversationWith, sendMessage } from './helpers/chat.helper'

test.describe('Task 9: Persistence and Container Restart Verification', () => {
  test('Data persists across backend and full-stack container restarts', async ({ browser }) => {
    test.setTimeout(90000)

    const alice = generateUser('restart_al')
    const bob = generateUser('restart_bb')

    const contextAlice = await browser.newContext()
    const contextBob = await browser.newContext()
    const pageAlice = await contextAlice.newPage()
    const pageBob = await contextBob.newPage()

    // 1. Register users in containerized stack
    await registerUser(pageAlice, alice)
    await registerUser(pageBob, bob)

    // 2. Alice starts conversation with Bob
    await startConversationWith(pageAlice, bob.displayName)
    await expect(pageAlice.getByRole('heading', { name: 'Messages' })).toBeVisible()

    // 3. Send persistent message
    const msgBeforeRestart = `Persisted message before restart ${Date.now()}`
    await sendMessage(pageAlice, msgBeforeRestart)
    await expect(
      pageAlice.locator('.message-bubble').filter({ hasText: msgBeforeRestart })
    ).toBeVisible()

    // Bob receives it
    const bobConv = pageBob
      .locator('.conversation-list button')
      .filter({ hasText: alice.displayName })
      .first()
    await expect(bobConv).toBeVisible({ timeout: 10000 })
    await bobConv.click()
    await expect(
      pageBob.locator('.message-bubble').filter({ hasText: msgBeforeRestart })
    ).toBeVisible({
      timeout: 10000
    })

    // 4. Schedule a message
    const scheduledNote = `Overdue scheduled delivery test ${Date.now()}`
    await pageAlice.getByRole('button', { name: 'Schedule message' }).click()
    const modal = pageAlice.getByRole('dialog')
    await expect(modal).toBeVisible()
    await modal.getByPlaceholder('Write your message…').fill(scheduledNote)

    // Click "+1h" preset
    await modal.getByRole('button', { name: '+1h' }).click()
    await modal.getByRole('button', { name: 'Schedule message' }).click()
    await expect(modal).toHaveCount(0, { timeout: 5000 })

    // 5. Restart backend container
    console.info('Restarting backend container...')
    execSync('docker compose -f ../docker-compose.prod.yml -p timechat-prod restart backend', {
      stdio: 'inherit'
    })

    // Wait for backend to recover and report UP
    let healthy = false
    for (let i = 0; i < 30; i++) {
      try {
        const res = await pageAlice.request.get('http://localhost:8080/actuator/health')
        if (res.status() === 200) {
          const body = await res.json()
          if (body.status === 'UP') {
            healthy = true
            break
          }
        }
      } catch {
        // waiting
      }
      await pageAlice.waitForTimeout(1000)
    }
    expect(healthy).toBe(true)

    // 6. Reload pageAlice and verify session & message persistence
    await pageAlice.reload()
    const aliceConv = pageAlice
      .locator('.conversation-list button')
      .filter({ hasText: bob.displayName })
      .first()
    await expect(aliceConv).toBeVisible({ timeout: 10000 })
    await aliceConv.click()
    await expect(
      pageAlice.locator('.message-bubble').filter({ hasText: msgBeforeRestart })
    ).toBeVisible({
      timeout: 10000
    })

    // 7. Verify scheduled message appears in Scheduled list
    await pageAlice.goto('/scheduled')
    await expect(pageAlice.getByText(scheduledNote)).toBeVisible({ timeout: 10000 })

    // 8. Full stack restart (without deleting database volume)
    console.info('Restarting full stack...')
    execSync('docker compose -f ../docker-compose.prod.yml -p timechat-prod restart', {
      stdio: 'inherit'
    })

    // Wait for stack recovery
    let stackHealthy = false
    for (let i = 0; i < 30; i++) {
      try {
        const res = await pageAlice.request.get('http://localhost:8080/actuator/health')
        if (res.status() === 200) {
          const body = await res.json()
          if (body.status === 'UP') {
            stackHealthy = true
            break
          }
        }
      } catch {
        // waiting
      }
      await pageAlice.waitForTimeout(1000)
    }
    expect(stackHealthy).toBe(true)

    // 9. Navigate to /chat and verify persistent session & data integrity after full stack restart
    await pageAlice.goto('/chat')
    const aliceConvAfterRestart = pageAlice
      .locator('.conversation-list button')
      .filter({ hasText: bob.displayName })
      .first()
    await expect(aliceConvAfterRestart).toBeVisible({ timeout: 10000 })
    await aliceConvAfterRestart.click()
    await expect(
      pageAlice.locator('.message-bubble').filter({ hasText: msgBeforeRestart })
    ).toBeVisible({
      timeout: 10000
    })

    await contextAlice.close()
    await contextBob.close()
  })
})

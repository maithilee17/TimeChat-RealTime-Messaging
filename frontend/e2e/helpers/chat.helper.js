import { expect } from '@playwright/test'

export async function startConversationWith(page, participantDisplayName) {
  await page.getByRole('button', { name: 'New conversation' }).click()
  const searchInput = page.getByRole('textbox', { name: 'Search users' })
  await expect(searchInput).toBeVisible()
  await searchInput.fill(participantDisplayName)
  const userButton = page.locator('.user-row').filter({ hasText: participantDisplayName }).first()
  await expect(userButton).toBeVisible({ timeout: 5000 })
  await userButton.click()
  await expect(page.locator('.chat-header')).toBeVisible({ timeout: 5000 })
}

export async function sendMessage(page, text) {
  const compose = page.getByRole('textbox', { name: 'Message' })
  await compose.fill(text)
  await page.getByRole('button', { name: 'Send message' }).click()
}

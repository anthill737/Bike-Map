import { test } from '@playwright/test'

test('debug: show page content', async ({ page }) => {
  await page.goto('/')
  await page.waitForTimeout(3000)
  const content = await page.content()
  console.log('=== PAGE BODY ===')
  console.log(content.substring(0, 2000))
  const bodyText = await page.locator('body').innerText()
  console.log('=== BODY TEXT ===')
  console.log(bodyText)
})

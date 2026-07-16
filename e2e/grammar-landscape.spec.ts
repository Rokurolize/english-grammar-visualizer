import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/#reader')
  await expect(page.getByRole('heading', { name: /SCP-173/ })).toBeVisible()
  const richParagraph = page.locator('.parallel-row').filter({ hasText: 'Personnel report sounds' })
  await richParagraph.click()
  await page.locator('.terrace-lab').scrollIntoViewIfNeeded()
})

test('renders one demand-driven canvas and responds to guided cameras without trapping page scroll', async ({ page }, testInfo) => {
  const canvas = page.locator('.scene-viewport canvas')
  const fallback = page.getByText(/WebGL2 is unavailable/)
  await expect.poll(async () => await canvas.count() + await fallback.count()).toBe(1)
  if (await canvas.count()) {
    await expect(canvas).toHaveCount(1)
    await page.getByRole('button', { name: /Clause.*節/ }).click()
    await page.getByRole('button', { name: /Scope.*作用域/ }).click()
    await page.getByRole('button', { name: /Fit.*全景/ }).click()
    const box = await canvas.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.move(box!.x + box!.width - 12, box!.y + box!.height - 12)
    await page.mouse.down()
    await page.mouse.move(box!.x + box!.width - 28, box!.y + box!.height - 18)
    await page.mouse.up()
    const before = await page.evaluate(() => window.scrollY)
    await page.mouse.wheel(0, 420)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before)
    const sentenceButtons = page.locator('.sentence-picker button')
    if (await sentenceButtons.count() > 1) await sentenceButtons.nth(1).click()
    await expect(page.locator('.scene-viewport canvas')).toHaveCount(1)
  } else {
    testInfo.skip(true, 'Headless browser does not expose WebGL2')
  }
})

test('falls back to the synchronized outline after context loss and matches the responsive snapshot', async ({ page }) => {
  const canvas = page.locator('.scene-viewport canvas')
  const fallback = page.getByText(/WebGL2 is unavailable/)
  await expect.poll(async () => await canvas.count() + await fallback.count()).toBe(1)
  if (await canvas.count()) {
    await canvas.evaluate((element) => element.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
  }
  await expect(page.getByText(/WebGL2 is unavailable/)).toBeVisible()
  await expect(page.getByRole('tree', { name: /Fallback grammar structure outline/ })).toBeVisible()
  await expect(page.locator('.terrace-grid')).toHaveScreenshot('grammar-terrace-fallback.png')
})

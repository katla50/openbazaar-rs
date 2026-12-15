import { test, expect } from '@playwright/test'

test('status, sample stores, and add store by key only', async ({ page }) => {
  const followBodies: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/follow') followBodies.push(request.postData() ?? '')
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /^Alle varer/ })).toBeVisible()
  await page.locator('.ob-network-pill > summary').click()
  const status = page.locator('.ob-network-pill-panel')
  await expect(status).toContainText('Testnet4 · testmynter, uten verdi')
  await expect(status).toContainText(/Kjede/)
  await expect(status).not.toContainText('.onion')
  await expect(page.locator('.ob-sample-badge').first()).toHaveText('Demo')
  await expect(page.getByLabel('Store node address')).toHaveCount(0)
  await expect(page.getByLabel('Butikknøkkel')).toHaveCount(0)
  await expect(page.getByLabel('Listing title')).toHaveCount(0)
  await page.getByRole('button', { name: 'Innstillinger' }).click()
  await page.getByRole('button', { name: 'Butikker du følger' }).click()
  await expect(page.getByRole('button', { name: 'Open the test network store' })).toHaveCount(0)
  const storeKey = 'ab'.repeat(32)
  await page.getByLabel('Butikknøkkel', { exact: true }).fill(storeKey)
  await page.getByRole('button', { name: 'Legg til butikk', exact: true }).click()
  await expect.poll(() => followBodies.length).toBe(1)
  expect(JSON.parse(followBodies[0])).toEqual({ storeId: storeKey })
})

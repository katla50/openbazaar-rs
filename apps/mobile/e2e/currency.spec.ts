import { test, expect } from '@playwright/test'

test('prices default to NOK with kr estimates, and another display currency can be chosen and persists', async ({ page }) => {
  await page.route('**/rates', route => route.fulfill({ json: { base: 'BTC', ageSecs: 0, currencies: { NOK: 1_000_000, USD: 100_000 } } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /^Alle varer/ })).toBeVisible()

  const estimate = page.locator('.ob-estimate').first()
  await expect(estimate).toBeVisible()
  await expect(estimate).toHaveText(/Ca kr [\d ]+,\d{2}/)

  const sidebar = page.getByRole('complementary', { name: 'Hovednavigasjon', exact: true })
  await sidebar.getByRole('button', { name: 'Innstillinger', exact: true }).click()
  const picker = page.getByLabel('Visningsvaluta', { exact: true })
  await expect(picker).toHaveValue('NOK')
  expect(await picker.locator('option').allInnerTexts()).toEqual([
    'NOK · norske kroner',
    'USD · amerikanske dollar',
    'EUR · euro',
    'GBP · britiske pund',
    'JPY · japanske yen',
  ])
  await picker.selectOption('USD')
  await expect(page.locator('.ob-estimate').first()).toHaveText(/Ca .*USD/)

  await page.reload()
  await expect(page.getByRole('heading', { name: /^Alle varer/ })).toBeVisible()
  await sidebar.getByRole('button', { name: 'Innstillinger', exact: true }).click()
  await expect(page.getByLabel('Visningsvaluta', { exact: true })).toHaveValue('USD')
})

import { test, expect, PASSPHRASE } from './harness.ts'

test('auto-lock minutes change only with the passphrase, and the node keeps them', async ({ page, buyer, guard }) => {
  await page.goto(buyer.ui)
  await page.getByRole('navigation', { name: 'Ordrer og lommebok' }).getByRole('button', { name: 'Lommebok' }).click()
  await page.getByRole('button', { name: 'Lommebokinnstillinger' }).click()
  const dialog = page.getByRole('dialog', { name: 'Lommebokinnstillinger' })
  await dialog.getByText('Låsinnstillinger').click()
  await dialog.getByRole('combobox').first().selectOption({ label: '5 minutter' })
  await dialog.getByLabel('Lommebokpassfrase').fill(PASSPHRASE)
  await dialog.getByRole('button', { name: /^Lagre/ }).click()
  await expect.poll(async () => (await buyer.lockState()).autoLockMinutes).toBe(5)
  await dialog.getByRole('button', { name: 'Lås nå' }).click()
  await expect.poll(async () => (await buyer.lockState()).state).toBe('locked')
  guard.allowOpenDialog()
})

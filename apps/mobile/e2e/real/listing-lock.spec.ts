import { test, expect, photos, PASSPHRASE } from './harness.ts'

// The wallet locks while a seller is editing (auto-lock, or another window).
// Saving asks for the passphrase in a dialog, and the real passphrase must
// unlock the real node and finish the save. v0.1.0-alpha.7 shipped with this
// dialog refusing the passphrase after adding photos.

async function listings(seller: { api: (m: string, p: string) => Promise<any> }) {
  const body = await seller.api('GET', '/store/listings')
  return (Array.isArray(body) ? body : body.listings) as { title: string; images?: string[]; listingId?: string }[]
}

test('a new listing with photos is published after unlocking mid-edit', async ({ page, seller, guard }) => {
  guard.allowStatus(423, /^\/store\/listings/)
  await page.goto(seller.ui)
  await page.getByRole('navigation', { name: 'Butikken din' }).getByRole('button', { name: 'Annonser' }).click()
  await page.getByRole('button', { name: 'Ny annonse' }).click()
  await page.getByLabel('Tittel', { exact: true }).fill('Ash glaze mug')
  await page.getByLabel('Beskrivelse', { exact: true }).fill('Stoneware, 12 oz.')
  await page.getByLabel('Kategori', { exact: true }).selectOption({ label: 'Hjem og kjøkken' })
  await page.getByRole('textbox', { name: /^Pris \(USD\)/ }).fill('24')
  await page.getByLabel('Sendes fra', { exact: true }).selectOption({ label: 'USA' })

  await seller.lock()
  await page.locator('input[type=file][aria-label="Legg til bilder"]').setInputFiles(photos(3, 'mug'))
  await expect(page.getByRole('group', { name: 'Produktmedier' }).getByRole('img')).toHaveCount(3)
  await page.getByRole('button', { name: 'Publiser annonse' }).click()

  const dialog = page.getByRole('dialog', { name: 'Lås opp lommeboken' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Lommebokpassfrase').fill(PASSPHRASE)
  await dialog.getByRole('button', { name: 'Lås opp lommeboken' }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await seller.lockState()).state).toBe('unlocked')
  await expect.poll(async () => (await listings(seller)).find(l => l.title === 'Ash glaze mug')?.images?.length).toBe(3)
})

test('adding photos to an existing listing saves after unlocking mid-edit', async ({ page, seller, guard }) => {
  guard.allowStatus(423, /^\/store\/listings/)
  await seller.addListing({ title: 'Linen tea towel', currency: 'USD', price: 1800, images: [await seller.uploadImage()] })
  await page.goto(seller.ui)
  await page.getByRole('navigation', { name: 'Butikken din' }).getByRole('button', { name: 'Annonser' }).click()
  await page.getByRole('button', { name: 'Endre Linen tea towel' }).click()

  await seller.lock()
  await page.locator('input[type=file][aria-label="Legg til bilder"]').setInputFiles(photos(3, 'towel'))
  await expect(page.getByRole('group', { name: 'Produktmedier' }).getByRole('img')).toHaveCount(4)
  await page.getByRole('button', { name: 'Lagre endringer' }).click()

  const dialog = page.getByRole('dialog', { name: 'Lås opp lommeboken' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Lommebokpassfrase').fill(PASSPHRASE)
  await dialog.getByRole('button', { name: 'Lås opp lommeboken' }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await seller.lockState()).state).toBe('unlocked')
  await expect.poll(async () => (await listings(seller)).find(l => l.title === 'Linen tea towel')?.images?.length).toBe(4)
})

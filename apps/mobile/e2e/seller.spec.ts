import { test, expect, type Page } from '@playwright/test'

// Two real disposable nodes (see server.mjs): a fresh seller node and the
// shop's buyer node. The seller publishes a listing. Followed stores takes a
// store key, or a store address in its own card (follow.spec.ts).
const SELLER_UI = `http://127.0.0.1:${process.env.OB_E2E_SELLER_UI_PORT || 48174}`
const PASSPHRASE = 'seller e2e passphrase'
// A valid 1×1 PNG; the node only keeps real images.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)
const image = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG })
// Width and height from a JPEG's frame header.
function jpegSize(jpeg: Buffer): [number, number] | null {
  for (let at = 2; at + 9 < jpeg.length && jpeg[at] === 0xff; at += 2 + jpeg.readUInt16BE(at + 2)) {
    if (jpeg[at + 1] >= 0xc0 && jpeg[at + 1] <= 0xc2) return [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)]
  }
  return null
}

test.describe.configure({ mode: 'serial' })

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'wait' })
})

async function protectWallet(page: Page) {
  await expect(page.getByRole('heading', { name: 'Beskytt denne lommeboken' })).toBeVisible()
  await page.getByLabel('Lommebokpassfrase', { exact: true }).fill(PASSPHRASE)
  await page.getByLabel('Gjenta passfrasen', { exact: true }).fill(PASSPHRASE)
  await page.getByRole('button', { name: 'Sett passfrase' }).click()
  await expect(page.getByRole('heading', { name: 'Skriv ned sikkerhetskopifrasen din' })).toBeVisible()
  const words = await page.locator('.ob-backup-phrase li').allTextContents()
  await page.getByRole('button', { name: 'Jeg har skrevet det ned' }).click()
  const confirm = page.getByRole('heading', { name: 'Bekreft sikkerhetskopien' })
  if (await confirm.isVisible()) {
    for (const label of await page.locator('.ob-wallet-lock .ob-field span').allTextContents()) {
      const position = Number(label.replace('Ord ', ''))
      await page.getByLabel(label, { exact: true }).fill(words[position - 1])
    }
    await page.getByRole('button', { name: 'Bekreft sikkerhetskopi' }).click()
  }
}

test('a new seller protects the wallet, chooses to sell, and opens a store', async ({ page }) => {
  await expect.poll(async () => (await page.request.get(`${SELLER_UI}/network`)).status(), { timeout: 20000 }).toBe(200)
  await page.goto(SELLER_UI)
  await expect(page.getByText('Steg 1 av 2')).toBeVisible()
  await protectWallet(page)
  await expect(page.getByRole('heading', { name: 'Hvordan vil du bruke OpenBazaar?' })).toBeVisible()
  await page.getByRole('button', { name: /^Selg/ }).click()

  await expect(page.getByRole('heading', { name: 'Sett opp butikken din' })).toBeVisible()
  await page.getByLabel('Visningsnavn').fill('Brook and Pine')
  await expect(page.getByText('Lagret navn: My store')).toBeVisible()
  await page.getByLabel('Holder til i').fill('Portland')
  await page.getByLabel('Slagord').fill('Small-batch ceramics')
  await page.getByLabel('Beskrivelse').fill('Pots and mugs thrown by hand.')
  await page.getByLabel('Sender til (landkoder)').fill('US, CA')
  await page.getByLabel('Behandlingstid').fill('Ships in 2 days')
  await page.locator('input[type=file][aria-label="Legg til profilbilde"]').setInputFiles(image('avatar.png'))
  await expect(page.getByRole('img', { name: 'Butikkens profilbilde' })).toBeVisible()
  await expect(page.locator('.ob-payment-rails li.is-on')).toContainText('Bitcoin')
  await expect(page.locator('.ob-payment-rails')).toContainText('Escrow med mekler')
  await page.getByRole('button', { name: 'Åpne butikken min' }).click()

  await expect(page.getByRole('heading', { name: 'Brook and Pine', level: 1 })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Profilbildet til Brook and Pine' })).toBeVisible()
  await page.getByRole('button', { name: 'Endre butikken' }).click()
  await expect(page.getByText('Lagret navn: Brook and Pine')).toBeVisible()
  await page.getByLabel('Visningsnavn').fill('   ')
  await expect(page.getByText('Gi butikken et navn.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Lagre butikken' })).toBeDisabled()
  await page.getByLabel('Visningsnavn').fill('Brook and Pine')
  await page.locator('input[type=file][aria-label="Legg til banner"]').setInputFiles(image('banner.png'))
  await expect(page.getByRole('img', { name: 'Butikkbanner' })).toBeVisible()
  await page.getByRole('button', { name: 'Se butikken din' }).click()
  await expect(page.getByText('Small-batch ceramics')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Profilbildet til Brook and Pine' })).toBeVisible()
  await expect(page.locator('.ob-storefront-banner img')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Butikken din' })).toBeVisible()
})

test('the seller lists, edits, and removes goods', async ({ page }, info) => {
  await page.goto(SELLER_UI)
  await page.getByRole('navigation', { name: 'Butikken din' }).getByRole('button', { name: 'Annonser' }).click()
  await page.getByRole('button', { name: 'Ny annonse' }).click()
  await page.getByLabel('Tittel').fill('Ash glaze mug')
  await page.getByLabel('Beskrivelse').fill('Wheel-thrown, 12 oz.')
  await page.getByLabel('Kategori', { exact: true }).selectOption({ label: 'Hjem og kjøkken' })
  // Sats keep this test off live exchange rates; fiat pricing is covered by the node tests.
  await page.getByLabel('Prisvaluta').selectOption('SAT')
  await page.getByLabel('Pris (sats)').fill('25000')
  await page.getByLabel('Frakt (sats)').fill('3000')
  await page.getByLabel('Sendes fra').selectOption({ label: 'USA' })
  await page.getByLabel('På lager').fill('5')
  await page.locator('input[type=file][aria-label="Legg til bilder"]').setInputFiles(image('mug.png'))
  await expect(page.getByRole('img', { name: 'Bilde 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Publiser annonse' }).click()
  await expect(page.getByText('Annonsen er publisert')).toBeVisible()
  const row = page.locator('.ob-own-listing', { hasText: 'Ash glaze mug' })
  await expect(row).toContainText('5 på lager')
  await expect(row).toContainText('Sendes fra USA')
  await page.getByLabel('Søk', { exact: true }).fill('does not exist')
  await expect(page.getByText('Ingen annonser passer filtrene', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Fjern filtre', exact: true }).click()
  await expect(row).toBeVisible()
  await page.getByRole('combobox', { name: 'Lager', exact: true }).selectOption('empty')
  await expect(row).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Lager', exact: true }).selectOption('all')
  for (const width of [320, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    await row.scrollIntoViewIfNeeded()
    expect(await page.locator('.ob-content').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
    const boxes = await row.locator(':scope > *').evaluateAll(elements => elements.map(el => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom }
    }))
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      const left = boxes[a], right = boxes[b]
      expect(left.x < right.right - 1 && left.right > right.x + 1 && left.y < right.bottom - 1 && left.bottom > right.y + 1).toBeFalsy()
    }
    await page.screenshot({ path: info.outputPath(`published-listing-${width}.png`) })
  }

  await page.getByRole('button', { name: 'Endre Ash glaze mug' }).click()
  await page.getByLabel('På lager').fill('4')
  await page.getByRole('button', { name: 'Lagre endringer' }).click()
  await expect(row).toContainText('4 på lager')

  // The unlock dialog sits inside the listing form; unlocking must not also submit the listing.
  expect(await page.evaluate(async () => (await fetch('/lock', {
    method: 'POST',
    headers: { 'X-Ob-Pair': (globalThis as { __OB_PAIR_TOKEN__?: string }).__OB_PAIR_TOKEN__ ?? '' }
  })).ok)).toBeTruthy()
  await page.getByRole('button', { name: 'Endre Ash glaze mug' }).click()
  await page.getByLabel('På lager').fill('3')
  await page.getByRole('button', { name: 'Lagre endringer' }).click()
  const unlock = page.getByRole('dialog', { name: 'Lås opp lommeboken' })
  await unlock.getByLabel('Lommebokpassfrase', { exact: true }).fill(PASSPHRASE)
  await unlock.getByRole('button', { name: 'Lås opp lommeboken' }).click()
  await expect(unlock).toHaveCount(0)
  await expect(page.getByText('Annonsen er oppdatert og signert')).toBeVisible()

  // A draft of a published listing updates that listing when published, never adds a second one.
  const published = page.locator('.ob-own-listing:not(.is-draft)')
  const mugs = published.filter({ hasText: 'Ash glaze mug' })
  const listingCount = await published.count()
  await page.getByRole('button', { name: 'Endre Ash glaze mug' }).click()
  await page.getByLabel('På lager').fill('2')
  await page.getByRole('button', { name: 'Lagre utkast', exact: true }).click()
  await page.getByRole('button', { name: 'Endre utkastet Ash glaze mug', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Lagre endringer' })).toBeVisible()
  await page.getByRole('button', { name: 'Lagre endringer' }).click()
  await expect(page.locator('.ob-own-listing.is-draft', { hasText: 'Ash glaze mug' })).toHaveCount(0)
  await expect(mugs).toHaveCount(1)
  await expect(mugs).toContainText('2 på lager')
  await expect(published).toHaveCount(listingCount)

  await page.getByRole('button', { name: 'Ny annonse' }).click()
  await page.getByLabel('Tittel').fill('Glaze recipe card')
  await page.getByLabel('Kategori', { exact: true }).selectOption({ label: 'Verktøy og utstyr' })
  await page.getByRole('radio', { name: 'Digital vare', exact: true }).check()
  await page.getByLabel('Prisvaluta').selectOption('SAT')
  await page.getByLabel('Pris (sats)').fill('2000')
  await page.getByRole('button', { name: 'Lagre utkast', exact: true }).click()
  const draft = page.locator('.ob-own-listing.is-draft', { hasText: 'Glaze recipe card' })
  await expect(draft).toBeVisible()
  await page.setViewportSize({ width: 320, height: 900 })
  await draft.scrollIntoViewIfNeeded()
  expect((await draft.locator('.ob-own-listing-copy').boundingBox())!.width).toBeGreaterThan(180)
  await page.screenshot({ path: info.outputPath('draft-listing-320.png') })
  await page.setViewportSize({ width: 1366, height: 900 })
  await page.getByRole('button', { name: 'Endre utkastet Glaze recipe card', exact: true }).click()
  await page.getByRole('button', { name: 'Publiser annonse' }).click()
  await expect(draft).toHaveCount(0)
  await expect(published.filter({ hasText: 'Glaze recipe card' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Fjern Glaze recipe card' }).click()
  await page.getByRole('button', { name: 'Fjern annonsen' }).click()
  await expect(page.locator('.ob-own-listing', { hasText: 'Glaze recipe card' })).toHaveCount(0)

  await page.getByRole('navigation', { name: 'Butikken din' }).getByRole('button', { name: 'Butikkfront' }).click()
  await expect(page.getByRole('button', { name: 'Se Ash glaze mug' })).toBeVisible()
  await page.getByRole('button', { name: 'Se Ash glaze mug' }).click()
  await expect(page.getByText('Dette er din annonse.')).toBeVisible()
})

test('followed stores take a store key, and a store address only in its own card', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByLabel('Butikkadresse')).toHaveCount(0)
  await page.getByRole('button', { name: 'Innstillinger' }).click()
  await page.getByRole('button', { name: 'Butikker du følger' }).click()
  await expect(page.getByLabel('Butikkadresse', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open the test network store' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Følg butikk', exact: true })).toBeVisible()
  await expect(page.getByLabel('Butikknøkkel', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Legg til butikk', exact: true })).toBeVisible()
})

// A page the node serves to a signed-in browser signs every request, an image
// upload too (src/homeNode/transport.ts). The node's answers are mocked.
test('a browser signed in on the node’s web address uploads a store avatar', async ({ page }) => {
  const hash = 'c414cd0e204de974f73753c7e28d7638e7b3691bb8b1a2bab6b25bb7fed7ce77'
  const uploads: (string | undefined)[] = []
  const bodies: (Buffer | null)[] = []
  await page.addInitScript(() => localStorage.setItem('ob-home-device', '01'.repeat(32)))
  await page.route('**/', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="ob-home-node" content="true">') })
  })
  await page.route('**/remote/hello', route => route.fulfill({ json: { nodeId: '90'.repeat(32) } }))
  await page.route('**/remote/devices', route => route.fulfill({ json: { devices: [] } }))
  await page.route('**/store/profile', route => route.fulfill({ json: { storeKey: '34'.repeat(32), role: 'seller', name: 'My store', network: 'testnet4' } }))
  await page.route('**/media', async route => {
    const headers = await route.request().allHeaders()
    uploads.push(headers['x-ob-signature'] && headers['content-type'])
    bodies.push(route.request().postDataBuffer())
    return route.fulfill({ json: { hash, contentType: 'image/png' } })
  })
  await page.route(`**/media/${hash}`, route => route.fulfill({ contentType: 'image/png', body: PNG }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Innstillinger' }).click()
  await page.getByRole('button', { name: 'Butikkinnstillinger' }).click()
  await page.locator('input[type=file][aria-label="Legg til profilbilde"]').setInputFiles(image('avatar.png'))
  await expect(page.getByRole('img', { name: 'Butikkens profilbilde' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(uploads).toEqual(['image/png'])
  // An image that fits the node's cap is sent as the file is, byte for byte.
  expect(bodies[0]?.equals(PNG)).toBe(true)
})

// The node keeps images up to 2 MiB. A larger one is drawn smaller in the
// browser and that copy is sent, with no extra step for the seller.
test('an image over the node’s size cap is shrunk in the browser and uploaded', async ({ page }) => {
  const hash = 'c414cd0e204de974f73753c7e28d7638e7b3691bb8b1a2bab6b25bb7fed7ce77'
  const uploads: { type: string | undefined; body: Buffer | null }[] = []
  await page.addInitScript(() => localStorage.setItem('ob-home-device', '01'.repeat(32)))
  await page.route('**/', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="ob-home-node" content="true">') })
  })
  await page.route('**/remote/hello', route => route.fulfill({ json: { nodeId: '90'.repeat(32) } }))
  await page.route('**/remote/devices', route => route.fulfill({ json: { devices: [] } }))
  await page.route('**/store/profile', route => route.fulfill({ json: { storeKey: '34'.repeat(32), role: 'seller', name: 'My store', network: 'testnet4' } }))
  await page.route('**/media', async route => {
    const headers = await route.request().allHeaders()
    uploads.push({ type: headers['x-ob-signature'] && headers['content-type'], body: route.request().postDataBuffer() })
    return route.fulfill({ json: { hash, contentType: 'image/jpeg' } })
  })
  await page.route(`**/media/${hash}`, route => route.fulfill({ contentType: 'image/png', body: PNG }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Innstillinger' }).click()
  await page.getByRole('button', { name: 'Butikkinnstillinger' }).click()
  // A 3000 × 2000 photo-like PNG: a gradient with grain, several times the cap.
  const big = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 3000
    canvas.height = 2000
    const context = canvas.getContext('2d')!
    const pixels = context.createImageData(canvas.width, canvas.height)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const x = (i / 4) % canvas.width
      pixels.data[i] = (x / canvas.width) * 200 + Math.random() * 24
      pixels.data[i + 1] = 90 + Math.random() * 24
      pixels.data[i + 2] = 160 + Math.random() * 24
      pixels.data[i + 3] = 255
    }
    context.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  expect(big.length).toBeGreaterThan(4 * 1024 * 1024)
  await page.locator('input[type=file][aria-label="Legg til profilbilde"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: big })
  await expect(page.getByRole('img', { name: 'Butikkens profilbilde' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(uploads).toHaveLength(1)
  const { type, body } = uploads[0]
  expect(type).toBe('image/jpeg')
  expect(body!.length).toBeLessThan(2 * 1024 * 1024)
  expect(body!.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true)
  // The first step: the longest side at 1200 pixels, the same shape.
  expect(jpegSize(body!)).toEqual([1200, 800])
})

// An image over the cap that the browser cannot shrink (it does not decode,
// or it is a GIF) says so next to the control and is not sent. The node
// answers a larger upload 413 with a plain-text body, which reads as the
// image being too large.
test('an image over the node’s size cap that cannot be shrunk says so next to the control', async ({ page }) => {
  const tooLarge = 'Bildet er større enn 2 MB. Velg et mindre.'
  const notShrunk = 'Bildet er større enn 2 MB og kunne ikke krympes til å passe. Velg et mindre.'
  let uploads = 0
  await page.addInitScript(() => localStorage.setItem('ob-home-device', '01'.repeat(32)))
  await page.route('**/', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="ob-home-node" content="true">') })
  })
  await page.route('**/remote/hello', route => route.fulfill({ json: { nodeId: '90'.repeat(32) } }))
  await page.route('**/remote/devices', route => route.fulfill({ json: { devices: [] } }))
  await page.route('**/store/profile', route => route.fulfill({ json: { storeKey: '34'.repeat(32), role: 'seller', name: 'My store', network: 'testnet4' } }))
  await page.route('**/media', route => {
    uploads += 1
    return route.fulfill({ status: 413, contentType: 'text/plain', body: 'request body too large' })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Innstillinger' }).click()
  await page.getByRole('button', { name: 'Butikkinnstillinger' }).click()
  const avatar = page.locator('input[type=file][aria-label="Legg til profilbilde"]')
  await avatar.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(2 * 1024 * 1024 + 1) })
  await expect(page.locator('.ob-store-avatar-edit').getByRole('alert')).toHaveText(notShrunk)
  await page.locator('input[type=file][aria-label="Legg til banner"]').setInputFiles({ name: 'big.gif', mimeType: 'image/gif', buffer: Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(2 * 1024 * 1024)]) })
  await expect(page.locator('.ob-store-banner-edit').getByRole('alert')).toHaveText(notShrunk)
  expect(uploads).toBe(0)
  await avatar.setInputFiles(image('avatar.png'))
  await expect.poll(() => uploads).toBe(1)
  await expect(page.locator('.ob-store-avatar-edit').getByRole('alert')).toHaveText(tooLarge)
})

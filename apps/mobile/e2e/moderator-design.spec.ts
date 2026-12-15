import { test, expect, type Page } from '@playwright/test'

const caseId = 'ab'.repeat(16)
const otherId = 'ef'.repeat(16)
const outpoint = `${'cd'.repeat(32)}:0`
const lock = { state: 'unlocked', autoLockMinutes: 15, autoLockRange: [1, 60], lockInSecs: 900, failedAttempts: 0, retryAfterSecs: 0, rememberDevice: true, rememberAvailable: true, backupConfirmed: false, minPassphraseChars: 8 }
const letters = [
  { id: caseId, favors: 'buyer', memo: 'The parcel has not arrived. Tracking has not changed for twelve days. I requested a refund after contacting the seller.', outpoint, receivedHeight: 160400, ruled: false },
  { id: caseId, favors: 'vendor', memo: 'The order was dispatched with tracking. I have supplied the postage receipt and the latest carrier update.', outpoint, receivedHeight: 160402, ruled: false },
  { id: otherId, favors: 'buyer', memo: 'The item was returned and the refund is outstanding.', outpoint: `${'12'.repeat(32)}:1`, receivedHeight: 160390, ruled: true }
]

async function desk(page: Page, initial = letters, state = 'unlocked', moderates = true) {
  let disputes = initial.map(item => ({ ...item }))
  const status = { ...lock, state }
  const rulings: unknown[] = []
  let reveals = 0
  await page.addInitScript(() => localStorage.setItem('ob-home-device', '01'.repeat(32)))
  // A signed-in moderator presentation fixture, never a real browser credential.
  await page.route('**/', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="ob-home-node" content="true">') })
  })
  await page.route('**/remote/hello', route => route.fulfill({ json: { nodeId: '90'.repeat(32) } }))
  await page.route('**/network', route => route.fulfill({ json: { network: 'testnet4', confirmations: 1, moderates } }))
  await page.route('**/remote/devices', route => route.fulfill({ json: { devices: [
    { id: '11'.repeat(8), name: 'Desk browser', platform: 'browser', pairedAt: 1794315600, lastSeen: 1794316800, lastVia: 'web', pairedBy: null, thisDevice: true },
    { id: '22'.repeat(8), name: 'Operations laptop', platform: 'desktop', pairedAt: 1794229200, lastSeen: 1794315000, lastVia: 'tor', pairedBy: null, thisDevice: false }
  ] } }))
  await page.route('**/remote', route => route.fulfill({ json: { enabled: true, onion: `${'a'.repeat(56)}.onion`, devices: 2, webShop: true } }))
  await page.route('**/remote/pending', route => route.fulfill({ json: { pending: [] } }))
  for (const path of ['**/lock', '**/lock/activity']) await page.route(path, route => route.fulfill({ json: status }))
  await page.route('**/moderator/disputes', route => route.fulfill({ json: { disputes } }))
  await page.route('**/moderator/disputes/*/rule', route => {
    const body = route.request().postDataJSON()
    rulings.push(body)
    const id = route.request().url().split('/').at(-2)
    disputes = disputes.map(letter => letter.id === id && letter.favors === body.favor ? { ...letter, ruled: true } : letter)
    return route.fulfill({ json: {} })
  })
  await page.route('**/wallet/phrase', route => { reveals++; return route.fulfill({ status: 403, json: { error: "The backup phrase is shown only on the node's own machine." } }) })
  await page.goto('/')
  if (moderates) await expect(page.getByRole('heading', { name: 'Meklerbord', exact: true })).toBeVisible()
  return { rulings, reveals: () => reveals }
}

for (const [width, dark] of [[320, false], [768, true], [1366, false], [1920, true]] as const) {
  test(`moderator review and access views fit ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
    await desk(page)
    await expect(page.locator('.ob-case-queue li')).toHaveCount(1)
    await expect(page.getByRole('region', { name: 'Forklaring fra kjøper', exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Forklaring fra selger', exact: true })).toBeVisible()
    await expect(page.getByLabel('Lommebokpassfrase', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Parede enheter', exact: true })).toHaveCount(0)
    expect(await page.locator('.ob-desk').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
    await page.screenshot({ path: info.outputPath(`moderator-${width}.png`) })
    await page.getByRole('button', { name: 'Løst 1', exact: true }).click()
    await expect(page.locator('.ob-case-detail')).toContainText('Avgjort til fordel for kjøper')
    await page.getByRole('button', { name: 'Tilgang og enheter', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Parede enheter', exact: true })).toBeVisible()
    await expect(page.locator('.ob-device-list li')).toHaveCount(2)
    expect(await page.locator('.ob-desk').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
    await page.screenshot({ path: info.outputPath(`access-${width}.png`) })
    await page.getByRole('button', { name: 'Sett opp Tor Browser', exact: true }).click()
    const setup = page.getByRole('dialog', { name: 'Sett opp Tor Browser', exact: true })
    await expect(setup.getByLabel('Gi nettleseren et navn', { exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Tor Browser-legitimasjon', exact: true })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath(`browser-setup-${width}.png`) })
    await setup.getByRole('button', { name: 'Avbryt', exact: true }).click()
    if (width === 320) {
      await page.locator('.ob-moderator-mobile-menu > summary').click()
      await page.getByRole('button', { name: 'Lommeboksikkerhet', exact: true }).click()
      await expect(page.getByRole('dialog', { name: 'Lommeboksikkerhet', exact: true })).toBeVisible()
    }
  })
}

test('a ruling needs explicit review, cancellation sends nothing, and one ruling closes both letters', async ({ page }) => {
  const { rulings } = await desk(page)
  await page.getByRole('button', { name: 'Se over avgjørelse for kjøper', exact: true }).click()
  const confirmation = page.getByRole('dialog', { name: 'Bekreft endelig avgjørelse', exact: true })
  await expect(confirmation).toContainText('kan ikke endres')
  await confirmation.getByRole('button', { name: 'Avbryt', exact: true }).click()
  expect(rulings).toHaveLength(0)
  await page.getByRole('button', { name: 'Se over avgjørelse for selger', exact: true }).click()
  await confirmation.getByRole('button', { name: 'Bekreft avgjørelse for selger', exact: true }).click()
  await expect(confirmation).toHaveCount(0)
  expect(rulings).toEqual([{ favor: 'vendor' }])
  await expect(page.getByRole('heading', { name: 'Ingen tvister venter på gjennomgang', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Løst 2', exact: true }).click()
  await expect(page.locator('.ob-case-detail')).toContainText('Avgjort til fordel for selger')
  await expect(page.locator('.ob-case-detail')).toContainText('Lukket av avgjørelsen for den andre parten')
})

test('locked operators can review but cannot issue a ruling', async ({ page }) => {
  // Unlocking and then ruling run against real nodes in e2e/real/escrow-dispute.spec.ts.
  const { rulings } = await desk(page, letters, 'locked')
  await expect(page.getByRole('button', { name: 'Se over avgjørelse for kjøper', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Lås opp lommeboken', exact: true }).click()
  const security = page.getByRole('dialog', { name: 'Lommeboksikkerhet', exact: true })
  await expect(security).toContainText('signere en endelig escrow-avgjørelse')
  await expect(security.getByRole('button', { name: 'Lås opp med denne enheten', exact: true })).toHaveCount(0)
  expect(rulings).toHaveLength(0)
})

test('remote backup refusal removes the unusable reveal form', async ({ page }) => {
  const state = await desk(page)
  await page.getByRole('button', { name: 'Lommeboksikkerhet', exact: true }).click()
  const security = page.getByRole('dialog', { name: 'Lommeboksikkerhet', exact: true })
  await security.getByLabel('Lommebokpassfrase', { exact: true }).fill('disposable fixture passphrase')
  await security.getByRole('button', { name: 'Vis sikkerhetskopifrase', exact: true }).click()
  await expect(security.getByRole('heading', { name: 'Gjenoppretting av sikkerhetskopi er bare lokal', exact: true })).toBeVisible()
  await expect(security.getByLabel('Lommebokpassfrase', { exact: true })).toHaveCount(0)
  await expect(security.getByRole('button', { name: 'Vis sikkerhetskopifrase', exact: true })).toHaveCount(0)
  expect(state.reveals()).toBe(1)
})

test('empty and failed dispute responses have distinct states', async ({ page }, info) => {
  await desk(page, [])
  await expect(page.getByRole('heading', { name: 'Ingen tvister venter på gjennomgang', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('moderator-empty.png') })
  await page.route('**/moderator/disputes', route => route.fulfill({ status: 503, json: { error: 'Moderator mailbox unavailable.' } }))
  await page.getByRole('button', { name: 'Oppdater tvister', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Moderator mailbox unavailable.')
  await expect(page.getByRole('heading', { name: 'Tvister utilgjengelig', exact: true })).toBeVisible()
})

test('remote lock settings omit the local-only remembered-device option', async ({ page }) => {
  await desk(page)
  const settings: unknown[] = []
  await page.route('**/lock/settings', route => {
    settings.push(route.request().postDataJSON())
    return route.fulfill({ json: { ...lock, autoLockMinutes: 30 } })
  })
  await page.getByRole('button', { name: 'Lommeboksikkerhet', exact: true }).click()
  const security = page.getByRole('dialog', { name: 'Lommeboksikkerhet', exact: true })
  await security.locator('.ob-lock-details summary').click()
  const form = security.locator('.ob-lock-details form')
  await expect(form.getByRole('checkbox')).toHaveCount(0)
  await form.getByRole('combobox', { name: 'Lås etter inaktivitet', exact: true }).selectOption('30')
  await form.getByLabel('Lommebokpassfrase', { exact: true }).fill('disposable fixture passphrase')
  await form.getByRole('button', { name: 'Lagre låsinnstillinger', exact: true }).click()
  await expect.poll(() => settings).toEqual([{ passphrase: 'disposable fixture passphrase', autoLockMinutes: 30 }])
})

test('the desk and the marketplace lead to each other', async ({ page }, info) => {
  let role: string | null = null
  await page.route('**/store/profile', route => route.fulfill({ json: { storeKey: '34'.repeat(32), role } }))
  await desk(page)
  const heading = page.getByRole('heading', { name: 'Meklerbord', exact: true })
  const link = page.getByRole('button', { name: 'Meklerbord', exact: true })
  const marketplace = page.getByRole('button', { name: 'Åpne markedsplassen', exact: true })
  // A node with no shop role yet shows onboarding, which must still lead back.
  await marketplace.click()
  await expect(page.getByRole('heading', { name: 'Hvordan vil du bruke OpenBazaar?', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('desk-link-onboarding.png') })
  await link.click()
  await expect(heading).toBeVisible()
  role = 'buyer'
  await marketplace.click()
  await expect(page.getByRole('navigation', { name: 'Mekling', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('desk-link-sidebar.png') })
  await link.click()
  await expect(heading).toBeVisible()
})

test('a node that does not moderate opens the marketplace and offers no desk', async ({ page }) => {
  await page.route('**/store/profile', route => route.fulfill({ json: { storeKey: '34'.repeat(32), role: 'buyer' } }))
  await desk(page, letters, 'unlocked', false)
  await expect(page.getByRole('navigation', { name: 'Handel', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Meklerbord', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Meklerbord', exact: true })).toHaveCount(0)
})

test("this computer's own shop offers the desk when its node moderates", async ({ page }) => {
  await page.route('**/network', route => route.fulfill({ json: { network: 'testnet4', confirmations: 1, moderates: true } }))
  await page.route('**/moderator/disputes', route => route.fulfill({ json: { disputes: [] } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Meklerbord', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Meklerbord', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Logg ut', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Åpne markedsplassen', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Handel', exact: true })).toBeVisible()
})

test('a shop that still needs its pairing code offers the desk only once it is paired', async ({ page }) => {
  // e2e/server.mjs hands the page its disposable node's token; this page gets it only by pairing.
  let token = ''
  const pairs: unknown[] = []
  await page.route('**/', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace(/globalThis\.__OB_PAIR_TOKEN__="([0-9a-f]+)";/, (_, found) => { token = found; return '' }) })
  })
  await page.route('**/pair', route => { const body = route.request().postDataJSON(); pairs.push(body); return route.fulfill({ json: body?.code ? { token } : {} }) })
  await page.route('**/network', route => route.fulfill({ json: { network: 'testnet4', confirmations: 1, moderates: true } }))
  // The page is on 127.0.0.1, so it first offers to continue on this computer; this node will not start that session.
  await page.route('**/browser-session**', route => route.fulfill({ status: 403, json: { error: 'no session' } }))
  await page.goto('/')
  const pair = page.getByRole('button', { name: 'Fortsett på denne datamaskinen', exact: true })
  await expect(pair).toBeVisible()
  await expect(page.getByRole('button', { name: 'Meklerbord', exact: true })).toHaveCount(0)
  // Asking whether the node moderates never asks the node for a pairing code.
  expect(pairs).toEqual([])
  await pair.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Fortsett på denne datamaskinen', exact: true }).click()
  await page.getByLabel('Paret kode', { exact: true }).fill('ABCD-EFGH')
  await page.getByRole('button', { name: 'Pare nettleseren', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Meklerbord', exact: true })).toBeVisible()
  expect(pairs.at(-1)).toEqual({ code: 'ABCD-EFGH' })
})

test('a device that asks to pair is approved in the pairing dialog that covers the desk', async ({ page }) => {
  await desk(page)
  // Fixture values, never a real code.
  const code = { words: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'], link: `openbazaar://pair?v=2&s=${'a'.repeat(16)}&k=${'90'.repeat(32)}&o=${'a'.repeat(56)}`, expiresInSecs: 600 }
  const request = { requestId: '33'.repeat(16), name: 'Field phone', platform: 'ios', sas: ['🐶', '🐱', '🦊', '🐻'], sasNames: ['dog', 'cat', 'fox', 'bear'] }
  let waiting = false
  const decisions: unknown[] = []
  await page.route('**/remote/pairing', route => { waiting = true; return route.fulfill({ json: code }) })
  await page.route('**/remote/pending', route => route.fulfill({ json: { pending: waiting ? [request] : [] } }))
  await page.route('**/remote/pending/*', route => { decisions.push(route.request().postDataJSON()); waiting = false; return route.fulfill({ json: { device: null } }) })
  await page.getByRole('button', { name: 'Tilgang og enheter', exact: true }).click()
  await page.getByRole('button', { name: 'Pare en ny enhet', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Pare en ny enhet', exact: true })
  await expect(dialog.getByRole('group', { name: 'Ny paret kode', exact: true })).toBeVisible()
  // The phone's request arrives while the modal dialog is open; the page polls for it.
  const asking = dialog.getByRole('group', { name: 'Field phone vil pare seg', exact: true })
  await expect(asking).toContainText('dog')
  await expect(page.getByRole('group', { name: 'Field phone vil pare seg', exact: true })).toHaveCount(1)
  await asking.getByRole('button', { name: 'Godkjenn', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(decisions).toEqual([{ approve: true }])
})

// Fixture values, never a real code.
const pairingCode = { codeId: 'c0de'.repeat(3), words: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'], link: `openbazaar://pair?v=2&s=${'a'.repeat(16)}&k=${'90'.repeat(32)}&o=${'a'.repeat(56)}`, expiresInSecs: 600 }

test('a new pairing code is held until a phone can reach it, and shown with a warning when that takes too long', async ({ page }) => {
  await desk(page)
  let onion = 'publishing'
  await page.route('**/remote/pairing', route => { onion = 'publishing'; return route.fulfill({ json: { ...pairingCode, onion, lan: false } }) })
  // The node starts the code's ten minutes when it stops holding it, so the page shows that time and not the one from before the wait.
  await page.route('**/remote/pending', route => route.fulfill({ json: { pending: [], codes: [{ codeId: pairingCode.codeId, onion, expiresInSecs: 480 }] } }))
  await page.getByRole('button', { name: 'Tilgang og enheter', exact: true }).click()
  await page.getByRole('button', { name: 'Pare en ny enhet', exact: true }).click()
  const offer = page.getByRole('dialog', { name: 'Pare en ny enhet', exact: true }).getByRole('group', { name: 'Ny paret kode', exact: true })
  const qr = offer.getByRole('img', { name: 'Paret kode som QR-kode', exact: true })
  await expect(offer.getByRole('heading')).toContainText('Publiserer en privat adresse for denne koden')
  await expect(offer.getByRole('status')).toContainText('QR-koden og de åtte ordene vises her så snart den gjør det')
  await expect(offer.getByRole('heading')).toContainText(/0:0[1-9]/)
  await expect(qr).toHaveCount(0)
  await expect(offer.locator('.ob-pair-words')).toHaveCount(0)
  await expect(offer.getByText('Parelenke', { exact: true })).toHaveCount(0)

  onion = 'ready'
  await expect(qr).toBeVisible()
  await expect(offer.getByRole('heading')).toContainText(/Pare innen (8:00|7:5\d)/)
  await expect(offer.locator('.ob-pair-words li')).toHaveText(pairingCode.words)
  await expect(offer.getByRole('note')).toHaveCount(0)

  // The node gives up waiting after its limit: the code is shown, with what to expect.
  await offer.getByRole('button', { name: 'Ferdig', exact: true }).click()
  await page.getByRole('button', { name: 'Pare en ny enhet', exact: true }).click()
  await expect(offer.getByRole('heading')).toContainText('Publiserer en privat adresse for denne koden')
  await expect(qr).toHaveCount(0)
  onion = 'slow'
  await expect(qr).toBeVisible()
  await expect(offer.getByRole('note')).toContainText('tar uvanlig lang tid før den vises')
  await expect(offer.locator('.ob-pair-words li')).toHaveCount(8)
})

test('a pairing code that also works on the local network is shown at once', async ({ page }) => {
  await desk(page)
  await page.route('**/remote/pairing', route => route.fulfill({ json: { ...pairingCode, link: `${pairingCode.link}&l=192.168.1.20:8790`, onion: 'publishing', lan: true } }))
  await page.route('**/remote/pending', route => route.fulfill({ json: { pending: [], codes: [{ codeId: pairingCode.codeId, onion: 'publishing', expiresInSecs: 600 }] } }))
  await page.getByRole('button', { name: 'Tilgang og enheter', exact: true }).click()
  await page.getByRole('button', { name: 'Pare en ny enhet', exact: true }).click()
  const offer = page.getByRole('dialog', { name: 'Pare en ny enhet', exact: true }).getByRole('group', { name: 'Ny paret kode', exact: true })
  await expect(offer.getByRole('img', { name: 'Paret kode som QR-kode', exact: true })).toBeVisible()
  await expect(offer.getByRole('heading')).toContainText(/Pare innen (10:00|9:5\d)/)
  await expect(offer.getByRole('note')).toContainText('På samme nettverk som noden din virker denne koden nå')
})

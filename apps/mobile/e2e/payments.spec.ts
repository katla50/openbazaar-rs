import { test, expect, type Page } from '@playwright/test'
import { DIRECT_PAY_WARNING } from '../src/orderState.ts'

test.afterEach(async ({ page }) => {
  // Let any wallet refresh finish before Playwright disposes its API responses.
  await page.unrouteAll({ behavior: 'wait' })
})

async function checkout(page: Page) {
  await page.goto('/')
  await expect(page.locator('.ob-network-pill > summary')).toContainText('Testnet4')
  // A reload reopens the page that was showing, which may be the wallet.
  await page.getByRole('button', { name: 'Varer', exact: true }).click()
  await page
    .getByLabel('Søk i butikker og annonser', { exact: true })
    .fill('Field recordings')
  await page
    .getByRole('button', { name: 'Se Field recordings', exact: true })
    .click()
  await page.getByRole('button', { name: 'Kjøp nå', exact: true }).click()
  await page
    .getByLabel('Leveringsnotat eller kontakt for svar', { exact: true })
    .fill('Deliver through this disposable test node.')
  const created = page.waitForResponse(
    r => r.url().endsWith('/checkout') && r.request().method() === 'POST'
  )
  await page.getByRole('button', { name: 'Legg inn ordren', exact: true }).click()
  const response = await created
  expect(response.ok()).toBeTruthy()
  const receipt = await response.json()
  await expect(
    page.getByRole('heading', { name: 'Ordren er opprettet', exact: true })
  ).toBeVisible()
  await expect(
    page.getByText('Venter på betaling', { exact: true })
  ).toBeVisible()
  return { order: receipt.orders[0], id: receipt.orders[0].orderId as string }
}
async function fundedUi(page: Page, network = 'testnet4') {
  // Only supply the UI funding precondition: the disposable real node is unfunded.
  // Checkout and /pay hit that node. Its worker reports a real chain error against
  // the local failing Esplora stub. No funds or confirmations are fabricated there.
  await page.route('**/wallet', async route => {
    const response = await route.fetch()
    const wallet = await response.json()
    await route.fulfill({
      response,
      json: {
        ...wallet,
        network,
        syncError: null,
        balance: {
          ...wallet.balance,
          spendableSats: 1000000,
          confirmedSats: 1000000,
          totalSats: 1000000
        }
      }
    })
  })
}

const PASSPHRASE = 'e2e wallet passphrase'
const UNLOCKED = {
  state: 'unlocked',
  autoLockMinutes: 15,
  autoLockRange: [1, 60],
  lockInSecs: 900,
  failedAttempts: 0,
  retryAfterSecs: 0,
  rememberDevice: false,
  rememberAvailable: true,
  backupConfirmed: true,
  minPassphraseChars: 8
}
/** Set the passphrase on the real node (first run), or unlock it. */
async function protect(page: Page) {
  await page.getByRole('button', { name: 'Lommebok', exact: true }).click()
  await page.getByRole('button', { name: 'Lommebokinnstillinger', exact: true }).click()
  const setup = page.getByRole('heading', { name: 'Beskytt denne lommeboken' })
  const locked = page.getByRole('heading', { name: 'Lommeboken er låst' })
  const unlocked = page.getByRole('heading', { name: 'Visning er låst opp · betalinger krever passfrase' })
  await expect(setup.or(locked).or(unlocked)).toBeVisible()
  if (await setup.isVisible()) {
    await page.getByLabel('Lommebokpassfrase', { exact: true }).fill(PASSPHRASE)
    await page.getByLabel('Gjenta passfrasen', { exact: true }).fill(PASSPHRASE)
    await page.getByRole('button', { name: 'Sett passfrase', exact: true }).click()
    await expect(page.locator('.ob-backup-phrase li')).toHaveCount(12)
    const words = await page.locator('.ob-backup-phrase li').allInnerTexts()
    await page.getByRole('button', { name: 'Jeg har skrevet det ned', exact: true }).click()
    for (const label of await page.locator('.ob-wallet-lock .ob-field span').allInnerTexts())
      await page
        .getByLabel(label, { exact: true })
        .fill(words[Number(label.replace('Ord ', '')) - 1])
    await page.getByRole('button', { name: 'Bekreft sikkerhetskopi', exact: true }).click()
  } else if (await locked.isVisible()) {
    await page.getByLabel('Lommebokpassfrase', { exact: true }).fill(PASSPHRASE)
    await page.getByRole('button', { name: 'Lås opp lommeboken', exact: true }).click()
  }
  await expect(unlocked).toBeVisible()
  await page.getByRole('dialog', { name: 'Lommebokinnstillinger', exact: true }).getByRole('button', { name: 'Ferdig', exact: true }).click()
}
/**
 * An unlocked wallet and a node that quotes and issues tickets. The node's
 * own lock, quote, and ticket checks are covered by the Rust tests.
 */
async function steppedUp(page: Page, network = 'testnet4') {
  const tickets: { quote: string; passphrase: string }[] = []
  const terms = (orderId: string) => ({
    orderId,
    network,
    amountSats: 4321,
    feeCapSats: 300,
    address: `${network === 'mainnet' ? 'bc1q' : 'tb1q'}quotedbythenode${'x'.repeat(42)}`,
    recipientScript: '0014',
    feeRateSatVb: 2,
    expiresInSecs: 60
  })
  for (const path of ['**/lock', '**/lock/activity'])
    await page.route(path, route => route.fulfill({ json: UNLOCKED }))
  await page.route('**/orders/*/pay/quote', route => {
    const id = decodeURIComponent(route.request().url().split('/').at(-3) ?? '')
    return route.fulfill({ json: { ...terms(id), quote: `q-${id}` } })
  })
  await page.route('**/spend-tickets', route => {
    const body = route.request().postDataJSON()
    tickets.push(body)
    const id = String(body.quote).slice(2)
    return route.fulfill({ json: { ...terms(id), ticket: `t-${id}` } })
  })
  return tickets
}
async function stepUp(page: Page, confirm = 'Bekreft betaling') {
  await page.getByLabel('Lommebokpassfrase', { exact: true }).fill(PASSPHRASE)
  await page.getByRole('button', { name: confirm, exact: true }).click()
}

test('testnet4 wallet, setup, real checkout, and a real quote request', async ({
  page
}, testInfo) => {
  await page.goto('/')
  await expect(page.locator('.ob-network-pill > summary')).toContainText('Testnet4')
  await page.locator('.ob-network-pill > summary').click()
  await expect(
    page.getByText('Testnet4 · testmynter, uten verdi', { exact: true })
  ).toBeVisible()
  await page.locator('.ob-network-pill > summary').click()
  await protect(page)
  await page.locator('.ob-wallet-connection > summary').click()
  await expect(page.getByText('Bare din egen kjedeserver ser adressene denne lommeboken følger.')).toBeVisible()
  await expect(page.locator('.ob-wallet-hub')).not.toContainText('--proxy')
  await page.locator('.ob-wallet-hub').screenshot({ path: testInfo.outputPath('wallet-unlocked.png') })
  const receive = page.locator('.ob-wallet-receive code')
  await expect(receive).toHaveText(/^tb1/)
  const original = await receive.innerText()
  await page.getByRole('button', { name: 'Vis QR-kode', exact: true }).click()
  await expect(
    page.getByRole('img', { name: 'QR-kode for bitcoin-betaling' })
  ).toHaveAttribute('data-payment-uri', `bitcoin:${original}`)
  await page.getByRole('dialog', { name: 'Motta bitcoin', exact: true }).getByRole('button', { name: 'Ferdig', exact: true }).click()
  await page.getByRole('button', { name: 'Ny adresse', exact: true }).click()
  await expect(receive).not.toHaveText(original)
  await page.getByRole('button', { name: 'Vis QR-kode', exact: true }).click()
  await expect(
    page.getByRole('img', { name: 'QR-kode for bitcoin-betaling' })
  ).toHaveAttribute('data-payment-uri', `bitcoin:${await receive.innerText()}`)
  await page.getByRole('dialog', { name: 'Motta bitcoin', exact: true }).getByRole('button', { name: 'Ferdig', exact: true }).click()
  const { id } = await checkout(page)
  const pay = page.getByRole('button', {
    name: 'Betal fra nodelommeboken',
    exact: true
  })
  await expect(pay).toBeDisabled()
  await fundedUi(page)
  await page
    .getByRole('button', { name: 'Fyll nodelommeboken', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Oppdater lommeboken', exact: true })
    .click()
  await expect(page.locator('.ob-wallet-amount strong').first()).toContainText(
    '1 000 000'
  )
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  await page
    .getByRole('button', { name: /^Ordre fra Marlow Goods/ })
    .filter({ hasText: `#${id.slice(0, 8)}` })
    .click()
  await expect(pay).toBeEnabled()
  const pays: string[] = []
  page.on('request', r => {
    if (r.url().endsWith(`/orders/${id}/pay`)) pays.push(r.url())
  })
  const quoted = page.waitForResponse(
    r =>
      r.url().endsWith(`/orders/${id}/pay/quote`) &&
      r.request().method() === 'POST'
  )
  await pay.click()
  // The disposable node's chain stub fails, so the real quote cannot sync.
  const response = await quoted
  expect(response.status()).toBe(502)
  expect(
    /^[a-f0-9]{64}$/i.test(response.request().headers()['x-ob-pair'] ?? '')
  ).toBeTruthy()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(pays).toEqual([])
})

test('mainnet shows the node’s terms and needs the passphrase before confirm:true', async ({
  page, context
}, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { id, order } = await checkout(page)
  await fundedUi(page, 'mainnet')
  const tickets = await steppedUp(page, 'mainnet')
  await page.route('**/network', async route => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: { ...(await response.json()), network: 'mainnet' }
    })
  })
  let state = {
    ...order,
    id,
    created: 1,
    network: 'mainnet',
    receivedSats: 0,
    confirmations: 0,
    txids: [],
    paying: false,
    payment: {
      ...order.payment,
      network: 'mainnet',
      address: 'bc1qtestmainnetdisplayonly'
    }
  }
  await page.route(`**/orders/${id}`, route => route.fulfill({ json: state }))
  await page.route('**/orders', route =>
    route.fulfill({ json: { orders: [state] } })
  )
  const bodies: unknown[] = []
  // This endpoint is intercepted: no mainnet transaction is attempted.
  await page.route(`**/orders/${id}/pay`, async route => {
    bodies.push(route.request().postDataJSON())
    state = { ...state, paying: true }
    await route.fulfill({ status: 202, json: state })
  })
  await page.reload()
  await expect(page.locator('.ob-network-pill > summary')).toContainText('Mainnet')
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  await page
    .getByRole('button', { name: /^Ordre fra Marlow Goods/ })
    .click()
  const pay = page.getByRole('button', {
    name: 'Betal fra nodelommeboken',
    exact: true
  })
  await expect(pay).toBeEnabled()
  await pay.click()
  const dialog = page.getByRole('dialog', { name: 'Sende ekte bitcoin?' })
  await expect(dialog).toBeVisible()
  // The node's quoted values, not the order the client already had.
  await expect(dialog).toContainText('bc1qquotedbythenode')
  await expect(dialog).toContainText('4 321 sats')
  expect(bodies).toEqual([])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(dialog).toBeVisible()
  const box = await dialog.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(16)
  expect(box!.x + box!.width).toBeLessThanOrEqual(304)
  await expect(dialog.getByLabel('Lommebokpassfrase', { exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: 'Kopier betalingsadresse', exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`bc1qquotedbythenode${'x'.repeat(42)}`)
  expect(bodies).toEqual([])
  await expect(dialog.getByRole('button', { name: 'Avbryt', exact: true })).toBeInViewport()
  await expect(dialog.getByRole('button', { name: 'Bekreft mainnet-betaling', exact: true })).toBeInViewport()
  await page.screenshot({ path: testInfo.outputPath('mainnet-dialog-320.png') })
  await page.getByRole('button', { name: 'Avbryt', exact: true }).click()
  expect(bodies).toEqual([])
  expect(tickets).toEqual([])
  await pay.click()
  await stepUp(page, 'Bekreft mainnet-betaling')
  await expect
    .poll(() => bodies)
    .toEqual([{ ticket: `t-${id}`, confirm: true }])
  expect(tickets).toEqual([{ quote: `q-${id}`, passphrase: PASSPHRASE }])
  await expect(pay).toBeDisabled()
})

test('partial payment QR, confirmations, tx links, and status polling', async ({
  page
}) => {
  const { id, order } = await checkout(page)
  await fundedUi(page)
  let state = {
    ...order,
    id,
    created: 1,
    network: 'testnet4',
    receivedSats: 1500,
    confirmations: 0,
    txids: ['a'.repeat(64)],
    paying: false
  }
  await page.route(`**/orders/${id}`, route => route.fulfill({ json: state }))
  await page.route('**/orders', route =>
    route.fulfill({ json: { orders: [state] } })
  )
  await page.clock.install()
  const walletLoaded = page.waitForResponse(r => r.url().endsWith('/wallet'))
  await page.reload()
  await (await walletLoaded).finished()
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  const loaded = page.waitForResponse(r => r.url().endsWith(`/orders/${id}`))
  await page
    .getByRole('button', { name: /^Ordre fra Marlow Goods/ })
    .click()
  await loaded
  const due = order.totalSats - 1500
  await expect(
    page.getByText(
      `Fortsatt skyldig: ${due.toLocaleString('nb-NO').replace(/[\u00a0\u202f]/g, ' ')} sats (${(due / 1e8).toFixed(8)} BTC)`,
      { exact: true }
    )
  ).toBeVisible()
  await page.locator('.ob-external-payment summary').click()
  await expect(
    page.getByRole('img', { name: 'QR-kode for bitcoin-betaling' })
  ).toHaveAttribute(
    'data-payment-uri',
    `bitcoin:${order.payment.address}?amount=${(due / 1e8).toFixed(8)}`
  )
  await expect(page.getByText('a'.repeat(64))).toBeVisible()
  await expect(page.locator('a[href*="mempool.space"]')).toHaveCount(0)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.getByRole('button', { name: 'Transaksjonspersonvern', exact: true }).click()
  await expect(page.getByRole('tooltip')).toContainText(/arver ikke Tor/)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  state = { ...state, receivedSats: order.totalSats, status: 'Payment seen' }
  await page.clock.fastForward(13000)
  await expect(page.locator('.ob-order-next h2')).toHaveText(
    'Betaling registrert'
  )
  state = { ...state, status: 'Paid', confirmations: 2 }
  await page.clock.fastForward(13000)
  await expect(page.locator('.ob-order-next h2')).toHaveText('Betalt')
  await expect(page.getByText('Bekreftet', { exact: true })).toBeVisible()
  await expect(page.locator('.ob-order-payment').getByText(/Venter på/)).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Betal fra nodelommeboken', exact: true })
  ).toHaveCount(0)
})

test('a direct order to a store on another node warns above the payment details', async ({
  page
}) => {
  const { id, order } = await checkout(page)
  await fundedUi(page)
  const local = {
    ...order,
    id,
    created: 1,
    network: 'testnet4',
    receivedSats: 0,
    confirmations: 0,
    txids: [],
    paying: false
  }
  let state: Record<string, unknown> = local
  await page.route(`**/orders/${id}`, route => route.fulfill({ json: state }))
  await page.route('**/orders', route =>
    route.fulfill({ json: { orders: [state] } })
  )
  await page.clock.install()
  await page.reload()
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  const loaded = page.waitForResponse(r => r.url().endsWith(`/orders/${id}`))
  await page
    .getByRole('button', { name: /^Ordre fra Marlow Goods/ })
    .click()
  await loaded
  const pay = page.getByRole('button', {
    name: 'Betal fra nodelommeboken',
    exact: true
  })
  const warning = page.getByRole('note').filter({ hasText: DIRECT_PAY_WARNING })
  await expect(pay).toBeVisible()
  await expect(warning).toHaveCount(0)
  state = { ...local, remote: { delivered: true, seller: 'ab'.repeat(32) } }
  await page.clock.fastForward(16000)
  await expect(warning).toBeVisible()
  await expect(pay).toBeVisible()
  // The pay button, and the address and QR code under it, come after the warning.
  const above = await warning.evaluate(note =>
    ['button.ob-primary', '.ob-external-payment'].every(selector => {
      const node = note.closest('.ob-order-payment')?.querySelector(selector)
      return (
        !!node &&
        !!(note.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
      )
    })
  )
  expect(above).toBe(true)
  state = { ...state, receivedSats: order.totalSats, status: 'Paid' }
  await page.clock.fastForward(16000)
  await expect(page.locator('.ob-order-next h2')).toHaveText('Betalt')
  await expect(warning).toHaveCount(0)
})

test('a Zcash order to a store on another node shows the warning, the seller\'s rate, and the seller\'s updates', async ({
  page
}) => {
  const { id, order } = await checkout(page)
  const address = 'utest1' + 'q'.repeat(60)
  const payment = {
    rail: 'zec',
    network: 'testnet',
    pool: 'ironwood',
    zcashAddress: address,
    uri: `zcash:${address}?amount=0.02277608`,
    amountZatoshi: '2277608',
    receivedZatoshi: '0',
    satsPerZec: 1_229_360,
    priceSats: 28_000,
    expiresAt: 4_000_000_000,
    confirmationsNeeded: 30,
    watched: []
  }
  let state: Record<string, unknown> = {
    ...order,
    id,
    created: 1,
    network: 'testnet4',
    totalSats: 28_000,
    receivedSats: 0,
    confirmations: 0,
    txids: [],
    paying: false,
    payment,
    remote: { delivered: true }
  }
  await page.route(`**/orders/${id}`, route => route.fulfill({ json: state }))
  await page.route('**/orders', route => route.fulfill({ json: { orders: [state] } }))
  await page.clock.install()
  await page.reload()
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  await page.getByRole('button', { name: /^Ordre fra Marlow Goods/ }).click()
  const warning = page.getByRole('note').filter({ hasText: DIRECT_PAY_WARNING })
  await expect(warning).toBeVisible()
  await expect(page.getByRole('img', { name: /QR-kode/ })).toHaveAttribute('data-payment-uri', payment.uri)
  await expect(page.getByText("Selgerens node fastsatte beløpet: 28 000 sats til kursen 1 229 360 sats for 1 ZEC. Den følger denne adressen og forteller noden din når betalingen kommer.", { exact: true })).toBeVisible()
  // This node's Zcash wallet is off, so it does not offer to pay from it.
  await expect(page.getByRole('button', { name: 'Betal fra nodelommeboken', exact: true })).toHaveCount(0)
  await expect(page.getByText("Lommeboken for Zcash er av på denne noden, så betal med en annen Zcash-lommebok.", { exact: true })).toBeVisible()
  const network = await (await page.request.get('/network')).json()
  await page.route('**/network', route => route.fulfill({ json: { ...network, zecBackend: { ...network.zecBackend, enabled: true, backend: 'mock' } } }))
  await page.reload()
  await page.getByRole('complementary', { name: 'Hovednavigasjon', exact: true }).getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  const loaded = page.waitForResponse(r => r.url().endsWith(`/orders/${id}`))
  await page.getByRole('button', { name: /^Ordre fra Marlow Goods/ }).click()
  await loaded
  await expect(page.getByRole('button', { name: 'Betal fra nodens lommebok', exact: true })).toBeVisible()
  state = { ...state, status: 'Payment seen', confirmations: 3, payment: { ...payment, receivedZatoshi: '2277608', seenInTime: true } }
  await page.clock.fastForward(16000)
  await expect(page.getByText('Betaling registrert. Venter på 27 bekreftelser til.', { exact: true })).toBeVisible()
  await expect(page.getByText('Mottatt 0.02277608 / 0.02277608 ZEC', { exact: true })).toBeVisible()
  await expect(warning).toHaveCount(0)
  state = { ...state, status: 'Paid', confirmations: 30 }
  await page.clock.fastForward(16000)
  await expect(page.locator('.ob-order-next h2')).toHaveText('Betalt')
})

test('network mismatch and escrow are read-only', async ({ page }) => {
  const { id, order } = await checkout(page)
  await fundedUi(page)
  let state = {
    ...order,
    id,
    created: 1,
    network: 'mainnet',
    receivedSats: 0,
    confirmations: 0,
    txids: [],
    paying: false
  }
  await page.route(`**/orders/${id}`, route => route.fulfill({ json: state }))
  await page.route('**/orders', route =>
    route.fulfill({ json: { orders: [state] } })
  )
  await page.clock.install()
  const walletLoaded = page.waitForResponse(r => r.url().endsWith('/wallet'))
  await page.reload()
  await (await walletLoaded).finished()
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  const loaded = page.waitForResponse(r => r.url().endsWith(`/orders/${id}`))
  await page
    .getByRole('button', { name: /^Ordre fra Marlow Goods/ })
    .click()
  await loaded
  await expect(
    page.getByRole('button', { name: 'Betal fra nodelommeboken', exact: true })
  ).toBeDisabled()
  await expect(
    page.getByText('Ordren, lommeboken og noden må være på samme nettverk før du betaler.')
  ).toBeVisible()
  state = { ...state, settlement: 'escrow', status: 'Awaiting vendor terms' }
  await page.clock.fastForward(13000)
  await expect(
    page.getByText(
      'Venter på at selgeren oppgir escrow-adressen og beløpene. Du kan betale fra denne noden eller en annen lommebok når vilkårene kommer.'
    )
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Betal fra nodelommeboken', exact: true })
  ).toHaveCount(0)
})

test('escrow awaiting funding can be paid from the node or another wallet', async ({ page }) => {
  const { id, order } = await checkout(page)
  await fundedUi(page)
  const state = {
    ...order,
    id,
    created: 1,
    network: 'testnet4',
    settlement: 'escrow',
    status: 'Awaiting funding',
    receivedSats: 0,
    confirmations: 0,
    txids: [],
    paying: false,
    payment: null,
    escrow: {
      fundingSats: 18000,
      timeoutHeight: 1,
      address: 'tb1qtestescrow000000000000000000000000000',
      outpoint: '',
      signaturesRequired: 2
    }
  }
  await page.route(`**/orders/${id}`, route => route.fulfill({ json: state }))
  await page.route('**/orders', route => route.fulfill({ json: { orders: [state] } }))
  await page.clock.install()
  const walletLoaded = page.waitForResponse(r => r.url().endsWith('/wallet'))
  await page.reload()
  await (await walletLoaded).finished()
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  await page.getByRole('button', { name: /^Ordre fra Marlow Goods/ }).click()
  await expect(page.getByRole('button', { name: 'Betal fra nodelommeboken', exact: true })).toBeVisible()
  await page.getByText('Betal fra en annen lommebok', { exact: true }).click()
  await expect(page.getByText('tb1qtestescrow000000000000000000000000000')).toBeVisible()
})

test('a multi-seller checkout submits one separate pay request per seller', async ({
  page
}) => {
  await fundedUi(page)
  const tickets = await steppedUp(page)
  const bodies: Record<string, unknown> = {}
  await page.route('**/orders/*/pay', route => {
    const id = decodeURIComponent(route.request().url().split('/').at(-2) ?? '')
    bodies[id] = route.request().postDataJSON()
    return route.fulfill({ status: 202, json: { error: 'unused' } })
  })
  await page.goto('/')
  for (const title of ['Field recordings', 'Weeknight recipes']) {
    await page.getByLabel('Søk i butikker og annonser', { exact: true }).fill(title)
    await page
      .getByRole('button', { name: `Se ${title}`, exact: true })
      .click()
    await page.getByRole('button', { name: 'Legg i handlekurven', exact: true }).click()
    await page.getByRole('button', { name: 'Tilbake til varer', exact: true }).click()
  }
  await page.getByRole('navigation', { name: 'Handel', exact: true }).getByRole('button', { name: 'Handlekurven din', exact: true }).click()
  await page
    .getByRole('button', { name: 'Fortsett til kassen', exact: true })
    .click()
  await page
    .getByLabel('Leveringsnotat eller kontakt for svar', { exact: true })
    .fill('Digital test delivery.')
  const created = page.waitForResponse(
    r => r.url().endsWith('/checkout') && r.request().method() === 'POST'
  )
  await page.getByRole('button', { name: 'Legg inn ordren', exact: true }).click()
  const receipt = await (await created).json()
  expect(receipt.orders).toHaveLength(2)
  const panels = page.locator('.ob-seller-receipt')
  await expect(panels).toHaveCount(2)
  for (let i = 0; i < 2; i++) {
    const button = panels
      .nth(i)
      .getByRole('button', { name: 'Betal fra nodelommeboken', exact: true })
    await expect(button).toBeEnabled()
    const id = receipt.orders[i].orderId
    await button.click()
    await stepUp(page)
    await expect.poll(() => bodies[id]).toEqual({ ticket: `t-${id}` })
  }
  expect(tickets.map(t => t.quote)).toEqual(
    receipt.orders.map((o: { orderId: string }) => `q-${o.orderId}`)
  )
})

test('pending payments disable spending and node failures remain visible', async ({
  page
}) => {
  const { id, order } = await checkout(page)
  await fundedUi(page)
  await steppedUp(page)
  let state = {
    ...order,
    id,
    created: 1,
    network: 'testnet4',
    receivedSats: 0,
    confirmations: 0,
    txids: [],
    paying: true,
    payError: null as string | null
  }
  await page.route(`**/orders/${id}`, route => route.fulfill({ json: state }))
  await page.route('**/orders', route =>
    route.fulfill({ json: { orders: [state] } })
  )
  await page.clock.install()
  const walletLoaded = page.waitForResponse(r => r.url().endsWith('/wallet'))
  await page.reload()
  await (await walletLoaded).finished()
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  // The first order fetch must finish before the clock jumps, or the poll joins it.
  const loaded = page.waitForResponse(r => r.url().endsWith(`/orders/${id}`))
  await page
    .getByRole('button', { name: /^Ordre fra Marlow Goods/ })
    .click()
  await loaded
  const pay = page.getByRole('button', {
    name: 'Betal fra nodelommeboken',
    exact: true
  })
  await expect(pay).toBeDisabled()
  state = {
    ...state,
    paying: false,
    payError: 'Insufficient funds including the network fee.'
  }
  await page.clock.fastForward(13000)
  // The wallet card may show its own alert; this one belongs to the payment.
  await expect(
    page.getByRole('alert').filter({ hasText: 'Insufficient funds including the network fee.' })
  ).toBeVisible()
  await expect(pay).toBeEnabled()
  let status = 409
  await page.route(`**/orders/${id}/pay`, route =>
    route.fulfill({
      status,
      json: {
        error:
          status === 409
            ? 'This order is already being paid.'
            : 'The order address belongs to another network.'
      }
    })
  )
  await pay.click()
  await stepUp(page)
  await expect(page.getByRole('alert')).toContainText(
    'This order is already being paid.'
  )
  status = 400
  await expect(pay).toBeEnabled()
  await pay.click()
  await stepUp(page)
  await expect(page.getByRole('alert')).toContainText(
    'The order address belongs to another network.'
  )
})

test('an unconfirmed payment can be sped up with the passphrase and a fee cap', async ({ page }) => {
  const { id } = await checkout(page)
  const sent = 'ab'.repeat(32)
  const seen = (o: Record<string, unknown>) =>
    o.id === id ? { ...o, status: 'Payment seen', payTxid: sent, txids: [sent], receivedSats: o.totalSats, confirmations: 0 } : o
  await page.route('**/orders', async route => {
    const response = await route.fetch()
    const list = await response.json()
    await route.fulfill({ response, json: { ...list, orders: list.orders.map(seen) } })
  })
  await page.route(`**/orders/${id}`, async route => {
    const response = await route.fetch()
    await route.fulfill({ response, json: seen(await response.json()) })
  })
  for (const path of ['**/lock', '**/lock/activity'])
    await page.route(path, route => route.fulfill({ json: UNLOCKED }))
  const bumps: unknown[] = []
  await page.route(`**/orders/${id}/pay/bump`, route => {
    bumps.push(route.request().postDataJSON())
    return route.fulfill({ json: { orderId: id, replacedTxid: sent, txid: 'cd'.repeat(32), feeSats: 600, feeRateSatVb: 4 } })
  })
  await page.getByRole('button', { name: 'Ordrene dine', exact: true }).click()
  await page.getByRole('button').filter({ hasText: 'Betaling registrert' }).first().click()
  await expect(page.getByRole('button', { name: 'Betal fra nodelommeboken', exact: true })).toHaveCount(0)
  await page.getByText('Få fart på betalingen', { exact: true }).click()
  const form = page.getByRole('form', { name: 'Få fart på betalingen' })
  await form.getByLabel('Gebyrrate (sat/vB)').fill('4')
  await form.getByLabel('Lommebokpassfrase').fill(PASSPHRASE)
  await form.getByRole('button', { name: 'Øk gebyret', exact: true }).click()
  await expect.poll(() => bumps).toEqual([{ feeRateSatVb: 4, maxFeeSats: 1200, passphrase: PASSPHRASE }])
  await expect(form.getByLabel('Lommebokpassfrase')).toHaveValue('')
})

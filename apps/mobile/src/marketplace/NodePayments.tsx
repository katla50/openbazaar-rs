import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import QRCode from 'qrcode'
import { t } from '../i18n'
import {
  fetchOrder,
  fetchOrders,
  type BuyerOrder,
  type CurrencyCode,
  type SellerOrder
} from '../catalog'
import {
  amountDue,
  bitcoinAmount,
  bitcoinUri,
  fetchNetwork,
  fetchWallet,
  newWalletAddress,
  payOrder,
  privacyStatus,
  EXTERNAL_TX_NOTE,
  type NetworkInfo,
  type WalletActivity
} from '../nodeWallet'
import { chainHeightLabel, networkInfo } from '../networkInfo'
import { connectionRows } from '../walletConnection'
import { paymentStatusView } from '../paymentStatus'
import {
  canOfferBitcoinPay,
  confirmationTarget,
  directPayWarning,
  sellerZcashNote,
  moneroDue,
  zcashDue,
  ORDER_STATUS,
  orderPollingDone,
  payKind
} from '../orderState'
import { useNodeResource } from '../useNodeResource'
import { fetchWalletRates } from '../walletFiat'
import { LightningOrderPayment } from './LightningPayment'
import { FiatEstimate } from './FiatEstimate'
import { isLocked, lockWallet, quotePayment, type LockStatus, type Quote, type Ticket } from '../walletLock'
import { RailMark } from './RailMark'
import { Dialog, SpendConfirmDialog, UnlockDialog, WalletLockPanel, useLockState } from './WalletLock'
import { ShieldedPay } from './ShieldedPay'
import { PageHeading } from './PageHeading'
import { onThisComputer, pairShop, shopPairingMessage } from '../catalog'
import { copyValueLabel } from '../copyControl'
import { InfoTip } from './InfoTip'
import { orderStatusText } from '../orderStatus'
import { CopyAddress, CopyButton } from './CopyAddress'
import { pairingKind, pairingWalletPrompt } from '../pairingUi'
import { SpeedUpPayment } from './SpeedUpPayment'
import { BitcoinSendButton } from './BitcoinSend'
import { DisputePanel } from './DisputePanel'

function usePaymentState(activeWallet: boolean, onWallet: () => void, enabled: boolean) {
  const network = useNodeResource(fetchNetwork, 30000, enabled)
  const wallet = useNodeResource(fetchWallet, 15000, activeWallet && enabled)
  const rates = useNodeResource(fetchWalletRates, 60000, activeWallet && enabled)
  const lock = useLockState(enabled)
  return { network, wallet, rates, lock, onWallet }
}
type PaymentState = ReturnType<typeof usePaymentState>
const NodeContext = createContext<PaymentState | null>(null)
export function usePairedNode() {
  const node = useContext(NodeContext)
  if (!node) throw new Error(t('nodePayments.missingContext'))
  return node
}
export function NodePaymentsProvider({
  activeWallet,
  onWallet,
  enabled = true,
  children
}: {
  activeWallet: boolean
  onWallet: () => void
  enabled?: boolean
  children: ReactNode
}) {
  return (
    <NodeContext.Provider value={usePaymentState(activeWallet, onWallet, enabled)}>
      {children}
    </NodeContext.Provider>
  )
}
export function NetworkBadge() {
  const { network } = usePairedNode()
  const info = network.data ? networkInfo(network.data) : null
  const warning = network.data ? privacyStatus(network.data) : ''
  const shortLabel = network.error
    ? t('nodePayments.offline')
    : !info
      ? t('nodePayments.checking')
      : info.network === 'testnet4'
        ? t('nodePayments.testnet4')
        : t('nodePayments.mainnet')
  const detailTitle = info
    ? info.network === 'testnet4'
      ? t('nodePayments.testnet4NoValue')
      : t('nodePayments.mainnet')
    : shortLabel
  return (
    <details
      className={`ob-network-pill ${network.error ? 'is-offline' : !network.data ? 'is-loading' : ''}`}
    >
      <summary title={info ? `${detailTitle} · ${chainHeightLabel(info)}` : shortLabel}>
        <span className='ob-status-dot' aria-hidden='true' />
        <span>{shortLabel}</span>
      </summary>
      <div className='ob-network-pill-panel' role='status'>
        <strong>{detailTitle}</strong>
        {network.error
          ? <p>{t('nodePayments.networkUnavailable')}</p>
          : !info
            ? <p>{t('nodePayments.checkingNetwork')}</p>
            : <p>{chainHeightLabel(info)}</p>}
        {warning ? <p>{warning}</p> : null}
      </div>
    </details>
  )
}
function ConnectionCard({ info }: { info: NetworkInfo }) {
  const rows = connectionRows(info)
  return (
    <details className='ob-wallet-connection'>
      <summary>{t('wallet.connectionPrivacy')}<span>{privacyStatus(info) || t('nodePayments.connectionDetails')}</span></summary>
      <dl className='ob-privacy-rows'>
        {rows.map(row => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
export function WalletAmount({
  sats,
  currency,
  testCoins
}: {
  sats: number
  currency: CurrencyCode
  testCoins: boolean
}) {
  const { rates } = usePairedNode()
  return (
    <div className='ob-wallet-amount'>
      <strong>
        {sats.toLocaleString('en-US')} <small>sats</small>
      </strong>
      <span>{bitcoinAmount(sats)} BTC</span>
      <FiatEstimate coins={sats / 1e8} rate={rates.data?.btc} currency={currency} testCoins={testCoins} />
    </div>
  )
}
export function CopyPaymentValue({
  label,
  value,
  help,
  children,
  button = false
}: {
  label: string
  value: string
  help?: ReactNode
  children?: ReactNode
  button?: boolean
}) {
  return (
    <div className='ob-copy-value'>
      <span className='ob-copy-label'>{label}{help && <InfoTip label={t('nodePayments.transactionPrivacy')}>{help}</InfoTip>}</span>
      <code>{value}</code>
      <div className='ob-copy-actions'>
        <CopyButton value={value} label={copyValueLabel(label)} className={button ? 'ob-secondary' : 'ob-text-link'}/>
        {children}
      </div>
    </div>
  )
}
export function PaymentQr({ value, paper = false, label = t('nodePayments.bitcoinQr') }: { value: string; paper?: boolean; label?: string }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    setSrc('')
    setError(false)
    void QRCode.toString(value, {
      type: 'svg',
      margin: paper ? 2 : 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#071824', light: paper ? '#fbfaf7' : '#ffffff' }
    }).then(
      svg => {
        if (active) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
      },
      () => {
        if (active) setError(true)
      }
    )
    return () => {
      active = false
    }
  }, [value, paper])
  return error ? (
    <p role='alert'>{t('nodePayments.qrUnavailable')}</p>
  ) : src ? (
    <img
      className={paper ? 'ob-payment-qr is-paper' : 'ob-payment-qr'}
      width={224}
      height={224}
      src={src}
      alt={label}
      data-payment-uri={value}
    />
  ) : (
    <p role='status'>{t('nodePayments.preparingQr')}</p>
  )
}
export function WalletPanel({ currency, onOrders, embedded = false }: {
  currency: CurrencyCode
  onOrders?: () => void
  embedded?: boolean
}) {
  const { wallet, network, rates, lock } = usePairedNode()
  const orders = useNodeResource(fetchOrders, 15000, !!onOrders)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [settings, setSettings] = useState(false)
  const [receive, setReceive] = useState(false)
  const [locking, setLocking] = useState(false)
  const [freshAddress, setFreshAddress] = useState<{ network: string; address: string } | null>(null)
  const current = wallet.data
  const status = lock.data
  const mismatch = !!current && !!network.data && current.network !== network.data.network
  const pairing = [error, wallet.error, network.error, lock.error].some(message => !!message && shopPairingMessage(message))
  const pairingPrompt = pairingWalletPrompt(pairingKind(onThisComputer()))
  const address = current && freshAddress?.network === current.network ? freshAddress.address : current?.receiveAddress
  const testCoins = current?.network !== 'mainnet'
  const receiveBlocked = !address || mismatch || !!wallet.error || !!network.error || pairing
  const dueOrders = (orders.data ?? []).filter(order =>
    order.status === ORDER_STATUS.awaitingPayment && payKind(order) === 'btc' && !order.payTxid && !order.paying && amountDue(order.totalSats, order.receivedSats) > 0)
  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try { await Promise.all([wallet.refresh(), network.refresh(), rates.refresh(), lock.refresh(), orders.refresh()]) }
    finally { setRefreshing(false); setCheckedAt(Date.now()) }
  }
  async function nextAddress() {
    if (busy || receiveBlocked) return
    setBusy(true)
    setError('')
    try {
      setFreshAddress(await newWalletAddress())
      await wallet.refresh()
    } catch (e) { setError(e instanceof Error ? e.message : t('nodePayments.newAddressFailed')) }
    finally { setBusy(false) }
  }
  async function enterPairingCode() {
    setError('')
    try { await pairShop(); await refresh() }
    catch (e) {
      if (!(e instanceof Error && shopPairingMessage(e.message)))
        setError(e instanceof Error ? e.message : t('nodePayments.pairFailed'))
    }
  }
  async function lockNow() {
    if (locking) return
    setLocking(true)
    setError('')
    try { lock.update(await lockWallet()) }
    catch (e) { setError(e instanceof Error ? e.message : t('walletLock.lockError')) }
    finally { setLocking(false) }
  }
  const stale = !!wallet.error || !!current?.syncError || mismatch || !current?.lastSync
  return (
    <section className='ob-wallet-page ob-wallet-overview'>
      {!embedded && <PageHeading title={t('wallet.title')} description={t('nodePayments.description')} action={
        <button type='button' className='ob-secondary' aria-label={t('wallet.settings')} onClick={() => setSettings(true)}>{t('nav.settings')}</button>
      } />}
      {pairing ? <div className='ob-wallet-alert' role='status'><p>{pairingPrompt.text}</p><button className='ob-secondary' onClick={() => void enterPairingCode()}>{pairingPrompt.action}</button></div>
        : (error || wallet.error || network.error || lock.error) && <p className='ob-form-error' role='alert'>{error || wallet.error || network.error || lock.error}{current && wallet.error ? t('wallet.showingLastBalance') : ''}</p>}
      {mismatch && <p className='ob-form-error' role='alert'>{t('nodePayments.networkMismatch')}</p>}
      <section className='ob-wallet-summary' aria-label={t('nodePayments.walletBalance')}>
        <div className='ob-wallet-toolbar'>
          <span className='ob-wallet-account'><RailMark rail='bitcoin' /> {t('nodePayments.bitcoinNetwork', { network: current?.network === 'testnet4' ? t('nodePayments.testnet4') : current?.network === 'mainnet' ? t('nodePayments.mainnet') : t('nodePayments.nodeWallet') })}</span>
          <div className='ob-wallet-security'>
            <span>{!status ? (lock.error ? t('nodePayments.lockUnavailable') : t('nodePayments.checkingLock')) : status.state === 'unlocked' ? t('walletLock.unlockedViewing') : status.state === 'locked' ? t('nodePayments.lockedReceiving') : t('nodePayments.walletSetupRequired')}</span>
            {status?.state === 'unlocked' ? <button type='button' className='ob-text-link' disabled={locking} onClick={() => void lockNow()}>{locking ? t('nodePayments.locking') : t('walletLock.lockNow')}</button>
              : status && <button type='button' className='ob-text-link' onClick={() => setSettings(true)}>{status.state === 'locked' ? t('walletLock.unlockWallet') : t('nodePayments.setUpWallet')}</button>}
          </div>
        </div>
        <div className='ob-wallet-balance-grid'>
          <article className='ob-wallet-spendable'>
            <h2>{stale && current ? t('wallet.lastKnownSpendable') : t('nodePayments.spendableBalance')}</h2>
            {current ? <WalletAmount sats={current.balance.spendableSats} currency={currency} testCoins={testCoins} />
              : <p className='ob-wallet-loading' role='status'>{wallet.loading ? t('wallet.loadingBalance') : t('wallet.balanceUnavailable')}</p>}
            {!!current?.balance.heldBackSats && <p>{t('nodePayments.heldBack', { sats: current.balance.heldBackSats.toLocaleString('en-US') })}</p>}
          </article>
          <article className='ob-wallet-pending'>
            <h2>{t('wallet.pendingConfirmation')}</h2>
            {current ? <WalletAmount sats={current.balance.pendingSats} currency={currency} testCoins={testCoins} /> : <span>—</span>}
            <p>{t('nodePayments.availableAfterConfirm')}</p>
          </article>
        </div>
        <div className='ob-wallet-summary-footer'>
          <div className='ob-wallet-actions'>
            <button type='button' className='ob-primary' disabled={receiveBlocked} onClick={() => setReceive(true)}>{t('nodePayments.receiveBitcoin')}</button>
            {!pairing && <BitcoinSendButton />}
            {onOrders && <button type='button' className='ob-secondary' onClick={onOrders}>{t('orders.title')}{dueOrders.length ? ` · ${t('nodePayments.unpaid', { count: dueOrders.length })}` : ''}</button>}
          </div>
          <div className='ob-wallet-sync'>
            <span className={`ob-status-dot ${stale ? 'is-loading' : ''}`} aria-hidden='true' />
            <span>{current?.lastSync ? t('nodePayments.lastSyncedWithUpdates', { when: new Date(current.lastSync * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) }) : t('wallet.notSyncedYet')}</span>
            <button type='button' className='ob-text-link' disabled={refreshing || wallet.loading} onClick={() => void refresh()}>{refreshing ? t('nodePayments.refreshing') : t('nodePayments.refreshWallet')}</button>
          </div>
        </div>
        {current?.syncError && <p className='ob-wallet-sync-error' role='alert'>{t('nodePayments.balanceStale', { error: current.syncError, checked: checkedAt ? t('nodePayments.checkedAgain', { time: new Date(checkedAt).toLocaleTimeString(undefined, { timeStyle: 'short' }) }) : '' })} <button type='button' className='ob-text-link' disabled={refreshing || wallet.loading} onClick={() => void refresh()}>{t('nodePayments.tryAgain')}</button></p>}
      </section>
      {status && (status.state === 'setup' || !status.backupConfirmed) && <div className='ob-wallet-alert' role='status'>
        <p>{status.state === 'setup' ? t('nodePayments.protectBeforePaying') : t('nodePayments.backupNotConfirmed')}</p>
        <button type='button' className='ob-secondary' onClick={() => setSettings(true)}>{status.state === 'setup' ? t('nodePayments.protectWallet') : t('nodePayments.backUpWallet')}</button>
      </div>}
      {dueOrders.length > 0 && onOrders && <div className='ob-wallet-attention'>
        <div><strong>{t('nodePayments.dueOrders', { count: dueOrders.length })}</strong><p>{t('nodePayments.dueOrdersNote')}</p></div>
        <button type='button' className='ob-text-link' onClick={onOrders}>{t('nodePayments.reviewOrders')}</button>
      </div>}
      <div className='ob-wallet-workspace'>
        <WalletActivityList activity={current?.activity ?? []} available={!!current} stale={!!wallet.error || !!current?.syncError} />
        <aside className='ob-wallet-receive-panel' aria-labelledby='ob-receive-title'>
          <h2 id='ob-receive-title'>{t('nodePayments.fundWallet')}</h2>
          <p>{current?.network === 'testnet4' ? t('nodePayments.receiveTestnet') : t('nodePayments.receiveMainnet')}</p>
          {address && !mismatch && !pairing ? <div className='ob-wallet-receive'>
            <CopyPaymentValue label={t('wallet.receiveAddress')} value={address} button />
            <div className='ob-wallet-receive-actions'>
              <button className='ob-secondary' type='button' disabled={receiveBlocked} onClick={() => setReceive(true)}>{t('wallet.showQr')}</button>
              <button className='ob-text-link' type='button' disabled={busy || receiveBlocked} onClick={() => void nextAddress()}>{busy ? t('wallet.creatingAddress') : t('nodePayments.newAddress')}</button>
            </div>
          </div> : <p className='ob-wallet-note'>{t('nodePayments.receiveUnavailable')}</p>}
          {current?.network === 'testnet4' && <p className='ob-wallet-faucet'>{t('nodePayments.needTestCoins')} <a className='ob-inline-link' href='https://mempool.space/testnet4/faucet' target='_blank' rel='noreferrer'>{t('nodePayments.openFaucet')}</a><small>{t('nodePayments.externalSite')}</small></p>}
        </aside>
      </div>
      {network.data && <ConnectionCard info={network.data} />}
      {settings && <Dialog label={t('wallet.settings')} className='ob-wallet-dialog' onCancel={() => setSettings(false)}><h2>{t('wallet.settings')}</h2><WalletLockPanel lock={lock} /><div className='ob-form-actions'><button type='button' className='ob-secondary' onClick={() => setSettings(false)}>{t('common.done')}</button></div></Dialog>}
      {receive && !receiveBlocked && address && <Dialog label={t('nodePayments.receiveBitcoin')} className='ob-wallet-dialog' onCancel={() => setReceive(false)}>
        <div className='ob-wallet-receive-dialog'><h2>{t('nodePayments.receiveBitcoin')}</h2><p>{current?.network === 'testnet4' ? t('nodePayments.testnet4Only') : t('nodePayments.mainnetOnly')}</p><PaymentQr value={bitcoinUri(address)} paper /><CopyAddress value={address} label={t('nodePayments.copyReceiveAddress')}/><p>{t('nodePayments.scanCode')}</p></div>
        <div className='ob-form-actions'><button className='ob-secondary' type='button' onClick={() => setReceive(false)}>{t('common.done')}</button></div>
      </Dialog>}
    </section>
  )
}
function WalletActivityList({ activity, available, stale }: { activity: WalletActivity[]; available: boolean; stale: boolean }) {
  const [filter, setFilter] = useState('all')
  const visible = activity.filter(tx => filter === 'all' || tx.direction === filter)
  return <section className='ob-wallet-ledger' aria-labelledby='ob-wallet-activity'>
    <header><h2 id='ob-wallet-activity'>{t('nodePayments.activity')}</h2><label>{t('nodePayments.show')}<select aria-label={t('nodePayments.filterActivity')} value={filter} onChange={event => setFilter(event.target.value)}><option value='all'>{t('nodePayments.allActivity')}</option><option value='in'>{t('nodePayments.received')}</option><option value='out'>{t('nodePayments.sent')}</option></select></label></header>
    {!available ? <p className='ob-wallet-empty'>{t('nodePayments.activityUnavailable')}</p>
      : visible.length === 0 ? <p className='ob-wallet-empty'>{activity.length ? t('nodePayments.noMatchingActivity') : stale ? t('nodePayments.noActivityStale') : t('nodePayments.noTransactions')}</p>
      : <ul className='ob-wallet-activity'>{visible.map(tx => <li key={tx.txid}>
        <details><summary><span className={`ob-wallet-direction ${tx.direction === 'in' ? 'is-incoming' : ''}`} aria-hidden='true'>{tx.direction === 'in' ? '↙' : '↗'}</span><span className='ob-wallet-transaction'><strong>{tx.label}</strong><span className='ob-activity-meta'>{tx.confirmed ? t('wallet.confirmed') : t('nodePayments.pending')}{tx.time ? ` · ${new Date(tx.time * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}</span></span><span className='ob-activity-amount'>{tx.direction === 'in' ? '+' : '−'}{tx.sats.toLocaleString('en-US')} sats</span><span className='ob-wallet-expand' aria-hidden='true'>⌄</span></summary>
          <div className='ob-wallet-transaction-details'><CopyPaymentValue label={t('nodePayments.transactionId')} value={tx.txid} help={<>{tx.direction === 'out' && <p>{t('nodePayments.netMovement')}</p>}<p>{EXTERNAL_TX_NOTE}</p></>} /></div>
        </details>
      </li>)}</ul>}
  </section>
}
export function OrderPayment({
  id,
  initial,
  hideStatus = false
}: {
  id: string
  initial: BuyerOrder | SellerOrder
  hideStatus?: boolean
}) {
  const { network, wallet, lock, onWallet } = usePairedNode()
  const [error, setError] = useState(''),
    [sending, setSending] = useState(false),
    [step, setStep] = useState<
      { kind: 'unlock' } | { kind: 'confirm'; quote: Quote } | null
    >(null)
  const submitting = useRef(false)
  const resource = useNodeResource(
    () => fetchOrder(id),
    12000,
    true,
    orderPollingDone
  )
  const order = resource.data ?? initial
  // A Lightning order has no invoice until the seller's node answers.
  if (order.payment?.ln) return <LightningOrderPayment id={id} initial={order} invoice={order.payment.ln} hideStatus={hideStatus} />
  const fulfilled = order.status === 'Shipped' || order.status === ORDER_STATUS.completed
  const kind = payKind(order)
  const due =
    kind === 'escrow' && order.escrow?.fundingSats
      ? order.escrow.fundingSats
      : amountDue(order.totalSats, order.receivedSats)
  const monero = moneroDue(order.payment)
  const zcash = zcashDue(order.payment)
  const escrow = kind === 'escrow'
  const payAddress = escrow ? order.escrow?.address : order.payment?.address
  const offerBitcoinPay = canOfferBitcoinPay(order, kind, due)
  const directWarning = directPayWarning(order, kind)
  const net = network.data?.network
  const orderNetwork = order.network ?? order.payment?.network
  const mismatch =
    (kind === 'btc' || kind === 'escrow') &&
    !!net &&
    ((!!orderNetwork && orderNetwork !== net) ||
      (!!wallet.data && wallet.data.network !== net))
  const view = paymentStatusView({
    network: orderNetwork ?? net ?? 'testnet4',
    status: order.status,
    confirmations: order.confirmations,
    receivedSats: order.receivedSats,
    requiredConfirmations: confirmationTarget(
      kind,
      (monero ?? zcash)?.confirmationsNeeded,
      network.data?.confirmations
    ),
    dueSats: due,
    sending: order.paying || sending,
    payTxid: order.payTxid,
    wallet: kind === 'btc' || kind === 'escrow' ? wallet.data?.balance : null
  })
  const lowBalance = !!view.balance
  const blocked =
    !offerBitcoinPay ||
    !net ||
    !orderNetwork ||
    mismatch ||
    !!network.error ||
    !!wallet.error ||
    !wallet.data ||
    wallet.loading ||
    !!resource.error ||
    resource.loading ||
    !!wallet.data.syncError ||
    lowBalance ||
    sending ||
    order.paying
  // Unlock if needed, then ask the node for the exact terms and step up.
  async function start(status = lock.data) {
    if (submitting.current || blocked || !net) return
    setError('')
    if (status?.state !== 'unlocked') {
      setStep({ kind: 'unlock' })
      return
    }
    submitting.current = true
    try {
      setStep({ kind: 'confirm', quote: await quotePayment(id) })
    } catch (e) {
      if (isLocked(e)) {
        await lock.refresh()
        setStep({ kind: 'unlock' })
      } else
        setError(e instanceof Error ? e.message : t('nodePayments.quoteFailed'))
    } finally {
      submitting.current = false
    }
  }
  function unlocked(status: LockStatus) {
    lock.update(status)
    setStep(null)
    if (status.state === 'unlocked') void start(status)
  }
  async function send(ticket: Ticket) {
    setStep(null)
    if (submitting.current || blocked || !net) return
    submitting.current = true
    setSending(true)
    setError('')
    try {
      resource.update(await payOrder(id, net, ticket.ticket))
    } catch (e) {
      if (isLocked(e)) void lock.refresh()
      setError(e instanceof Error ? e.message : t('nodePayments.startFailed'))
    } finally {
      await resource.refresh()
      await wallet.refresh()
      submitting.current = false
      setSending(false)
    }
  }
  const txids = [
    ...new Set([...order.txids, ...(order.payTxid ? [order.payTxid] : [])])
  ]
  return (
    <section
      className='ob-order-payment'
      aria-label={t('nodePayments.paymentFor', { seller: order.seller })}
    >
      <div className='ob-payment-progress' aria-live='polite'>
        {(!hideStatus || order.status !== initial.status) && <strong>{orderStatusText(order.status)}</strong>}
        {monero ? (
          <span>
            {t('nodePayments.receivedXmr', { received: monero.receivedXmr, total: monero.amountXmr })}
          </span>
        ) : zcash ? (
          <span>
            {t('nodePayments.receivedZec', { received: zcash.receivedZec, total: zcash.amountZec })}
          </span>
        ) : !fulfilled || order.receivedSats > 0 ? (
          <span>
            {t('nodePayments.receivedSats', { received: order.receivedSats.toLocaleString(), total: order.totalSats.toLocaleString() })}
          </span>
        ) : null}
        {(kind === 'btc' || kind === 'escrow') && (order.status === ORDER_STATUS.awaitingPayment || order.status === ORDER_STATUS.paymentSeen || order.status === ORDER_STATUS.awaitingFunding) && (
          <span>
            {t('nodePayments.stillOwed', { sats: due.toLocaleString(), btc: bitcoinAmount(due) })}
          </span>
        )}
        <span>{view.confirmations}</span>
      </div>
      {order.status === ORDER_STATUS.declined && (
        <p role='alert' className='ob-form-error'>
          {('remote' in order && order.remote?.reason) || t('nodePayments.declined')} {t('nodePayments.nothingPaid')}
        </p>
      )}
      {txids.map(txid => (
        <CopyPaymentValue
          key={txid}
          label={order.payTxid === txid ? t('nodePayments.sentTransaction') : t('nodePayments.transaction')}
          value={txid}
          help={EXTERNAL_TX_NOTE}
        />
      ))}
      {(error || order.payError || resource.error) && (
        <p role='alert' className='ob-form-error'>
          {error || order.payError || resource.error}
        </p>
      )}
      {directWarning && (
        <p role='note' className='ob-form-error ob-direct-pay-warning'>
          {directWarning}
        </p>
      )}
      {escrow ? (
        <>
          {order.escrow?.moderator ? (
            <p className='ob-page-intro'>
              {t('nodePayments.moderatorPrefix')}{order.escrow.moderator.name || t('nodePayments.unnamedModerator')}{order.escrow.moderator.builtIn ? t('nodePayments.builtInModerator') : ''}{t('nodePayments.moderatorKey')}<code title={order.escrow.moderator.id}>{order.escrow.moderator.id.slice(0, 8)}…{order.escrow.moderator.id.slice(-6)}</code>{t('nodePayments.moderatorDisputeNote')}
            </p>
          ) : null}
          {order.escrow?.moderatorFeeSats && order.escrow.feeKind !== 'filing' ? (
            <p className='ob-page-intro'>
              {t('nodePayments.moderatorFee', { sats: order.escrow.moderatorFeeSats.toLocaleString() })}
            </p>
          ) : null}
          {order.escrow && 'checkoutId' in order ? (
            <DisputePanel id={id} status={order.status} escrow={order.escrow} onChange={() => void resource.refresh()} />
          ) : null}
          {order.status === ORDER_STATUS.awaitingTerms && (
            <p className='ob-page-intro'>
              {t('nodePayments.awaitingTerms')}
            </p>
          )}
        </>
      ) : null}
      {escrow && order.status === ORDER_STATUS.awaitingTerms ? null : kind === 'xmr' ? (
        <>
          {view.progress && <p role='status'>{view.progress}</p>}
          {monero && monero.awaiting && order.status === ORDER_STATUS.awaitingPayment && !order.payTxid ? (
            <div className='ob-payment-options'>
              <PaymentQr value={monero.uri} label={t('nodePayments.moneroQr')} />
              <CopyPaymentValue label={t('nodePayments.moneroSubaddress')} value={monero.subaddress} />
              <CopyPaymentValue label={t('nodePayments.amountXmr')} value={monero.remainingXmr} />
              <p className='ob-page-intro'>
                {t('nodePayments.sendOnlyMonero', { network: monero.network })}
              </p>
              <ShieldedPay id={id} seller={order.seller} rail='xmr' paying={order.paying} disabled={!!order.payTxid} onDone={() => void resource.refresh()} />
            </div>
          ) : monero ? null : (
            <p className='ob-page-intro'>{t('nodePayments.moneroUnreadable')}</p>
          )}
        </>
      ) : kind === 'zec' ? (
        <>
          {view.progress && <p role='status'>{view.progress}</p>}
          {zcash?.expired ? (
            <p className='ob-form-error' role='alert'>
              {t('nodePayments.zcashExpired')}
              {zcash.receivedZec !== '0' ? t('nodePayments.zcashArrived', { amount: zcash.receivedZec }) : ''}
            </p>
          ) : zcash && zcash.awaiting && order.status === ORDER_STATUS.awaitingPayment ? (
            <div className='ob-payment-options'>
              <PaymentQr value={zcash.uri} label={t('nodePayments.zcashQr')} />
              <CopyPaymentValue label={t('nodePayments.zcashAddress')} value={zcash.address} />
              <CopyPaymentValue label={t('nodePayments.amountZec')} value={zcash.remainingZec} />
              <p className='ob-page-intro'>
                {t('nodePayments.sendOnlyZcash', { network: zcash.network })}
                {zcash.expiresAt != null ? t('nodePayments.quoteExpires', { time: new Date(zcash.expiresAt * 1000).toLocaleTimeString(undefined, { timeStyle: 'short' }) }) : ''}
              </p>
              {sellerZcashNote(order) && <p className='ob-page-intro'>{sellerZcashNote(order)}</p>}
              <ShieldedPay id={id} seller={order.seller} rail='zec' paying={order.paying} disabled={!!order.payTxid || zcash.expired} onDone={() => void resource.refresh()} />
            </div>
          ) : zcash ? (
            zcash.overpaidZec && <p className='ob-page-intro'>{t('nodePayments.zcashOverpaid', { amount: zcash.overpaidZec })}</p>
          ) : (
            <p className='ob-page-intro'>{t('nodePayments.zcashUnreadable')}</p>
          )}
        </>
      ) : (
        <>
          {mismatch && (
            <p className='ob-form-error' role='alert'>
              {t('nodePayments.networksMustMatch')}
            </p>
          )}
          {(network.error || wallet.error) && (
            <p className='ob-form-error' role='alert'>
              {network.error || wallet.error}
            </p>
          )}
          {view.progress && <p role='status'>{view.progress}</p>}
          {offerBitcoinPay && (
            <div className='ob-payment-options'>
              <div className='ob-pay-wallet'>
                <p className='ob-rail'><RailMark rail='bitcoin' /> {t('nodePayments.bitcoinOnchain')}</p>
                <button
                  className='ob-primary'
                  disabled={blocked}
                  onClick={() => void start()}
                >
                  {t('nodePayments.payFromNode')}
                </button>
                {view.balance && (
                  <p className='ob-pay-note is-blocking'>
                    {view.balance.message}{' '}
                    <button className='ob-text-link' onClick={onWallet}>
                      {view.balance.kind === 'pending'
                        ? t('nodePayments.openWallet')
                        : t('nodePayments.fundNodeWallet')}
                    </button>
                  </p>
                )}
                {wallet.data?.syncError && (
                  <p className='ob-pay-note is-blocking'>
                    {t('nodePayments.walletSyncFailed')}{' '}
                    <button className='ob-text-link' onClick={onWallet}>
                      {t('nodePayments.openWallet')}
                    </button>
                  </p>
                )}
                <p className='ob-pay-note'>
                  {t('nodePayments.paysOnly', { seller: order.seller })}
                </p>
              </div>
              <details className='ob-external-payment'>
                <summary>{t('nodePayments.payFromOther')}</summary>
                {payAddress &&
                  !mismatch &&
                  orderNetwork &&
                  net &&
                  !network.error && (
                    <>
                      <PaymentQr
                        value={bitcoinUri(payAddress, due)}
                      />
                      <CopyPaymentValue
                        label={t('sales.paymentAddress')}
                        value={payAddress}
                      />
                      <CopyPaymentValue
                        label={t('nodePayments.amountBtc')}
                        value={bitcoinAmount(due)}
                      />
                      <p className='ob-page-intro'>
                        {t('nodePayments.sendOnlyBitcoin', { network: orderNetwork === 'testnet4' ? t('nodePayments.testnetCoins') : t('nodePayments.mainnetBitcoin') })}
                      </p>
                    </>
                  )}
              </details>
            </div>
          )}
        </>
      )}
      {kind === 'btc' &&
        orderNetwork &&
        order.payTxid &&
        order.confirmations === 0 &&
        (order.status === ORDER_STATUS.awaitingPayment ||
          order.status === ORDER_STATUS.paymentSeen) && (
          <SpeedUpPayment
            orderId={id}
            network={orderNetwork}
            lock={lock.data ?? null}
            onLock={status => lock.update(status)}
            onDone={() => void resource.refresh()}
          />
        )}
      {step?.kind === 'unlock' && lock.data && (
        <UnlockDialog
          status={lock.data}
          onCancel={() => setStep(null)}
          onUnlocked={unlocked}
        />
      )}
      {step?.kind === 'confirm' && (
        <SpendConfirmDialog
          quote={step.quote}
          seller={order.seller}
          onCancel={() => setStep(null)}
          onTicket={ticket => void send(ticket)}
        />
      )}
    </section>
  )
}

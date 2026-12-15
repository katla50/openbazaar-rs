import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from './i18n'
import { formatCurrency, formatNumber } from './format'
import { orderStatusText } from './orderStatus'
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import QRCode from 'qrcode'
import {
  fetchOrder,
  type BuyerOrder,
  type CurrencyCode,
  type RateTable,
  type SellerOrder
} from './catalog'
import {
  amountDue,
  bitcoinAmount,
  bitcoinUri,
  EXTERNAL_TX_NOTE,
  newWalletAddress,
  payOrder,
  privacyStatus,
  type NetworkInfo
} from './nodeWallet'
import { paymentStatusView } from './paymentStatus'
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
} from './orderState'
import { useNodeResource } from './useNodeResource'
import {
  isLocked,
  issueTicket,
  passphraseError,
  quotePayment,
  unlockWallet,
  type Quote
} from './walletLock'
import { usePairedNode } from './marketplace/NodePayments'
import {
  fetchXmrWallet,
  formatXmr,
  issueXmrTicket,
  payXmrOrder,
  quoteXmrPayment,
  type XmrQuote,
  type XmrWallet
} from './xmr'
import {
  fetchZecWallet,
  formatZec,
  issueZecTicket,
  payZecOrder,
  quoteZecPayment,
  type ZecQuote,
  type ZecWallet
} from './zec'

function Action({
  label,
  onPress,
  disabled = false
}: {
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[s.button, disabled && { opacity: 0.45 }]}
    >
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>
  )
}
function Copy({ label, value, help }: { label: string; value: string; help?: string }) {
  const [message, setMessage] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    setMessage('')
    return () => clearTimeout(timer.current)
  }, [value])
  return (
    <View style={s.copy}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={s.label}>{label}</Text>{help && <Pressable accessibilityRole='button' accessibilityLabel={t('nodePayments.transactionPrivacy')} onPress={() => Alert.alert(t('nodePayments.transactionPrivacy'), help)} style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#1062a9', fontSize: 18 }}>ⓘ</Text></Pressable>}</View>
      <Text selectable style={s.code}>
        {value}
      </Text>
      <Action
        label={message || t('nativePayments.copyLabel', { label: label.toLowerCase() })}
        onPress={() => {
          void Clipboard.setStringAsync(value).then(
            () => { setMessage(t('copyAddress.copied')); clearTimeout(timer.current); timer.current = setTimeout(() => setMessage(''), 2000) },
            () => setMessage(t('nativePayments.copyFailed'))
          )
        }}
      />
    </View>
  )
}
export function Qr({ value }: { value: string }) {
  const matrix = useMemo(() => {
    try {
      return QRCode.create(value, { errorCorrectionLevel: 'M' }).modules
    } catch {
      return null
    }
  }, [value])
  if (!matrix)
    return <Text style={s.body}>{t('nodePayments.qrUnavailable')}</Text>
  const unit = 224 / (matrix.size + 8),
    runs = []
  for (let row = 0; row < matrix.size; row++)
    for (let col = 0; col < matrix.size; col++) {
      if (!matrix.data[row * matrix.size + col]) continue
      const start = col
      while (col + 1 < matrix.size && matrix.data[row * matrix.size + col + 1])
        col++
      runs.push(
        <View
          key={`${row}-${start}`}
          style={{
            position: 'absolute',
            left: (start + 4) * unit,
            top: (row + 4) * unit,
            width: (col - start + 1) * unit + 0.1,
            height: unit + 0.1,
            backgroundColor: '#071824'
          }}
        />
      )
    }
  return (
    <View
      accessibilityLabel={t('nodePayments.bitcoinQr')}
      accessibilityRole='image'
      style={{
        width: 224,
        height: 224,
        backgroundColor: 'white',
        marginVertical: 16
      }}
    >
      {runs}
    </View>
  )
}
function Amount({
  sats,
  rates,
  currency
}: {
  sats: number
  rates: RateTable
  currency: CurrencyCode
}) {
  const rate = rates[currency]
  return (
    <View>
      <Text style={s.balance}>{formatNumber(sats)} sats</Text>
      <Text style={s.body}>
        {bitcoinAmount(sats)} BTC
        {rate
          ? ` ${t('money.approx')} ${formatCurrency((sats / 1e8) * rate, currency)}`
          : ` · ${t('nativePayments.fiatUnavailable')}`}
      </Text>
    </View>
  )
}
export function NativeNetworkBadge() {
  const { network } = usePairedNode()
  return (
    <Text
      accessibilityLiveRegion='polite'
      style={[s.badge, network.data?.network === 'testnet4' && s.testnet]}
    >
      {network.error
        ? t('nodePayments.networkUnavailable')
        : !network.data
          ? t('nodePayments.checkingNetwork')
          : network.data.network === 'testnet4'
            ? t('nodePayments.testnet4NoValue')
            : t('nodePayments.mainnet')}
      {network.data && privacyStatus(network.data)
        ? ` · ${privacyStatus(network.data)}`
        : ''}
    </Text>
  )
}
function PrivacyLines({ info }: { info: NetworkInfo }) {
  const status = privacyStatus(info)
  const backend = info.chainBackend
  if (!status && !info.privacyWarning && !backend?.reveals && !backend?.error)
    return null
  return (
    <Text accessibilityRole='text' style={s.body}>
      {status ? `${status}. ` : ''}
      {info.privacyWarning ?? ''}
      {backend?.reveals ? ` ${backend.reveals}` : ''}
      {backend?.error ? ` ${backend.error}` : ''}
      {backend?.fallbackActive ? ` ${t('nativePayments.publicFallbackActive')}` : ''}
    </Text>
  )
}
export function NativeWallet({
  rates,
  currency
}: {
  rates: RateTable
  currency: CurrencyCode
}) {
  const { wallet, network, lock } = usePairedNode()
  const moneroEnabled =
    !!network.data?.xmrBackend && network.data.xmrBackend.backend !== 'none'
  const zcashEnabled = !!network.data?.zecBackend?.enabled
  const monero = useNodeResource<XmrWallet>(
    fetchXmrWallet,
    20000,
    moneroEnabled
  )
  const zcash = useNodeResource<ZecWallet>(fetchZecWallet, 20000, zcashEnabled)
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [fresh, setFresh] = useState<{ network: string; address: string } | null>(
      null
    )
  async function next() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      setFresh(await newWalletAddress())
      await wallet.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('nativePayments.addressUnavailable'))
    } finally {
      setBusy(false)
    }
  }
  const current = wallet.data,
    mismatch =
      current && network.data && current.network !== network.data.network
  const address =
    fresh?.network === current?.network
      ? fresh?.address
      : current?.receiveAddress
  return (
    <ScrollView contentContainerStyle={s.page}>
      <Text style={s.heading}>{t('nodePayments.nodeWallet')}</Text>
      <Action
        label={t('nodePayments.refreshWallet')}
        onPress={() =>
          void Promise.all([
            wallet.refresh(),
            monero.refresh(),
            zcash.refresh()
          ])
        }
      />
      {lock.data?.state === 'setup' && (
        <Text style={s.error}>
          {t('nativePayments.passphraseBeforeSpend')}
        </Text>
      )}
      {error || wallet.error || network.error ? (
        <Text accessibilityRole='alert' style={s.error}>
          {error || wallet.error || network.error}
        </Text>
      ) : null}
      {network.data ? <PrivacyLines info={network.data} /> : null}
      {current ? (
        <>
          <Text style={s.section}>{t('nativePayments.spendable')}</Text>
          <Amount
            sats={current.balance.spendableSats}
            rates={rates}
            currency={currency}
          />
          <Text style={s.section}>{t('nodePayments.pending')}</Text>
          <Amount
            sats={current.balance.pendingSats}
            rates={rates}
            currency={currency}
          />
          <Text style={s.section}>{t('nodePayments.receiveBitcoin')}</Text>
          <Text style={s.body}>
            {current.network === 'testnet4'
              ? t('nativePayments.fundTestnet')
              : t('nativePayments.fundMainnet')}
          </Text>
          {mismatch ? (
            <Text style={s.error}>{t('nativePayments.networkMismatch')}</Text>
          ) : address ? (
            <>
              <Qr value={bitcoinUri(address)} />
              <Copy label={t('wallet.receiveAddress')} value={address} />
              <Action
                label={busy ? t('wallet.creatingAddress') : t('nodePayments.newAddress')}
                disabled={busy || !!wallet.error || !!network.error}
                onPress={() => void next()}
              />
            </>
          ) : null}
          <Text style={s.body}>
            {t('nativePayments.lastSync', {
              when: current.lastSync
                ? new Date(current.lastSync * 1000).toLocaleString()
                : t('wallet.notSyncedYet')
            })}
          </Text>
          {current.syncError && (
            <Text style={s.error}>{t('nativePayments.walletSyncError', { error: current.syncError })}</Text>
          )}
          {moneroEnabled && (
            <CoinBalance
              name='Monero'
              unit='XMR'
              network={
                network.data?.xmrBackend?.network === 'stagenet'
                  ? t('nativePayments.stagenet')
                  : t('nodePayments.mainnet')
              }
              keys={monero.data?.keys}
              loading={monero.loading}
              error={monero.error}
              confirmed={
                monero.data?.balance
                  ? formatXmr(monero.data.balance.unlocked)
                  : null
              }
              pending={
                monero.data?.balance
                  ? formatXmr(monero.data.balance.pending)
                  : null
              }
              address={monero.data?.primaryAddress ?? null}
              uriPrefix='monero:'
            />
          )}
          {zcashEnabled && (
            <CoinBalance
              name='Zcash'
              unit='ZEC'
              network={
                network.data?.zecBackend?.network === 'testnet'
                  ? t('nativePayments.testnet')
                  : t('nodePayments.mainnet')
              }
              keys={zcash.data?.keys}
              loading={zcash.loading}
              error={zcash.error}
              confirmed={
                zcash.data?.balance
                  ? formatZec(zcash.data.balance.confirmed)
                  : null
              }
              pending={
                zcash.data?.balance
                  ? formatZec(zcash.data.balance.pending)
                  : null
              }
              extra={
                zcash.data?.balance && zcash.data.balance.orchard > 0n
                  ? t('wallet.orchardNote', { amount: formatZec(zcash.data.balance.orchard) })
                  : null
              }
              address={zcash.data?.receiveAddress ?? null}
              uriPrefix='zcash:'
            />
          )}
        </>
      ) : (
        <Text style={s.body}>{t('nativePayments.loadingWallet')}</Text>
      )}
    </ScrollView>
  )
}

function CoinBalance({
  name,
  unit,
  network,
  keys,
  loading,
  error,
  confirmed,
  pending,
  extra,
  address,
  uriPrefix
}: {
  name: string
  unit: string
  network: string
  keys?: string
  loading: boolean
  error?: string | null
  confirmed: string | null
  pending: string | null
  extra?: string | null
  address: string | null
  uriPrefix: string
}) {
  return (
    <View>
      <Text style={s.section}>{name}</Text>
      <Text style={s.body}>{network}</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Text style={s.balance}>
        {confirmed != null
          ? `${confirmed} ${unit}`
          : loading
            ? t('wallet.loadingBalance')
            : t('wallet.balanceUnavailable')}
      </Text>
      <Text style={s.body}>
        {pending != null ? t('nativePayments.pendingAmount', { amount: pending, unit }) : ''}
      </Text>
      {extra ? <Text style={s.body}>{extra}</Text> : null}
      {keys === 'unlock-to-create' ? (
        <Text style={s.body}>
          {t('nativePayments.unlockToCreate', { name })}
        </Text>
      ) : address ? (
        <>
          <Qr value={`${uriPrefix}${address}`} />
          <Copy label={t('nativePayments.receiveAddressName', { name })} value={address} />
        </>
      ) : (
        <Text style={s.body}>
          {t('wallet.addressWillAppear')}
        </Text>
      )}
    </View>
  )
}

function NativeShieldedPay({
  id,
  seller,
  rail,
  paying,
  disabled,
  onDone
}: {
  id: string
  seller: string
  rail: 'xmr' | 'zec'
  paying: boolean
  disabled: boolean
  onDone: () => void
}) {
  const { lock } = usePairedNode()
  const [step, setStep] = useState<'unlock' | XmrQuote | ZecQuote | null>(null)
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const held = useRef(false)
  const name = rail === 'xmr' ? 'Monero' : 'Zcash'
  async function run(task: () => Promise<void>, fallback: string) {
    if (held.current) return
    held.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      if (isLocked(e)) {
        void lock.refresh()
        setStep('unlock')
      }
      setError(passphraseError(e, fallback))
    } finally {
      held.current = false
      setBusy(false)
    }
  }
  function start(status = lock.data) {
    if (disabled || paying || busy) return
    if (status?.state !== 'unlocked') {
      setStep('unlock')
      return
    }
    void run(
      async () =>
        setStep(
          rail === 'xmr' ? await quoteXmrPayment(id) : await quoteZecPayment(id)
        ),
      t('shieldedPay.quoteFailed', { name })
    )
  }
  const quote = step && step !== 'unlock' ? step : null
  const amount = quote
    ? rail === 'xmr'
      ? `${formatXmr((quote as XmrQuote).amount)} XMR`
      : `${formatZec((quote as ZecQuote).amount)} ZEC`
    : ''
  const fee = quote
    ? rail === 'xmr'
      ? `${formatXmr((quote as XmrQuote).feeCap)} XMR`
      : `${formatZec((quote as ZecQuote).feeCap)} ZEC`
    : ''
  return (
    <View>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {step === 'unlock' ? (
        <View>
          <Text style={s.body}>
            {t('nativePayments.shieldedUnlock', { seller, name })}
          </Text>
          <TextInput
            accessibilityLabel={t('walletLock.passphraseLabel')}
            secureTextEntry
            autoFocus
            value={passphrase}
            onChangeText={setPassphrase}
            style={s.input}
          />
          <Action
            label={busy ? t('walletLock.unlocking') : t('walletLock.unlockWallet')}
            disabled={busy || !passphrase}
            onPress={() =>
              void run(async () => {
                const status = await unlockWallet(passphrase)
                lock.update(status)
                setPassphrase('')
                setStep(
                  rail === 'xmr'
                    ? await quoteXmrPayment(id)
                    : await quoteZecPayment(id)
                )
              }, t('walletLock.unlockFailed'))
            }
          />
          <Action label={t('common.cancel')} onPress={() => setStep(null)} />
        </View>
      ) : quote ? (
        <View>
          <Text style={s.section}>
            {quote.network === 'mainnet'
              ? t('nativePayments.shieldedConfirmTitleMainnet', { name })
              : t('shieldedPay.confirmTitle', { name })}
          </Text>
          <Text style={s.body}>
            {t('nativePayments.shieldedConfirmNote', { amount, seller, fee, seconds: quote.expiresInSecs })}
          </Text>
          <TextInput
            accessibilityLabel={t('walletLock.passphraseLabel')}
            secureTextEntry
            autoFocus
            value={passphrase}
            onChangeText={setPassphrase}
            style={s.input}
          />
          <Action
            label={busy ? t('walletLock.confirming') : t('walletLock.confirmPayment')}
            disabled={busy || !passphrase}
            onPress={() =>
              void run(async () => {
                const ticket =
                  rail === 'xmr'
                    ? await issueXmrTicket(quote.quote, passphrase)
                    : await issueZecTicket(quote.quote, passphrase)
                setPassphrase('')
                setStep(null)
                if (rail === 'xmr')
                  await payXmrOrder(
                    id,
                    ticket.ticket,
                    ticket.network === 'mainnet'
                  )
                else
                  await payZecOrder(
                    id,
                    ticket.ticket,
                    ticket.network === 'mainnet'
                  )
                onDone()
              }, t('shieldedPay.startFailed', { name }))
            }
          />
          <Action label={t('common.cancel')} onPress={() => setStep(null)} />
        </View>
      ) : (
        <Action
          label={paying ? t('nativePayments.payingName', { name }) : t('nodePayments.payFromNode')}
          disabled={disabled || paying || busy}
          onPress={() => start()}
        />
      )}
    </View>
  )
}
export function NativeOrderPayment({
  initial
}: {
  initial: BuyerOrder | SellerOrder
}) {
  const id = 'id' in initial ? initial.id : initial.orderId
  const { network, wallet, lock: walletLock, onWallet } = usePairedNode()
  const resource = useNodeResource(
    () => fetchOrder(id),
    12000,
    true,
    orderPollingDone
  )
  const order = resource.data ?? initial,
    net = network.data?.network,
    orderNet = order.network ?? order.payment?.network
  const kind = payKind(order),
    due =
      kind === 'escrow' && order.escrow?.fundingSats
        ? order.escrow.fundingSats
        : amountDue(order.totalSats, order.receivedSats),
    monero = moneroDue(order.payment),
    zcash = zcashDue(order.payment),
    escrow = kind === 'escrow',
    payAddress = escrow ? order.escrow?.address : order.payment?.address,
    offerBitcoinPay = canOfferBitcoinPay(order, kind, due),
    directWarning = directPayWarning(order, kind)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [step, setStep] = useState<'unlock' | Quote | null>(null),
    [passphrase, setPassphrase] = useState('')
  const lock = useRef(false)
  const view = paymentStatusView({
    network: orderNet ?? net ?? 'testnet4',
    status: order.status,
    confirmations: order.confirmations,
    receivedSats: order.receivedSats,
    requiredConfirmations: confirmationTarget(
      kind,
      (monero ?? zcash)?.confirmationsNeeded,
      network.data?.confirmations
    ),
    dueSats: due,
    sending: order.paying || busy,
    payTxid: order.payTxid,
    wallet: kind === 'btc' || kind === 'escrow' ? wallet.data?.balance : null
  })
  const insufficient = !!view.balance
  const mismatch = (kind === 'btc' || kind === 'escrow') && !!net && (orderNet !== net || wallet.data?.network !== net)
  const disabled =
    !offerBitcoinPay ||
    busy ||
    resource.loading ||
    !!resource.error ||
    !!network.error ||
    !!wallet.error ||
    !net ||
    !orderNet ||
    !wallet.data ||
    wallet.loading ||
    !!wallet.data.syncError ||
    mismatch ||
    insufficient ||
    order.paying
  const current = useRef({ disabled, net })
  current.current = { disabled, net }
  async function run(task: () => Promise<void>, fallback: string) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      if (isLocked(e)) {
        void walletLock.refresh()
        setStep('unlock')
      }
      setError(passphraseError(e, fallback))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  // Unlock if needed, then show the node's exact terms and ask again.
  function start() {
    if (current.current.disabled || !current.current.net) return
    if (walletLock.data?.state !== 'unlocked') {
      setStep('unlock')
      return
    }
    void run(async () => setStep(await quotePayment(id)), t('nodePayments.quoteFailed'))
  }
  function unlock() {
    void run(async () => {
      walletLock.update(await unlockWallet(passphrase))
      setPassphrase('')
      setStep(await quotePayment(id))
    }, t('walletLock.unlockFailed'))
  }
  function confirm(quote: Quote) {
    const active = current.current.net
    if (!active) return
    void run(async () => {
      const ticket = await issueTicket(quote.quote, passphrase)
      setPassphrase('')
      setStep(null)
      try {
        resource.update(await payOrder(id, active, ticket.ticket))
      } finally {
        await resource.refresh()
        await wallet.refresh()
      }
    }, t('nativePayments.paymentFailed'))
  }
  const txids = [
    ...new Set([...order.txids, ...(order.payTxid ? [order.payTxid] : [])])
  ]
  return (
    <View style={s.payment}>
      <Text style={s.section}>{orderStatusText(order.status)}</Text>
      {monero ? (
        <Text style={s.body}>
          {t('nodePayments.receivedXmr', { received: monero.receivedXmr, total: monero.amountXmr })}
        </Text>
      ) : zcash ? (
        <Text style={s.body}>
          {t('nodePayments.receivedZec', { received: zcash.receivedZec, total: zcash.amountZec })}
        </Text>
      ) : !['Shipped', ORDER_STATUS.completed].includes(order.status) || order.receivedSats > 0 ? (
        <Text style={s.body}>
          {t('nodePayments.receivedSats', { received: formatNumber(order.receivedSats), total: formatNumber(order.totalSats) })}
        </Text>
      ) : null}
      <Text style={s.body}>{view.confirmations}</Text>
      {txids.map(txid => (
        <Copy
          key={txid}
          label={order.payTxid === txid ? t('nodePayments.sentTransaction') : t('nodePayments.transaction')}
          value={txid}
          help={EXTERNAL_TX_NOTE}
        />
      ))}
      {error ||
      order.payError ||
      resource.error ||
      wallet.error ||
      network.error ? (
        <Text style={s.error}>
          {error ||
            order.payError ||
            resource.error ||
            wallet.error ||
            network.error}
        </Text>
      ) : null}
      {directWarning ? <Text style={s.error}>{directWarning}</Text> : null}
      {escrow && !offerBitcoinPay ? (
        <Text style={s.body}>
          {order.status === ORDER_STATUS.awaitingTerms
            ? t('nodePayments.awaitingTerms')
            : t('nativePayments.trackEscrow')}
        </Text>
      ) : kind === 'xmr' ? (
        <>
          {view.progress ? <Text style={s.body}>{view.progress}</Text> : null}
          {monero && monero.awaiting && order.status === ORDER_STATUS.awaitingPayment && !order.payTxid ? (
            <>
              <Qr value={monero.uri} />
              <Copy label={t('nodePayments.moneroSubaddress')} value={monero.subaddress} />
              <Copy label={t('nodePayments.amountXmr')} value={monero.remainingXmr} />
              <Text style={s.body}>
                {t('nativePayments.sendOnlyMonero', { network: monero.network })}
              </Text>
              <NativeShieldedPay
                id={id}
                seller={order.seller}
                rail='xmr'
                paying={busy}
                disabled={!!network.error}
                onDone={() => void resource.refresh()}
              />
            </>
          ) : monero ? null : (
            <Text style={s.body}>{t('nodePayments.moneroUnreadable')}</Text>
          )}
        </>
      ) : kind === 'zec' ? (
        <>
          {view.progress ? <Text style={s.body}>{view.progress}</Text> : null}
          {zcash?.expired ? (
            <Text style={s.body}>
              {t('nodePayments.zcashExpired')}
              {zcash.receivedZec !== '0' ? t('nodePayments.zcashArrived', { amount: zcash.receivedZec }) : ''}
            </Text>
          ) : zcash && zcash.awaiting && order.status === ORDER_STATUS.awaitingPayment ? (
            <>
              <Qr value={zcash.uri} />
              <Copy label={t('nodePayments.zcashAddress')} value={zcash.address} />
              <Copy label={t('nodePayments.amountZec')} value={zcash.remainingZec} />
              <Text style={s.body}>
                {t('nativePayments.sendOnlyZcash', { network: zcash.network })}
                {zcash.expiresAt != null ? t('nodePayments.quoteExpires', { time: new Date(zcash.expiresAt * 1000).toLocaleTimeString(undefined, { timeStyle: 'short' }) }) : ''}
              </Text>
              {sellerZcashNote(order) ? <Text style={s.body}>{sellerZcashNote(order)}</Text> : null}
              <NativeShieldedPay
                id={id}
                seller={order.seller}
                rail='zec'
                paying={busy}
                disabled={!!network.error}
                onDone={() => void resource.refresh()}
              />
            </>
          ) : zcash ? null : (
            <Text style={s.body}>{t('nodePayments.zcashUnreadable')}</Text>
          )}
        </>
      ) : (
        <>
          {(order.status === ORDER_STATUS.awaitingPayment || order.status === ORDER_STATUS.paymentSeen) && <Text style={s.body}>
            {t('nodePayments.stillOwed', { sats: formatNumber(due), btc: bitcoinAmount(due) })}
          </Text>}
          {mismatch && (
            <Text style={s.error}>
              {t('nodePayments.networksMustMatch')}
            </Text>
          )}
          {view.progress && <Text style={s.body}>{view.progress}</Text>}
          {offerBitcoinPay && (
            <>
              {step === 'unlock' ? (
                <View style={s.copy}>
                  <Text style={s.section}>{t('walletLock.unlockWallet')}</Text>
                  {walletLock.data?.state === 'setup' ? (
                    <Text style={s.body}>
                      {t('nativePayments.setPassphraseFirst')}
                    </Text>
                  ) : (
                    <>
                      <TextInput
                        accessibilityLabel={t('walletLock.passphraseLabel')}
                        secureTextEntry
                        autoFocus
                        value={passphrase}
                        onChangeText={setPassphrase}
                        style={s.input}
                      />
                      <Action
                        label={busy ? t('walletLock.unlocking') : t('walletLock.unlockWallet')}
                        disabled={busy || !passphrase}
                        onPress={unlock}
                      />
                    </>
                  )}
                  <Action label={t('common.cancel')} onPress={() => setStep(null)} />
                </View>
              ) : step ? (
                <View style={s.copy}>
                  <Text style={s.section}>
                    {step.network === 'mainnet'
                      ? t('walletLock.sendRealBitcoin')
                      : t('walletLock.confirmPayment')}
                  </Text>
                  <Text style={s.body}>
                    {t('nativePayments.payQuote', { sats: formatNumber(step.amountSats), btc: bitcoinAmount(step.amountSats), seller: order.seller, fee: formatNumber(step.feeCapSats) })}
                  </Text>
                  <Copy label={t('sales.paymentAddress')} value={step.address} />
                  <Text style={s.body}>
                    {t('nativePayments.nodeRefuseQuote', { seconds: step.expiresInSecs })}
                  </Text>
                  <TextInput
                    accessibilityLabel={t('walletLock.passphraseLabel')}
                    secureTextEntry
                    autoFocus
                    value={passphrase}
                    onChangeText={setPassphrase}
                    style={s.input}
                  />
                  <Action
                    label={busy ? t('walletLock.confirming') : t('walletLock.confirmPayment')}
                    disabled={busy || !passphrase}
                    onPress={() => confirm(step)}
                  />
                  <Action label={t('common.cancel')} onPress={() => setStep(null)} />
                </View>
              ) : (
                <Action
                  label={t('nodePayments.payFromNode')}
                  disabled={disabled}
                  onPress={start}
                />
              )}
              {view.balance && (
                <Text style={s.body}>{view.balance.message}</Text>
              )}
              <Action label={t('nativePayments.openNodeWallet')} onPress={onWallet} />
              {payAddress && !mismatch && (
                <>
                  <Text style={s.section}>{t('nodePayments.payFromOther')}</Text>
                  <Qr value={bitcoinUri(payAddress, due)} />
                  <Copy label={t('sales.paymentAddress')} value={payAddress} />
                  <Copy label={t('nodePayments.amountBtc')} value={bitcoinAmount(due)} />
                </>
              )}
            </>
          )}
        </>
      )}
    </View>
  )
}
const s = StyleSheet.create({
  page: { padding: 24, gap: 12 },
  heading: { fontSize: 30, fontWeight: '500', color: '#173b58' },
  section: {
    fontSize: 19,
    fontWeight: '500',
    color: '#173b58',
    marginTop: 20,
    marginBottom: 8
  },
  body: { fontSize: 15, lineHeight: 23, color: '#536779', marginVertical: 6 },
  balance: { fontSize: 27, color: '#173b58', marginTop: 8 },
  button: {
    backgroundColor: '#1062a9',
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 17,
    paddingVertical: 11,
    borderRadius: 5,
    marginVertical: 8
  },
  buttonText: { color: 'white', fontSize: 14 },
  badge: {
    fontSize: 13,
    backgroundColor: '#edf3f9',
    color: '#536779',
    padding: 10
  },
  testnet: { color: '#714b0a', backgroundColor: '#fff0c9' },
  error: { color: '#9f2f2f', fontSize: 15, lineHeight: 23, marginVertical: 12 },
  copy: { gap: 8, marginVertical: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#dce4ed',
    borderRadius: 5,
    minHeight: 44,
    paddingHorizontal: 12,
    color: '#173b58'
  },
  label: { fontSize: 14, fontWeight: '500', color: '#173b58' },
  code: { fontSize: 13, lineHeight: 21, color: '#536779' },
  payment: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#dce4ed',
    paddingTop: 10
  },
  link: { color: '#1062a9', fontSize: 13, lineHeight: 21, marginTop: 12 }
})

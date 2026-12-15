import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { t } from '../i18n'
import type { CurrencyCode } from '../catalog'
import { fetchLnStatus, lnNetworkLabel, type LnStatus } from '../lightning'
import { fetchXmrWallet, formatXmr, newXmrSubaddress, type XmrSubaddress, type XmrBackend, type XmrWallet } from '../xmr'
import type { CoinRate } from '../walletFiat'
import { fetchZecWallet, formatZec, type ZecBackend, type ZecWallet } from '../zec'
import { useNodeResource } from '../useNodeResource'
import { torIndicator, waitingForTor } from '../torStatus'
import { CopyAddress, CopyButton } from './CopyAddress'
import { InfoTip } from './InfoTip'
import { CopyPaymentValue, PaymentQr, usePairedNode, WalletAmount, WalletPanel } from './NodePayments'
import { FiatEstimate } from './FiatEstimate'
import { LightningSendButtons } from './LightningSend'
import { MoneroSendButton } from './MoneroSend'
import { ZcashSendButton } from './ZcashSend'
import { PageHeading } from './PageHeading'
import { RailMark, type Rail } from './RailMark'
import { Dialog, WalletLockPanel } from './WalletLock'

type Props = {
  currency: CurrencyCode
  onOrders: () => void
  onSales?: () => void
  onManage: (rail: 'lightning' | 'monero' | 'zcash') => void
  onTor?: () => void
}
type WalletChoice = { rail: Rail; name: string; network: string; balance: string }

/** One workspace per enabled wallet. Balances on different networks are never added together. */
export function WalletPage({ currency, onOrders, onSales, onManage, onTor }: Props) {
  const { wallet, network, lock } = usePairedNode()
  const waiting = waitingForTor(network.data?.tor)
  const lightning = useNodeResource(fetchLnStatus, 20000)
  const moneroEnabled = !!network.data?.xmrBackend && network.data.xmrBackend.backend !== 'none'
  const monero = useNodeResource(fetchXmrWallet, 20000, moneroEnabled)
  const zcashEnabled = !!network.data?.zecBackend?.enabled
  const zcash = useNodeResource(fetchZecWallet, 20000, zcashEnabled)
  const { rates: fiatRates } = usePairedNode()
  const [selected, setSelected] = useState<Rail>('bitcoin')
  const [settings, setSettings] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const tabs = useRef<HTMLDivElement>(null)
  const choices: WalletChoice[] = [{ rail: 'bitcoin', name: 'Bitcoin', network: wallet.data?.network === 'testnet4' ? t('nodePayments.testnet4') : wallet.data?.network === 'mainnet' ? t('walletLock.mainnet') : t('wallet.onChain'), balance: wallet.data ? `${wallet.data.balance.spendableSats.toLocaleString('en-US')} sats` : t('wallet.balanceUnavailable') }]
  if (lightning.data?.enabled) choices.push({ rail: 'lightning', name: 'Lightning', network: lightning.data.network === 'signet' ? t('wallet.networkMutinynet') : lightning.data.network === 'bitcoin' ? t('walletLock.mainnet') : lightning.data.network ?? t('wallet.starting'), balance: lightning.data.balances ? `${lightning.data.balances.lightningSats.toLocaleString('en-US')} sats` : t('wallet.balanceUnavailable') })
  if (moneroEnabled) choices.push({ rail: 'monero', name: 'Monero', network: network.data!.xmrBackend!.network === 'stagenet' ? t('nativePayments.stagenet') : t('walletLock.mainnet'), balance: monero.data?.balance ? `${formatXmr(monero.data.balance.unlocked)} XMR` : monero.loading ? t('wallet.loadingBalance') : t('wallet.balanceUnavailable') })
  if (zcashEnabled) choices.push({ rail: 'zcash', name: 'Zcash', network: network.data!.zecBackend!.network === 'testnet' ? t('nativePayments.testnet') : t('walletLock.mainnet'), balance: zcash.data?.balance ? `${formatZec(zcash.data.balance.confirmed)} ZEC` : zcash.loading ? t('wallet.loadingBalance') : t('wallet.balanceUnavailable') })
  const availableToAdd: Array<{ rail: 'lightning' | 'monero' | 'zcash'; name: string; note: string }> = []
  if (!lightning.data?.enabled) availableToAdd.push({ rail: 'lightning', name: 'Lightning', note: t('wallet.addLightningNote') })
  if (!moneroEnabled) availableToAdd.push({ rail: 'monero', name: 'Monero', note: t('wallet.addMoneroNote') })
  if (!zcashEnabled) availableToAdd.push({ rail: 'zcash', name: 'Zcash', note: t('wallet.addZcashNote') })
  const active = choices.some(choice => choice.rail === selected) ? selected : 'bitcoin'
  function keyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % choices.length : event.key === 'ArrowLeft' ? (index + choices.length - 1) % choices.length : event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : null
    if (next == null) return
    event.preventDefault()
    setSelected(choices[next].rail)
    tabs.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }
  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try { await Promise.all([wallet.refresh(), network.refresh(), lightning.refresh(), monero.refresh(), zcash.refresh(), fiatRates.refresh()]) }
    finally { setRefreshing(false) }
  }
  return <section className='ob-wallet-page ob-wallet-overview ob-wallet-hub'>
    <PageHeading title={t('wallet.title')} description={t('wallet.description')} action={<div className='ob-wallet-heading-actions'>
      {choices.length > 1 && <button type='button' className='ob-wallet-refresh' aria-label={t('wallet.refreshWallets')} title={t('wallet.refreshWallets')} disabled={refreshing} onClick={() => void refresh()}><svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.6' aria-hidden='true'><path d='M20 7v5h-5M4 17v-5h5'/><path d='M6.1 7a7 7 0 0 1 11.7-1L20 9M4 15l2.2 3a7 7 0 0 0 11.7-1'/></svg><span className='ob-sr-only' role='status'>{refreshing ? t('wallet.refreshing') : ''}</span></button>}
      <button type='button' className='ob-secondary' aria-label={t('wallet.settings')} onClick={() => setSettings(true)}>{t('nav.settings')}</button>
    </div>}/>
    {choices.length > 1 && <div className='ob-wallet-selector' role='tablist' aria-label={t('wallet.wallets')} ref={tabs}>
      {choices.map((choice, index) => <button type='button' role='tab' id={`ob-wallet-tab-${choice.rail}`} aria-controls={`ob-wallet-panel-${choice.rail}`} aria-selected={active === choice.rail} tabIndex={active === choice.rail ? 0 : -1} key={choice.rail} onClick={() => setSelected(choice.rail)} onKeyDown={event => keyDown(event, index)}>
        <span className='ob-wallet-choice-name'><RailMark rail={choice.rail}/>{choice.name}<span className='ob-wallet-choice-check' aria-hidden='true'>✓</span></span>
        <strong title={choice.balance}>{choice.balance}</strong><span className='ob-wallet-choice-network'>{choice.network}</span>
      </button>)}
    </div>}
    {waiting && <p className='ob-wallet-discovery-error' role='status'>{t('wallet.waitingForTor', { label: torIndicator(network.data?.tor)?.label ?? '' })} {onTor && <button type='button' className='ob-text-link' onClick={onTor}>{t('wallet.torStatus')}</button>}</p>}
    {lightning.error && !lightning.data && <p className='ob-wallet-discovery-error' role='status'>{t('wallet.lnUnavailable')}</p>}
    <div id='ob-wallet-panel-bitcoin' className='ob-wallet-tabpanel' role={choices.length > 1 ? 'tabpanel' : undefined} aria-labelledby={choices.length > 1 ? 'ob-wallet-tab-bitcoin' : undefined} hidden={active !== 'bitcoin'}><WalletPanel currency={currency} onOrders={onOrders} embedded/></div>
    {lightning.data?.enabled && <div id='ob-wallet-panel-lightning' className='ob-wallet-tabpanel' role='tabpanel' aria-labelledby='ob-wallet-tab-lightning' hidden={active !== 'lightning'}>
      <LightningPanel ln={lightning.data} error={lightning.error} waiting={waiting} currency={currency} onManage={() => onManage('lightning')} onOrders={onOrders}/>
    </div>}
    {moneroEnabled && <div id='ob-wallet-panel-monero' className='ob-wallet-tabpanel' role='tabpanel' aria-labelledby='ob-wallet-tab-monero' hidden={active !== 'monero'}>
      <MoneroPanel resource={monero} waiting={waiting} backend={network.data!.xmrBackend!} fiatRate={fiatRates.data?.xmr} currency={currency} onManage={() => onManage('monero')} onOrders={onOrders}/>
    </div>}
    {zcashEnabled && <div id='ob-wallet-panel-zcash' className='ob-wallet-tabpanel' role='tabpanel' aria-labelledby='ob-wallet-tab-zcash' hidden={active !== 'zcash'}>
      <ZcashPanel resource={zcash} backend={network.data!.zecBackend!} waiting={waiting} onManage={() => onManage('zcash')} onSales={onSales}/>
    </div>}
    {availableToAdd.length > 0 && <section className='ob-wallet-add' aria-label={t('wallet.addWallet')}>
      <div className='ob-wallet-add-head'>
        <h2>{t('wallet.otherWallets')}</h2>
        <p>{t('wallet.otherWalletsNote')}</p>
      </div>
      <div className='ob-wallet-add-grid'>
        {availableToAdd.map(item => <div key={item.rail} className='ob-wallet-add-card'>
          <div className='ob-wallet-add-info'>
            <RailMark rail={item.rail}/>
            <div><strong>{item.name}</strong><span>{item.note}</span></div>
          </div>
          <button type='button' className='ob-secondary' onClick={() => onManage(item.rail)}>{t('wallet.setUp')}</button>
        </div>)}
      </div>
    </section>}
    {settings && <Dialog label={t('wallet.settings')} className='ob-wallet-dialog' onCancel={() => setSettings(false)}><h2>{t('wallet.settings')}</h2><WalletLockPanel lock={lock}/><div className='ob-form-actions'><button type='button' className='ob-secondary' onClick={() => setSettings(false)}>{t('common.done')}</button></div></Dialog>}
  </section>
}

function WalletHeader({ rail, title, network, status, attention, action }: { rail: Rail; title: string; network: string; status: string; attention?: boolean; action?: ReactNode }) {
  return <header className='ob-wallet-detail-heading'><div><h2><RailMark rail={rail}/>{title}</h2><p>{network}</p></div><div className='ob-wallet-detail-actions'><span className={`ob-wallet-state ${attention ? 'needs-attention' : ''}`}><span className='ob-status-dot' aria-hidden='true'/>{status}</span>{action}</div></header>
}
function Metric({ title, children, note, help }: { title: string; children: ReactNode; note?: ReactNode; help?: ReactNode }) {
  return <article className='ob-wallet-metric'><h3>{title}{help && <InfoTip label={t('wallet.about', { title: title.toLowerCase() })}>{help}</InfoTip>}</h3>{children}{note && <p>{note}</p>}</article>
}

function LightningPanel({ ln, error, waiting, currency, onManage, onOrders }: { ln: LnStatus; error: string; waiting: boolean; currency: CurrencyCode; onManage: () => void; onOrders: () => void }) {
  const usable = ln.channels.filter(channel => channel.usable).length
  return <div className='ob-wallet-detail'>
    <section className='ob-wallet-asset-summary' aria-label={t('wallet.lnBalances')}>
      <WalletHeader rail='lightning' title='Lightning' network={ln.network ? lnNetworkLabel(ln.network) : t('wallet.networkUnavailable')} status={waiting && !ln.running ? t('wallet.waitingForTorShort') : error ? t('wallet.lastKnownBalance') : ln.error ? t('wallet.needsAttention') : ln.running ? t('wallet.running') : ln.keys === 'unlock-to-create' ? t('wallet.setupRequired') : t('wallet.starting')} attention={!!error || !!ln.error || !ln.running}/>
      <div className='ob-wallet-metrics'>
        <Metric title={t('wallet.availableToSpend')} note={t('wallet.availableLightningNote')}>{ln.balances ? <WalletAmount sats={ln.balances.lightningSats} currency={currency} testCoins={ln.network !== 'bitcoin'}/> : <p className='ob-wallet-unavailable'>{t('wallet.balanceUnavailable')}</p>}</Metric>
        <Metric title={t('wallet.receivingCapacity')} note={t('wallet.receivingCapacityNote')} help={t('wallet.receivingCapacityHelp')}>{ln.balances ? <WalletAmount sats={ln.balances.inboundSats} currency={currency} testCoins={ln.network !== 'bitcoin'}/> : <p className='ob-wallet-unavailable'>{t('wallet.capacityUnavailable')}</p>}</Metric>
      </div>
      <div className='ob-wallet-asset-footer'><button type='button' className='ob-primary' onClick={onOrders}>{t('nav.yourOrders')}</button><button type='button' className='ob-secondary' onClick={onManage}>{t('wallet.manageChannels')}</button><LightningSendButtons ln={ln}/><span>{t('wallet.invoicesPerOrder')}</span></div>
      {!waiting && (error || ln.error) && <p className='ob-wallet-sync-error' role='alert'>{error || ln.error}{ln.balances ? t('wallet.showingLastBalances') : ''}</p>}
    </section>
    <div className='ob-wallet-support-row'><div><span>{t('wallet.channelFunds')} <InfoTip label={t('wallet.channelFundsTip')}>{t('wallet.channelFundsHelp')}</InfoTip></span><strong>{ln.balances ? `${ln.balances.onchainSats.toLocaleString('en-US')} sats` : t('wallet.unavailable')}</strong></div><div><span>{t('wallet.channels')}</span><strong>{t('wallet.usableOf', { usable, count: ln.channels.length })}</strong></div></div>
    <section className='ob-wallet-channel-list' aria-labelledby='ob-wallet-channels'><header><h2 id='ob-wallet-channels'>{t('wallet.channels')}</h2><span>{ln.lsp?.connected ? t('wallet.lspConnected') : ln.lsp ? t('wallet.lspDisconnected') : t('wallet.directChannels')}</span></header>
      {ln.channels.length ? <ul>{ln.channels.map(channel => <li key={channel.id}><div className='ob-wallet-channel-peer'><span>{t('wallet.peer')}</span><code title={channel.peer}>{channel.peer.slice(0, 10)}…{channel.peer.slice(-6)}</code><CopyButton value={channel.peer} label={t('wallet.copyPeer')}/></div><dl><div><dt>{t('wallet.canSpend')}</dt><dd>{channel.outboundSats.toLocaleString('en-US')} sats</dd></div><div><dt>{t('wallet.canReceive')}</dt><dd>{channel.inboundSats.toLocaleString('en-US')} sats</dd></div></dl><span className={`ob-wallet-state ${channel.usable ? '' : 'needs-attention'}`}>{channel.usable ? t('wallet.usable') : channel.ready ? t('wallet.notUsable') : t('wallet.opening')}</span></li>)}</ul> : <p className='ob-wallet-empty'>{ln.keys === 'unlock-to-create' ? t('wallet.unlockForLightning') : t('wallet.noChannels')}</p>}
    </section>
    <details className='ob-wallet-connection'><summary>{t('wallet.connectionPrivacy')}<span>{t('wallet.lnDetails')}</span></summary><div className='ob-wallet-detail-disclosure'>{ln.nodeId && <CopyAddress value={ln.nodeId} label={t('wallet.copyNodeId')}/>}{ln.reveals.map(line => <p key={line}>{line}</p>)}</div></details>
  </div>
}

function MoneroPanel({ resource, waiting, backend, fiatRate, currency, onManage, onOrders }: { resource: ReturnType<typeof useNodeResource<XmrWallet>>; waiting: boolean; backend: XmrBackend; fiatRate?: CoinRate | null; currency: CurrencyCode; onManage: () => void; onOrders: () => void }) {
  const current = resource.data
  const [fresh, setFresh] = useState<XmrSubaddress | null>(null)
  const [receive, setReceive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mismatch = !!current && current.network !== backend.network
  const address = fresh?.network === current?.network ? fresh?.address : current?.primaryAddress
  const stale = !!resource.error || !!current?.syncError || !!backend.error
  const incoming = current?.unconfirmed || null
  const connecting = backend.connecting && !stale ? (backend.proxied ? t('wallet.connectingXmrTor') : t('wallet.connectingXmr')) : ''
  const receiveBlocked = !address || stale || mismatch || !current?.enabled || current.keys !== 'ready'
  async function newAddress() {
    if (busy || mismatch || !current?.enabled || current.keys !== 'ready') return
    setBusy(true); setError('')
    try {
      const next = await newXmrSubaddress()
      if (next.network !== current.network) throw new Error(t('wallet.xmrWrongNetwork'))
      setFresh(next)
    }
    catch (e) { setError(e instanceof Error ? e.message : t('wallet.addressFailed')) }
    finally { setBusy(false) }
  }
  function amount(value: bigint) {
    return <div className='ob-wallet-amount'><strong>{formatXmr(value)} <small>XMR</small></strong><FiatEstimate coins={Number(formatXmr(value))} rate={fiatRate} currency={currency} testCoins={current?.network !== 'mainnet'}/></div>
  }
  return <div className='ob-wallet-detail'>
    <section className='ob-wallet-asset-summary' aria-label={t('wallet.xmrBalances')}>
      <WalletHeader rail='monero' title='Monero' network={backend.network === 'stagenet' ? t('wallet.stagenetTest') : t('walletLock.mainnet')} status={mismatch ? t('wallet.networkMismatch') : waiting ? t('wallet.waitingForTorShort') : stale ? t('wallet.needsAttention') : current?.keys === 'unlock-to-create' ? t('wallet.setupRequired') : connecting ? t('wallet.connecting') : !current?.lastSync ? t('wallet.syncing') : current.tip != null && current.scannedHeight != null && current.scannedHeight < current.tip ? t('wallet.syncing') : t('wallet.synced')} attention={mismatch || stale || !current?.lastSync}/>
      <div className={`ob-wallet-metrics${incoming ? ' has-incoming' : ''}`}><Metric title={stale ? t('wallet.lastKnownSpendable') : t('wallet.availableToSpend')}>{current?.balance ? amount(current.balance.unlocked) : <p className='ob-wallet-unavailable'>{resource.loading ? t('wallet.loadingBalance') : t('wallet.balanceUnavailable')}</p>}</Metric><Metric title={t('wallet.pendingConfirmation')} note={t('wallet.pendingXmrNote')}>{current?.balance ? amount(current.balance.pending) : <p className='ob-wallet-unavailable'>{t('wallet.balanceUnavailable')}</p>}</Metric>{incoming && <Metric title={t('wallet.incomingUnconfirmed')} note={t('wallet.incomingNote')}>{amount(incoming)}</Metric>}</div>
      <div className='ob-wallet-asset-footer'><button type='button' className='ob-primary' disabled={receiveBlocked} onClick={() => setReceive(true)}>{t('wallet.receiveMonero')}</button>{current && <MoneroSendButton network={current.network} blocked={receiveBlocked || !current.balance?.unlocked} onSent={() => void resource.refresh()}/>}<button type='button' className='ob-secondary' onClick={onOrders}>{t('nav.yourOrders')}</button><span>{current?.lastSync ? t('wallet.lastSynced', { when: new Date(current.lastSync * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) }) : connecting || t('wallet.notSyncedYet')}</span></div>
      {(mismatch || (!waiting && (resource.error || current?.syncError || backend.error))) && <p className='ob-wallet-sync-error' role='alert'>{mismatch ? t('wallet.xmrNetworkMismatch') : resource.error || current?.syncError || backend.error}{stale && current?.balance ? t('wallet.showingLastBalance') : ''}</p>}
    </section>
    <section className='ob-wallet-asset-receive'><header><div><h2>{t('wallet.receiveMonero')}</h2><p>{t('wallet.receiveMoneroNote')}</p></div><button type='button' className='ob-text-link' onClick={onManage}>{t('wallet.moneroSettings')}</button></header>
      {address && !mismatch ? <><CopyPaymentValue label={t('wallet.receiveAddress')} value={address}/><div className='ob-wallet-receive-actions'><button type='button' className='ob-secondary' disabled={receiveBlocked} onClick={() => setReceive(true)}>{t('wallet.showQr')}</button><button type='button' className='ob-secondary' disabled={busy || receiveBlocked} onClick={() => void newAddress()}>{busy ? t('wallet.creatingAddress') : t('wallet.newSubaddress')}</button></div></> : <p className='ob-wallet-empty'>{current?.keys === 'unlock-to-create' ? t('wallet.unlockForMonero') : t('wallet.addressWillAppear')}</p>}
      {error && <p className='ob-form-error' role='alert'>{error}</p>}
    </section>
    <details className='ob-wallet-connection'><summary>{t('wallet.connectionPrivacy')}<span>{t('wallet.xmrDetails')}</span></summary><div className='ob-wallet-detail-disclosure'><p>{backend.reveals}</p><p>{current?.scannedHeight != null ? t('wallet.scannedBlockOf', { height: current.scannedHeight.toLocaleString(), tip: current.tip != null ? current.tip.toLocaleString() : '' }) : t('wallet.waitingFirstSync')}</p></div></details>
    {receive && address && !receiveBlocked && <Dialog label={t('wallet.receiveMonero')} className='ob-wallet-dialog' onCancel={() => setReceive(false)}><div className='ob-wallet-receive-dialog'><h2>{t('wallet.receiveMonero')}</h2><p>{t('wallet.moneroOnly', { network: current?.network ?? '' })}</p><PaymentQr value={`monero:${address}`} label={t('wallet.moneroQr')} paper/><CopyAddress value={address} label={t('wallet.copyMonero')}/></div><div className='ob-form-actions'><button type='button' className='ob-secondary' onClick={() => setReceive(false)}>{t('common.done')}</button></div></Dialog>}
  </div>
}

function ZcashPanel({ resource, waiting, backend, onManage, onSales }: { resource: ReturnType<typeof useNodeResource<ZecWallet>>; waiting: boolean; backend: ZecBackend; onManage: () => void; onSales?: () => void }) {
  const current = resource.data
  const [receive, setReceive] = useState(false)
  const mismatch = !!current && current.network !== backend.network
  const address = current?.receiveAddress ?? null
  const stale = !!resource.error || !!current?.syncError || !!backend.error
  const scanned = current?.scannedHeight ?? backend.scannedHeight
  const tip = current?.tip ?? backend.tip
  const behind = tip != null && scanned != null ? Math.max(0, tip - scanned) : null
  const receiveBlocked = !address || stale || mismatch || !current?.enabled || current.keys !== 'ready'
  const orchard = current?.balance?.orchard ?? 0n
  function amount(value: bigint) {
    return <div className='ob-wallet-amount'><strong>{formatZec(value)} <small>ZEC</small></strong></div>
  }
  return <div className='ob-wallet-detail'>
    <section className='ob-wallet-asset-summary' aria-label={t('wallet.zecBalances')}>
      <WalletHeader rail='zcash' title='Zcash' network={backend.network === 'testnet' ? t('wallet.testnetTest') : t('walletLock.mainnet')} status={mismatch ? t('wallet.networkMismatch') : waiting ? t('wallet.waitingForTorShort') : stale ? t('wallet.needsAttention') : current?.keys === 'unlock-to-create' ? t('wallet.setupRequired') : behind === 0 ? t('wallet.synced') : t('wallet.syncing')} attention={mismatch || stale || behind !== 0}/>
      <div className='ob-wallet-metrics'>
        <Metric title={stale ? t('wallet.lastKnownConfirmed') : t('wallet.confirmed')} note={t('wallet.confirmedNote')}>{current?.balance ? amount(current.balance.confirmed) : <p className='ob-wallet-unavailable'>{resource.loading ? t('wallet.loadingBalance') : t('wallet.balanceUnavailable')}</p>}</Metric>
        <Metric title={t('wallet.pendingConfirmation')} note={orchard > 0n ? t('wallet.orchardNote', { amount: formatZec(orchard) }) : t('wallet.pendingZecNote')}>{current?.balance ? amount(current.balance.pending) : <p className='ob-wallet-unavailable'>{t('wallet.balanceUnavailable')}</p>}</Metric>
      </div>
      <div className='ob-wallet-asset-footer'><button type='button' className='ob-primary' disabled={receiveBlocked} onClick={() => setReceive(true)}>{t('wallet.receiveZcash')}</button>{onSales && <button type='button' className='ob-secondary' onClick={onSales}>{t('wallet.viewSales')}</button>}<button type='button' className='ob-secondary' onClick={onManage}>{t('wallet.zcashSettings')}</button>{current?.network === 'testnet' && backend.network === 'testnet' && !mismatch && current.enabled && current.keys === 'ready' ? <ZcashSendButton blocked={stale || waiting} onSent={() => void resource.refresh()}/> : <><button type='button' className='ob-secondary' disabled aria-describedby='ob-zec-send-note'>{t('wallet.send')}</button><span id='ob-zec-send-note'>{t('wallet.zecSendUnavailable')}</span></>}<span>{current?.lastSync ? t('wallet.lastSynced', { when: new Date(current.lastSync * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) }) : t('wallet.notSyncedYet')}</span></div>
      {(mismatch || (!waiting && (resource.error || current?.syncError || backend.error))) && <p className='ob-wallet-sync-error' role='alert'>{mismatch ? t('wallet.zecNetworkMismatch') : resource.error || current?.syncError || backend.error}{stale && current?.balance ? t('wallet.showingLastBalance') : ''}</p>}
    </section>
    <section className='ob-wallet-asset-receive'><header><div><h2>{t('wallet.receiveZcash')}</h2><p>{t('wallet.receiveZcashNote')}</p></div><button type='button' className='ob-text-link' onClick={onManage}>{t('wallet.zcashSettings')}</button></header>
      {address && !mismatch ? <><CopyPaymentValue label={t('wallet.receiveAddress')} value={address}/><div className='ob-wallet-receive-actions'><button type='button' className='ob-secondary' disabled={receiveBlocked} onClick={() => setReceive(true)}>{t('wallet.showQr')}</button></div></> : <p className='ob-wallet-empty'>{current?.keys === 'unlock-to-create' ? t('wallet.unlockForZcash') : t('wallet.addressWillAppear')}</p>}
    </section>
    <details className='ob-wallet-connection'><summary>{t('wallet.connectionPrivacy')}<span>{t('wallet.zecDetails')}</span></summary><div className='ob-wallet-detail-disclosure'><p>{backend.reveals}</p><p>{scanned != null ? t('wallet.scannedBlockOf', { height: scanned.toLocaleString(), tip: tip != null ? tip.toLocaleString() : '' }) : t('wallet.waitingFirstSync')}</p></div></details>
    {receive && address && !receiveBlocked && <Dialog label={t('wallet.receiveZcash')} className='ob-wallet-dialog' onCancel={() => setReceive(false)}><div className='ob-wallet-receive-dialog'><h2>{t('wallet.receiveZcash')}</h2><p>{t('wallet.zcashOnly', { network: current?.network ?? '' })}</p><PaymentQr value={`zcash:${address}`} label={t('wallet.zcashQr')} paper/><CopyAddress value={address} label={t('wallet.copyZcash')}/></div><div className='ob-form-actions'><button type='button' className='ob-secondary' onClick={() => setReceive(false)}>{t('common.done')}</button></div></Dialog>}
  </div>
}

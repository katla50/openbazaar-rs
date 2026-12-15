import { useState, type FormEvent } from 'react'
import { formatNumber } from "../format";
import { t } from '../i18n'
import {
  closeLnChannel,
  enableLightning,
  fetchLnStatus,
  fetchLnStores,
  lnNetworkLabel,
  openLnChannel,
  setStoreAcceptsLightning,
  type LnChannel,
  type LnStatus,
  type LnStores
} from '../lightning'
import { useNodeResource } from '../useNodeResource'
import { RailMark } from './RailMark'
import { Dialog, FormError, Passphrase, useSubmit } from './WalletLock'
import { CopyAddress } from './CopyAddress'

/** Seller settings: which stores take Lightning, the LSP, and channels. */
export function LightningSettings() {
  const status = useNodeResource(fetchLnStatus, 15000)
  const stores = useNodeResource(fetchLnStores, 30000)
  const [pending, setPending] = useState<string | null>(null)
  const [passphraseFor, setPassphraseFor] = useState<
    { kind: 'open'; peer: string; sats: number } | { kind: 'close'; channel: LnChannel } | null
  >(null)
  const toggle = useSubmit()
  const ln = status.data
  async function accept(seller: string, on: boolean, acknowledgeLsp = false) {
    await toggle.run(async () => {
      stores.update(await setStoreAcceptsLightning(seller, on, acknowledgeLsp))
      setPending(null)
      await status.refresh()
    }, t('lightningSettings.storeSignFailed'))
  }
  function choose(seller: string, on: boolean, list: LnStores) {
    if (on && list.lspNotice && !list.lspAcknowledged) setPending(seller)
    else void accept(seller, on)
  }
  return (
    <div className='ob-settings-page'>
      <header className='ob-settings-heading'>
        <h1 className='ob-rail'><RailMark rail='lightning' /> Lightning</h1>
        <p>{t('lightningSettings.description')}</p>
        {ln?.network === 'signet' && <p>{t('lightningSettings.signetNote')}</p>}
      </header>
      {(status.error || stores.error) && <p className='ob-form-error' role='alert'>{status.error || stores.error}</p>}
      {!ln ? (
        <p className='ob-page-intro' role='status'>{status.loading ? t('lightningSettings.checking') : t('lightningSettings.unavailable')}</p>
      ) : ln.blocked ? (
        <section className='ob-settings-card'>
          <h2>{t('lightningSettings.off')}</h2>
          <p>{ln.blocked}</p>
        </section>
      ) : !ln.enabled ? (
        <section className='ob-settings-card'>
          <h2>{t('lightningSettings.offNode')}</h2>
          <p>{t('lightningSettings.offNodeText')}</p>
          <FormError message={toggle.error} />
          <div className='ob-form-actions'>
            <button
              type='button'
              className='ob-primary'
              disabled={toggle.busy}
              onClick={() => void toggle.run(async () => {
                status.update(await enableLightning())
                await stores.refresh()
              }, t('lightningSettings.enableFailed'))}
            >
              {toggle.busy ? t('lightningSettings.enabling') : t('lightningSettings.enable')}
            </button>
          </div>
        </section>
      ) : (
        <>
          <NodeCard ln={ln} />
          {stores.data && (
            <section className='ob-settings-card' aria-labelledby='ob-ln-stores'>
              <header className='ob-settings-card-heading'>
                <h2 id='ob-ln-stores'>{t('lightningSettings.storesTitle')}</h2>
                <p>{t('lightningSettings.storesNote')}</p>
              </header>
              {!stores.data.stores.some(store => store.own) && <p className='ob-page-intro'>{t('lightningSettings.noStore')}</p>}
              {stores.data.stores.map(store => (
                <div className='ob-setting-row' key={store.seller}>
                  <label htmlFor={`ob-ln-${store.seller}`}>
                    <strong>{store.seller}</strong>
                    <span>{store.own ? t('lightningSettings.yourStore') : t('lightningSettings.demoStore')}</span>
                  </label>
                  <span className='ob-setting-switch'>
                    <input
                      id={`ob-ln-${store.seller}`}
                      type='checkbox'
                      role='switch'
                      checked={store.acceptsLightning}
                      disabled={toggle.busy || !ln.running}
                      onChange={e => choose(store.seller, e.target.checked, stores.data!)}
                    />
                    <span />
                  </span>
                </div>
              ))}
              <FormError message={toggle.error} />
            </section>
          )}
          <ChannelsCard ln={ln} onOpen={(peer, sats) => setPassphraseFor({ kind: 'open', peer, sats })} onClose={channel => setPassphraseFor({ kind: 'close', channel })} />
          <section className='ob-settings-card' aria-labelledby='ob-ln-reveals'>
            <h2 id='ob-ln-reveals'>{t('lightningSettings.whoSees')}</h2>
            <ul className='ob-ln-reveals'>{ln.reveals.map(line => <li key={line}>{line}</li>)}</ul>
            <p className='ob-settings-footnote'>{t('lightningSettings.invoiceNote')}</p>
          </section>
        </>
      )}
      {pending && stores.data?.lspNotice && (
        <Dialog label={t('lightningSettings.lspTitle')} onCancel={() => setPending(null)}>
          <div className='ob-spend-confirm'>
            <h2>{t('lightningSettings.lspTitle')}</h2>
            <p className='ob-page-intro'>{stores.data.lspNotice}</p>
            {ln?.lsp && <CopyAddress value={`${ln.lsp.nodeId}@${ln.lsp.address}`} label={t('lightningSettings.copyLsp')}/>}
            <FormError message={toggle.error} />
            <div className='ob-form-actions'>
              <button className='ob-secondary' type='button' onClick={() => setPending(null)}>{t('common.cancel')}</button>
              <button className='ob-primary' disabled={toggle.busy} onClick={() => void accept(pending, true, true)}>
                {toggle.busy ? t('lightningSettings.signing') : t('lightningSettings.understand')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {passphraseFor && (
        <ChannelPassphrase
          title={passphraseFor.kind === 'open' ? t('lightningSettings.openChannelTitle', { sats: formatNumber(passphraseFor.sats) }) : t('lightningSettings.closeChannelTitle')}
          onCancel={() => setPassphraseFor(null)}
          onConfirm={async passphrase => {
            if (passphraseFor.kind === 'open') await openLnChannel(passphraseFor.peer, passphraseFor.sats, passphrase)
            else await closeLnChannel(passphraseFor.channel.id, passphrase)
            setPassphraseFor(null)
            await status.refresh()
          }}
        />
      )}
    </div>
  )
}

function NodeCard({ ln }: { ln: LnStatus }) {
  return (
    <section className='ob-settings-card' aria-labelledby='ob-ln-node'>
      <header className='ob-settings-card-heading'>
        <h2 id='ob-ln-node'>{t('lightningSettings.nodeTitle')}</h2>
        <p>{ln.network ? lnNetworkLabel(ln.network) : ''}</p>
      </header>
      <dl className='ob-spend-terms'>
        <dt>{t('lightningSettings.state')}</dt>
        <dd>
          <span className={`ob-status-dot ${ln.running ? '' : ln.error ? 'is-offline' : 'is-loading'}`} aria-hidden='true' />{' '}
          {ln.running ? t('lightningSettings.running') : ln.keys === 'unlock-to-create' ? t('lightningSettings.unlockToCreate') : t('lightningSettings.starting')}
        </dd>
        <dt>LSP</dt>
        <dd>{ln.lsp ? <><CopyAddress value={`${ln.lsp.nodeId}@${ln.lsp.address}`} label={t('lightningSettings.copyLsp')}/><span className='ob-meta'>{ln.lsp.connected ? t('lightningSettings.connected') : t('lightningSettings.notConnected')}</span></> : t('lightningSettings.noLsp')}</dd>
        {ln.balances && (
          <>
            <dt>{t('wallet.canReceive')}</dt>
            <dd>{t('lightningSettings.satsInOpenChannels', { sats: formatNumber(ln.balances.inboundSats) })}{ln.lsp ? `; ${t('lightningSettings.lspOpensLarger')}` : ''}</dd>
          </>
        )}
        {ln.nodeId && (
          <>
            <dt>{t('lightningSettings.nodeId')}</dt>
            <dd><CopyAddress value={ln.nodeId} label={t('wallet.copyNodeId')}/></dd>
          </>
        )}
      </dl>
      {ln.error && <p className='ob-form-error' role='alert'>{ln.error}</p>}
    </section>
  )
}

function ChannelsCard({ ln, onOpen, onClose }: { ln: LnStatus; onOpen: (peer: string, sats: number) => void; onClose: (channel: LnChannel) => void }) {
  const [peer, setPeer] = useState(ln.lsp ? `${ln.lsp.nodeId}@${ln.lsp.address}` : '')
  const [sats, setSats] = useState('100000')
  return (
    <section className='ob-settings-card' aria-labelledby='ob-ln-channels'>
      <header className='ob-settings-card-heading'>
        <h2 id='ob-ln-channels'>{t('wallet.channels')}</h2>
        <p>{ln.lsp ? t('lightningSettings.channelsLsp') : t('lightningSettings.channelsNoLsp')}</p>
      </header>
      {!ln.channels.length ? (
        <p className='ob-settings-footnote'>{t('lightningSettings.noChannels')}</p>
      ) : (
        ln.channels.map(channel => (
          <div className='ob-setting-row' key={channel.id}>
            <label>
              <strong>{t('lightningSettings.satsInOpenChannels', { sats: formatNumber(channel.capacitySats) })}{channel.peer === ln.lsp?.nodeId ? t('lightningSettings.withLsp') : ''}</strong>
              <span>
                {t('lightningSettings.canSendReceive', { send: formatNumber(channel.outboundSats), receive: formatNumber(channel.inboundSats), state: channel.usable ? t('lightningSettings.channelReady') : channel.ready ? t('lightningSettings.peerOffline') : t('lightningSettings.channelOpening') })}
              </span>
            </label>
            <button className='ob-text-link' onClick={() => onClose(channel)}>{t('lightningSettings.close')}</button>
          </div>
        ))
      )}
      <form
        className='ob-ln-open'
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          onOpen(peer.trim(), Number(sats))
        }}
      >
        <label className='ob-field'>{t('lightningSettings.peer')}<input value={peer} onChange={e => setPeer(e.target.value)} placeholder='NODE_ID@HOST:PORT' required /></label>
        <label className='ob-field'>{t('lightningSettings.sats')}<input type='number' min={20000} inputMode='numeric' value={sats} onChange={e => setSats(e.target.value)} required /></label>
        <button className='ob-secondary' disabled={!ln.running}>{t('lightningSettings.openChannel')}</button>
      </form>
      <p className='ob-settings-footnote'>{t('lightningSettings.openNote')}</p>
    </section>
  )
}

function ChannelPassphrase({ title, onCancel, onConfirm }: { title: string; onCancel: () => void; onConfirm: (passphrase: string) => Promise<void> }) {
  const [passphrase, setPassphrase] = useState('')
  const { busy, error, run } = useSubmit()
  return (
    <Dialog label={title} onCancel={onCancel}>
      <form
        className='ob-spend-confirm'
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void run(() => onConfirm(passphrase), t('lightningSettings.refused'))
        }}
      >
        <h2>{title}</h2>
        <Passphrase label={t('lightningSettings.passphrase')} value={passphrase} onChange={setPassphrase} autoFocus />
        <FormError message={error} />
        <div className='ob-form-actions'>
          <button className='ob-secondary' type='button' onClick={onCancel}>{t('common.cancel')}</button>
          <button className='ob-primary' disabled={busy || !passphrase}>{busy ? t('lightningSettings.working') : t('lightningSettings.confirm')}</button>
        </div>
      </form>
    </Dialog>
  )
}

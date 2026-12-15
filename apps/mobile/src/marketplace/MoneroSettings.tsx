import { useState, type FormEvent } from 'react'
import { formatNumber } from "../format";
import { t } from '../i18n'
import { enableMonero, fetchXmrBackend, fetchXmrStores, setStoreAcceptsXmr, type XmrBackend, type XmrStores } from '../xmr'
import { useNodeResource } from '../useNodeResource'
import { RailMark } from './RailMark'
import { FormError, useSubmit } from './WalletLock'

const BACKEND_LABEL: Record<XmrBackend['backend'], string> = {
  none: 'moneroSettings.backendOff',
  'own-node': 'moneroSettings.backendOwnNode',
  'remote-node': 'moneroSettings.backendRemoteNode'
}

/** Seller settings: which stores take Monero, and the daemon the node reads blocks from. */
export function MoneroSettings() {
  const backend = useNodeResource(fetchXmrBackend, 15000)
  const stores = useNodeResource(fetchXmrStores, 30000)
  const toggle = useSubmit()
  const [daemonUrl, setDaemonUrl] = useState('http://127.0.0.1:38081')
  const xmr = backend.data
  function submitEnable(e: FormEvent) {
    e.preventDefault()
    void toggle.run(async () => {
      backend.update(await enableMonero(daemonUrl))
      await stores.refresh()
    }, t('moneroSettings.enableFailed'))
  }
  async function accept(seller: string, on: boolean) {
    await toggle.run(async () => {
      stores.update(await setStoreAcceptsXmr(seller, on))
    }, t('lightningSettings.storeSignFailed'))
  }
  return (
    <div className='ob-settings-page'>
      <header className='ob-settings-heading'>
        <h1 className='ob-rail'><RailMark rail='monero' /> Monero</h1>
        <p>{t('moneroSettings.description')}</p>
        {xmr?.network === 'stagenet' && <p>{t('moneroSettings.stagenetNote')}</p>}
      </header>
      {(backend.error || stores.error) && <p className='ob-form-error' role='alert'>{backend.error || stores.error}</p>}
      {!xmr ? (
        <p className='ob-page-intro' role='status'>{backend.loading ? t('moneroSettings.checking') : t('moneroSettings.unavailable')}</p>
      ) : xmr.backend === 'none' ? (
        <>
        <section className='ob-settings-card'>
          <h2>{t('moneroSettings.offNode')}</h2>
          <p>
            {t('moneroSettings.enableHintBefore')} <code>monerod</code> {t('moneroSettings.enableHintAfter')}{xmr.network === 'stagenet' ? t('moneroSettings.testnetNote') : ''}
          </p>
          <form onSubmit={submitEnable} className='ob-form-stack'>
            <label className='ob-field'>
              <span>{t('moneroSettings.daemonUrlLabel')}</span>
              <input value={daemonUrl} onChange={e => setDaemonUrl(e.target.value)} placeholder='http://127.0.0.1:38081' required />
            </label>
            <FormError message={toggle.error} />
            <div className='ob-form-actions'>
              <button type='submit' className='ob-primary' disabled={toggle.busy || !daemonUrl.trim()}>
                {toggle.busy ? t('lightningSettings.enabling') : t('moneroSettings.enable')}
              </button>
            </div>
          </form>
        </section>
        {stores.data?.stores.some(store => store.problem) && (
          <StoresCard stores={stores.data.stores.filter(store => store.problem)} busy={toggle.busy} error={toggle.error} onAccept={accept} />
        )}
        </>
      ) : (
        <>
          <DaemonCard xmr={xmr} />
          {stores.data && <StoresCard stores={stores.data.stores} busy={toggle.busy} error={toggle.error} onAccept={accept} />}
          <section className='ob-settings-card' aria-labelledby='ob-xmr-reveals'>
            <h2 id='ob-xmr-reveals'>{t('lightningSettings.whoSees')}</h2>
            <p>{xmr.reveals}</p>
            <p className='ob-settings-footnote'>
              {t('moneroSettings.whoSeesNote')}
            </p>
          </section>
        </>
      )}
    </div>
  )
}

function StoresCard({ stores, busy, error, onAccept }: { stores: XmrStores['stores']; busy: boolean; error: string; onAccept: (seller: string, on: boolean) => Promise<void> }) {
  return (
    <section className='ob-settings-card' aria-labelledby='ob-xmr-stores'>
      <header className='ob-settings-card-heading'>
        <h2 id='ob-xmr-stores'>{t('moneroSettings.storesTitle')}</h2>
        <p>{t('moneroSettings.storesNote')}</p>
      </header>
      {stores.length === 0 && <p className='ob-page-intro'>{t('moneroSettings.noStoreCanTake')}</p>}
      {!stores.some(store => store.own) && <p className='ob-page-intro'>{t('lightningSettings.noStore')}</p>}
      {stores.map(store => (
        <div className='ob-setting-row' key={store.seller}>
          <label htmlFor={`ob-xmr-${store.seller}`}>
            <strong>{store.seller}</strong>
            <span>{store.own ? t('moneroSettings.yourStore') : t('lightningSettings.demoStore')}</span>
            {store.problem && <span className='ob-form-error' role='alert'>{t('moneroSettings.ordersDeclined', { problem: store.problem })}</span>}
          </label>
          <span className='ob-setting-switch'>
            <input id={`ob-xmr-${store.seller}`} type='checkbox' role='switch' checked={store.acceptsXmr} disabled={busy} onChange={e => void onAccept(store.seller, e.target.checked)} />
            <span />
          </span>
        </div>
      ))}
      <FormError message={error} />
      <p className='ob-settings-footnote'>
        {t('moneroSettings.storesFootnote')}
      </p>
    </section>
  )
}

function DaemonCard({ xmr }: { xmr: XmrBackend }) {
  const behind = xmr.tip != null && xmr.scannedHeight != null ? xmr.tip - xmr.scannedHeight : null
  return (
    <section className='ob-settings-card' aria-labelledby='ob-xmr-daemon'>
      <header className='ob-settings-card-heading'>
        <h2 id='ob-xmr-daemon'>{t('moneroSettings.daemon')}</h2>
        <p>{t('moneroSettings.daemonNetwork', { network: xmr.network })}</p>
      </header>
      <dl className='ob-spend-terms'>
        <dt>{t('moneroSettings.source')}</dt>
        <dd>
          {t(BACKEND_LABEL[xmr.backend])}
          {xmr.proxied ? t('moneroSettings.overTor') : ''}
        </dd>
        {xmr.nodes.length > 0 && (
          <>
            <dt>{t('moneroSettings.nodes')}</dt>
            <dd><code>{xmr.nodes.join(', ')}</code></dd>
          </>
        )}
        <dt>{t('moneroSettings.scanned')}</dt>
        <dd>
          <span className={`ob-status-dot ${xmr.error ? 'is-offline' : behind === 0 ? '' : 'is-loading'}`} aria-hidden='true' />{' '}
          {xmr.scannedHeight == null
            ? t('moneroSettings.notYet')
            : xmr.tip != null
              ? t('moneroSettings.scannedBlockOf', { height: formatNumber(xmr.scannedHeight), tip: formatNumber(xmr.tip) })
              : t('moneroSettings.scannedBlock', { height: formatNumber(xmr.scannedHeight) })}
        </dd>
      </dl>
      {xmr.error && <p className='ob-form-error' role='alert'>{xmr.error}</p>}
    </section>
  )
}

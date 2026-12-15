import { useState, type FormEvent } from 'react'
import { formatNumber } from "../format";
import { t } from '../i18n'
import { enableZcash, fetchZecBackend, fetchZecStores, setStoreAcceptsZec, type ZecBackend, type ZecStores } from '../zec'
import { useNodeResource } from '../useNodeResource'
import { RailMark } from './RailMark'
import { FormError, useSubmit } from './WalletLock'

const BACKEND_LABEL: Record<ZecBackend['backend'], string> = {
  none: 'zcashSettings.backendOff',
  'own-node': 'zcashSettings.backendOwnNode',
  'remote-indexer': 'zcashSettings.backendRemoteIndexer',
  mock: 'zcashSettings.backendMock'
}

/** Seller settings: which stores take Zcash, and the indexer the node reads blocks from. */
export function ZcashSettings() {
  const backend = useNodeResource(fetchZecBackend, 15000)
  const stores = useNodeResource(fetchZecStores, 30000)
  const toggle = useSubmit()
  const [indexerUrl, setIndexerUrl] = useState('http://127.0.0.1:8137')
  const zec = backend.data
  function submitEnable(e: FormEvent) {
    e.preventDefault()
    void toggle.run(async () => {
      backend.update(await enableZcash(indexerUrl))
      await stores.refresh()
    }, t('zcashSettings.enableFailed'))
  }
  async function accept(seller: string, on: boolean) {
    await toggle.run(async () => {
      stores.update(await setStoreAcceptsZec(seller, on))
    }, t('lightningSettings.storeSignFailed'))
  }
  return (
    <div className='ob-settings-page'>
      <header className='ob-settings-heading'>
        <h1 className='ob-rail'><RailMark rail='zcash' /> Zcash</h1>
        <p>{t('zcashSettings.description')}</p>
      </header>
      {(backend.error || stores.error) && <p className='ob-form-error' role='alert'>{backend.error || stores.error}</p>}
      {!zec ? (
        <p className='ob-page-intro' role='status'>{backend.loading ? t('zcashSettings.checking') : t('zcashSettings.unavailable')}</p>
      ) : !zec.enabled ? (
        <>
        <section className='ob-settings-card'>
          <h2>{t('zcashSettings.offNode')}</h2>
          <p>
            {t('zcashSettings.enableHint')}
            {zec.network === 'testnet' ? t('zcashSettings.testnetNote') : ''}
          </p>
          <form onSubmit={submitEnable} className='ob-form-stack'>
            <label className='ob-field'>
              <span>{t('zcashSettings.indexerUrlLabel')}</span>
              <input value={indexerUrl} onChange={e => setIndexerUrl(e.target.value)} placeholder='http://127.0.0.1:8137' required />
            </label>
            <FormError message={toggle.error} />
            <div className='ob-form-actions'>
              <button type='submit' className='ob-primary' disabled={toggle.busy || !indexerUrl.trim()}>
                {toggle.busy ? t('lightningSettings.enabling') : t('zcashSettings.enable')}
              </button>
            </div>
          </form>
        </section>
        {/* A store whose record still takes Zcash: say that its Zcash orders are declined, and let it be switched off. */}
        {stores.data?.stores.some(store => store.problem) && (
          <StoresCard stores={stores.data.stores.filter(store => store.problem)} busy={toggle.busy} error={toggle.error} onAccept={accept} />
        )}
        </>
      ) : (
        <>
          <IndexerCard zec={zec} />
          {stores.data && <StoresCard stores={stores.data.stores} busy={toggle.busy} error={toggle.error} onAccept={accept} />}
          <section className='ob-settings-card' aria-labelledby='ob-zec-reveals'>
            <h2 id='ob-zec-reveals'>{t('lightningSettings.whoSees')}</h2>
            <p>{zec.reveals}</p>
            <p className='ob-settings-footnote'>
              {t('zcashSettings.whoSeesNote')}
            </p>
          </section>
        </>
      )}
    </div>
  )
}

function StoresCard({ stores, busy, error, onAccept }: { stores: ZecStores['stores']; busy: boolean; error: string; onAccept: (seller: string, on: boolean) => Promise<void> }) {
  return (
    <section className='ob-settings-card' aria-labelledby='ob-zec-stores'>
      <header className='ob-settings-card-heading'>
        <h2 id='ob-zec-stores'>{t('zcashSettings.storesTitle')}</h2>
        <p>{t('zcashSettings.storesNote')}</p>
      </header>
      {stores.length === 0 && <p className='ob-page-intro'>{t('zcashSettings.noStoreCanTake')}</p>}
      {!stores.some(store => store.own) && <p className='ob-page-intro'>{t('lightningSettings.noStore')}</p>}
      {stores.map(store => (
        <div className='ob-setting-row' key={store.seller}>
          <label htmlFor={`ob-zec-${store.seller}`}>
            <strong>{store.seller}</strong>
            <span>{store.own ? t('zcashSettings.yourStoreOldClients') : t('lightningSettings.demoStore')}</span>
            {store.problem && <span className='ob-form-error' role='alert'>{t('zcashSettings.ordersDeclined', { problem: store.problem })}</span>}
          </label>
          <span className='ob-setting-switch'>
            <input id={`ob-zec-${store.seller}`} type='checkbox' role='switch' checked={store.acceptsZec} disabled={busy} onChange={e => void onAccept(store.seller, e.target.checked)} />
            <span />
          </span>
        </div>
      ))}
      <FormError message={error} />
      <p className='ob-settings-footnote'>
        {t('zcashSettings.storesFootnote')}
      </p>
    </section>
  )
}

function IndexerCard({ zec }: { zec: ZecBackend }) {
  const behind = zec.tip != null && zec.scannedHeight != null ? zec.tip - zec.scannedHeight : null
  return (
    <section className='ob-settings-card' aria-labelledby='ob-zec-indexer'>
      <header className='ob-settings-card-heading'>
        <h2 id='ob-zec-indexer'>{t('zcashSettings.indexer')}</h2>
        <p>{t('zcashSettings.indexerNetwork', { network: zec.network })}</p>
      </header>
      <dl className='ob-spend-terms'>
        <dt>{t('zcashSettings.source')}</dt>
        <dd>
          {t(BACKEND_LABEL[zec.backend])}
          {zec.proxied ? t('zcashSettings.overTor') : ''}
        </dd>
        {zec.servers.length > 0 && (
          <>
            <dt>{t('zcashSettings.servers')}</dt>
            <dd><code>{zec.servers.join(', ')}</code></dd>
          </>
        )}
        {zec.software && (
          <>
            <dt>{t('zcashSettings.runs')}</dt>
            <dd>{zec.software}</dd>
          </>
        )}
        <dt>{t('zcashSettings.scanned')}</dt>
        <dd>
          <span className={`ob-status-dot ${zec.error ? 'is-offline' : behind === 0 ? '' : 'is-loading'}`} aria-hidden='true' />{' '}
          {zec.scannedHeight == null
            ? t('zcashSettings.notYet')
            : zec.tip != null
              ? t('zcashSettings.scannedBlockOf', { height: formatNumber(zec.scannedHeight), tip: formatNumber(zec.tip) })
              : t('zcashSettings.scannedBlock', { height: formatNumber(zec.scannedHeight) })}
        </dd>
      </dl>
      {zec.error && <p className='ob-form-error' role='alert'>{zec.error}</p>}
    </section>
  )
}

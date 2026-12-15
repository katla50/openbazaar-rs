import { t } from '../i18n'
import { fetchNetwork, type NetworkInfo } from '../nodeWallet'
import { onionLabel, torIndicator, torSummary } from '../torStatus'
import { useNodeResource } from '../useNodeResource'

const TONE_CLASS = { ok: '', busy: 'is-loading', down: 'is-offline' } as const

function torStateText(state: string): string {
  switch (state) {
    case 'connected': return t('torStatus.stateConnected')
    case 'degraded': return t('torStatus.stateDegraded')
    case 'connecting': return t('torStatus.stateConnecting')
    case 'failed': return t('torStatus.stateFailed')
    case 'off': return t('torStatus.stateOff')
    default: return state
  }
}
/** Poll often while Tor is coming up, rarely once it works. */
const pollEvery = (data: NetworkInfo | null) => (data?.tor?.state === 'connected' ? 15000 : 4000)

/** The sidebar line under "Your node is connected". Nothing without Tor. */
export function TorIndicator({ onOpen }: { onOpen: () => void }) {
  const network = useNodeResource(fetchNetwork, pollEvery)
  const indicator = torIndicator(network.data?.tor)
  if (!indicator) return null
  return <button type='button' className='ob-node ob-tor-status' title={indicator.title} onClick={onOpen}>
    <span className={`ob-status-dot ${TONE_CLASS[indicator.tone]}`} aria-hidden='true'/>
    <div><strong>{indicator.label}</strong></div>
  </button>
}

/** Settings › Tor: the connection, the node's onion services, and what waits on Tor. */
export function TorSettings() {
  const network = useNodeResource(fetchNetwork, pollEvery)
  const tor = network.data?.tor
  const indicator = torIndicator(tor)
  return <div className='ob-settings-page'>
    <header className='ob-settings-heading'>
      <h1>Tor</h1>
      <p>{t('torStatus.description')}</p>
    </header>
    {network.error && <p className='ob-form-error' role='alert'>{network.error}</p>}
    {tor && <section className='ob-settings-card' aria-labelledby='ob-tor-connection'>
      <header className='ob-settings-card-heading'><h2 id='ob-tor-connection'>{t('torStatus.connection')}</h2><p>{torSummary(tor)}</p></header>
      <dl className='ob-spend-terms'>
        <dt>{t('torStatus.connection')}</dt>
        <dd>{indicator ? <><span className={`ob-status-dot ${TONE_CLASS[indicator.tone]}`} aria-hidden='true'/> {indicator.label}</> : t('torStatus.notUsed')}</dd>
        {tor.mode !== 'none' && <><dt>{t('torStatus.bootstrap')}</dt><dd>{tor.state === 'connected' || tor.state === 'degraded' ? t('common.done') : tor.progress != null ? `${tor.progress}%` : t('torStatus.notReported')}</dd></>}
        {tor.error && <><dt>{t('torStatus.lastProblem')}</dt><dd>{tor.error}</dd></>}
      </dl>
    </section>}
    {tor && tor.onionServices.length > 0 && <section className='ob-settings-card' aria-labelledby='ob-tor-onions'>
      <header className='ob-settings-card-heading'><h2 id='ob-tor-onions'>{t('torStatus.onionAddresses')}</h2></header>
      <dl className='ob-spend-terms'>
        {tor.onionServices.map(onion => <OnionRow key={onion.name} name={onion.name} published={onion.published}/>)}
      </dl>
      <p className='ob-settings-footnote'>{t('torStatus.onionFootnote')}</p>
    </section>}
    {network.data && network.data.torFeatures.length > 0 && <section className='ob-settings-card' aria-labelledby='ob-tor-features'>
      <header className='ob-settings-card-heading'><h2 id='ob-tor-features'>{t('torStatus.whatUsesTor')}</h2></header>
      <dl className='ob-spend-terms'>
        {network.data.torFeatures.map(feature => <FeatureRow key={feature.name} name={feature.name} state={feature.state}/>)}
      </dl>
    </section>}
    {tor && tor.mode !== 'none' && <details className='ob-wallet-connection'>
      <summary>{t('torStatus.details')}</summary>
      <dl className='ob-spend-terms'>
        <dt>Tor</dt><dd>{tor.mode === 'builtin' ? t('torStatus.torBuiltin') : t('torStatus.torSystem')}</dd>
        {network.data?.proxy && <><dt>{t('torStatus.proxy')}</dt><dd><code>{network.data.proxy.replace(/^socks5h:\/\//, '')}</code></dd></>}
        <dt>{t('torStatus.state')}</dt><dd>{torStateText(tor.state)}</dd>
      </dl>
    </details>}
  </div>
}

function OnionRow({ name, published }: { name: string; published: boolean }) {
  return <><dt>{onionLabel(name)}</dt><dd><span className={`ob-status-dot ${published ? '' : 'is-loading'}`} aria-hidden='true'/> {published ? t('torStatus.published') : t('torStatus.notPublished')}</dd></>
}

function FeatureRow({ name, state }: { name: string; state: string }) {
  return <><dt>{name}</dt><dd>{state}</dd></>
}

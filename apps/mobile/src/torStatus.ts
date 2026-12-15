import { t } from "./i18n/index.ts";
import { formatNumber } from "./format.ts";

/** `tor` from `GET /network`: whether the node's Tor works, and what waits on it. */
export type TorStatus = {
  /** `builtin`: the node's own Tor. `system`: a Tor proxy already on this computer. */
  mode: 'builtin' | 'system' | 'none'
  /** `connected` only once Tor can build circuits, not when its port merely listens. `degraded` means bootstrapped but struggling (guards / onion publish). */
  state: 'connecting' | 'connected' | 'degraded' | 'failed' | 'off'
  progress: number | null
  error: string | null
  onionServices: { name: string; published: boolean }[]
}

export type TorTone = 'ok' | 'busy' | 'down'
export type TorFeature = { name: string; state: string }

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

export function parseTorStatus(value: unknown): TorStatus | null {
  if (!value || typeof value !== 'object') return null
  const r = record(value)
  const mode = r.mode === 'builtin' || r.mode === 'system' ? r.mode : 'none'
  const state =
    r.state === 'connecting' || r.state === 'connected' || r.state === 'degraded' || r.state === 'failed'
      ? r.state
      : 'off'
  const progress = typeof r.progress === 'number' && r.progress >= 0 && r.progress <= 100 ? Math.round(r.progress) : null
  const onionServices = Array.isArray(r.onionServices)
    ? r.onionServices.map(onion => ({ name: text(record(onion).name) ?? t("torStatus.unknown"), published: record(onion).published === true }))
    : []
  return { mode, state, progress, error: text(r.error), onionServices }
}

/** Tor is in use but cannot carry anything yet. */
export function waitingForTor(tor: TorStatus | null | undefined): boolean {
  return !!tor && tor.mode !== 'none' && tor.state !== 'connected'
}

/** The sidebar line: a dot tone, a short label, and a longer title. `null` without Tor. */
export function torIndicator(tor: TorStatus | null | undefined): { tone: TorTone; label: string; title: string } | null {
  if (!tor || tor.mode === 'none') return null
  const kind = t(tor.mode === 'builtin' ? 'torStatus.modeBuiltin' : 'torStatus.modeSystem')
  if (tor.state === 'connected') return { tone: 'ok', label: t('torStatus.connectedLabel', { kind }), title: t('torStatus.connectedTitle') }
  if (tor.state === 'degraded') {
    return {
      tone: 'busy',
      label: t('torStatus.degradedLabel', { kind }),
      title: tor.error ?? t('torStatus.degradedTitleFallback')
    }
  }
  if (tor.state === 'connecting') {
    const progress = tor.progress != null ? ` ${tor.progress}%` : ''
    return { tone: 'busy', label: t('torStatus.connectingLabel', { progress }), title: tor.error ?? t('torStatus.connectingTitle', { kind }) }
  }
  return { tone: 'down', label: t('torStatus.disconnectedLabel', { kind }), title: tor.error ?? t('torStatus.disconnectedTitle') }
}

/** One plain sentence about the connection, for the top of the details. */
export function torSummary(tor: TorStatus): string {
  if (tor.mode === 'none') return t('torStatus.noTor')
  const which = t(tor.mode === 'builtin' ? 'torStatus.summaryBuiltin' : 'torStatus.summarySystem')
  const error = tor.error ? t('torStatus.errorSuffix', { error: tor.error }) : ''
  if (tor.state === 'connected') return t('torStatus.summaryConnected', { which })
  if (tor.state === 'degraded') return t('torStatus.summaryDegraded', { which, error })
  if (tor.state === 'connecting') {
    const progress = tor.progress != null ? t('torStatus.progressSuffix', { progress: tor.progress }) : ''
    return t('torStatus.summaryConnecting', { which, progress })
  }
  return t('torStatus.summaryDisconnected', { which, error })
}

const ONION_NAMES: Record<string, string> = {
  store: 'torStatus.onionStore',
  'remote access': 'torStatus.onionRemote',
  lightning: 'torStatus.onionLightning'
}
export const onionLabel = (name: string) => ONION_NAMES[name] ? t(ONION_NAMES[name]) : name

/** What depends on Tor, from the rest of `GET /network`, in plain words. */
export function torFeatures(network: unknown, tor: TorStatus | null): TorFeature[] {
  const r = record(network)
  const waiting = waitingForTor(tor) ? t('torStatus.waiting') : null
  const features: TorFeature[] = []
  const chain = record(r.chainBackend)
  if (Object.keys(chain).length) {
    const peers = typeof chain.peers === 'number' ? chain.peers : 0
    const height = typeof chain.scannedHeight === 'number' ? formatNumber(chain.scannedHeight) : null
    const peerText = peers > 0 ? t(peers === 1 ? 'torStatus.peer.one' : 'torStatus.peer.other', { count: peers }) : ''
    features.push({
      name: t('torStatus.featureBitcoinPeers'),
      state: waiting ?? (chain.fallbackActive === true ? t('torStatus.peersFallback')
        : peers > 0 ? `${peerText}${height ? t('torStatus.scannedToBlockSuffix', { height }) : ''}`
        : chain.syncing === true ? (height ? t('torStatus.syncingBlock', { height }) : t('torStatus.syncing')) : height ? t('torStatus.scannedToBlock', { height }) : t('torStatus.lookingForPeers'))
    })
  }
  const xmr = record(r.xmrBackend)
  if (xmr.backend && xmr.backend !== 'none' && xmr.proxied === true) {
    features.push({ name: t('torStatus.featureMonero'), state: waiting ?? (xmr.connecting === true ? t('torStatus.xmrConnecting') : text(xmr.error) ? t('torStatus.nodesNotAnswering') : t('torStatus.connected')) })
  }
  const ln = record(r.lightning)
  if (ln.enabled === true) features.push({ name: t('torStatus.featureLightning'), state: waiting ?? (ln.running === true ? t('torStatus.running') : t('torStatus.starting')) })
  const zec = record(r.zecBackend)
  if (zec.enabled === true && zec.proxied === true) {
    features.push({ name: t('torStatus.featureZcashIndexer'), state: waiting ?? (text(zec.error) ? t('torStatus.notAnswering') : zec.active ? t('torStatus.connected') : t('torStatus.connecting')) })
  }
  if (r.liveRates === true && r.proxy) features.push({ name: t('torStatus.featureRates'), state: waiting ?? t('torStatus.fetchedOverTor') })
  if (r.proxy) features.push({ name: t('torStatus.featureTracking'), state: waiting ?? t('torStatus.lookedUpOverTor') })
  return features
}

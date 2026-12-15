import { t } from './i18n/index.ts'
import { waitingForTor, type TorStatus } from './torStatus.ts'

export type ConnectionChain = {
  backend: string
  privacy: string
  peers: number | null
  scannedHeight: number | null
  syncing: boolean
  error: string | null
  fallbackActive: boolean
}

export type ConnectionInfo = {
  proxy: string | null
  proxyReachable: boolean | null
  chainBackend: ConnectionChain | null
  tor?: TorStatus | null
}

export type ConnectionRow = { label: string; value: string }

/** Banner warning only. The connection card says what the proxy did and what to do next. */
export function privacyStatus(info: ConnectionInfo & { privacyWarning?: string | null }): string {
  const backend = info.chainBackend
  const tor = info.tor
  if (tor && waitingForTor(tor)) {
    if (tor.state === 'connecting') return t('walletConnection.connectingTor', { progress: tor.progress != null ? ` ${tor.progress}%` : '' })
    if (tor.state === 'degraded') return t('walletConnection.torTrouble', { error: tor.error ? t('torStatus.errorSuffix', { error: tor.error }) : '' })
    return t('walletConnection.torNotConnected', { reason: tor.error ?? t('walletConnection.nodeKeepsTrying') })
  }
  if (info.proxyReachable === false) return t('walletConnection.torNotRunning')
  if (backend?.fallbackActive) return t('walletConnection.publicFallback')
  if (backend?.error) return t('walletConnection.chainFailed')
  if (info.privacyWarning && !info.proxy) return t('walletConnection.privateRoute')
  return ''
}

function proxyHost(proxy: string): string {
  const host = proxy.replace(/^socks5h:\/\//, '').replace(/^socks5:\/\//, '')
  return /^[A-Za-z0-9.:[\]-]+$/.test(host) ? host : t('walletConnection.configuredProxy')
}

/** Labelled rows for the wallet's connection card. No flags, no repeated status line. */
export function connectionRows(info: ConnectionInfo): ConnectionRow[] {
  return [
    { label: t('walletConnection.chainSource'), value: chainSource(info) },
    { label: t('walletConnection.proxy'), value: proxyLine(info) },
    { label: t('walletConnection.serverSees'), value: serverSees(info) }
  ]
}

function chainSource(info: ConnectionInfo): string {
  const backend = info.chainBackend
  if (!backend) return t('walletConnection.notReported')
  if (backend.fallbackActive) {
    return t('walletConnection.publicChainServer')
  }
  if (backend.error && !backend.syncing) return t('walletConnection.chainSourceNotAnswering')
  if (backend.backend === 'compact-filters') {
    if (backend.syncing) return t('walletConnection.compactFiltersSyncing')
    const peers = backend.peers ?? 0
    if (peers > 0) {
      return t(peers === 1 ? 'walletConnection.compactFiltersFromPeers.one' : 'walletConnection.compactFiltersFromPeers.other', { count: peers })
    }
    if (backend.scannedHeight != null) return t('walletConnection.compactFilters')
    return t('walletConnection.compactFiltersWaitingPeer')
  }
  if (backend.backend === 'own-node') return t('walletConnection.ownBitcoinNode')
  if (backend.backend === 'esplora') {
    return backend.privacy === 'own-server' ? t('walletConnection.ownChainServer') : t('walletConnection.publicChainServerShort')
  }
  if (backend.backend === 'offline') return t('walletConnection.offline')
  return t('walletConnection.notReported')
}

function proxyLine(info: ConnectionInfo): string {
  const tor = info.tor
  if (tor?.mode === 'builtin') {
    if (tor.state === 'connected') return t('walletConnection.builtinConnected')
    const error = tor.error ? t('torStatus.errorSuffix', { error: tor.error }) : ''
    if (tor.state === 'degraded') {
      return t('walletConnection.builtinTrouble', { error })
    }
    if (tor.state === 'failed') {
      return t('walletConnection.builtinFailed', { error })
    }
    const progress = tor.progress != null ? t('torStatus.progressSuffix', { progress: tor.progress }) : ''
    return t('walletConnection.builtinConnecting', { progress })
  }
  if (!info.proxy) {
    return t('walletConnection.noProxy')
  }
  const host = proxyHost(info.proxy)
  const carried = info.chainBackend?.scannedHeight != null && !info.chainBackend.error
  if (info.proxyReachable === true) return t('walletConnection.hostAnswered', { host })
  if (carried) return t('walletConnection.chainThroughHost', { host })
  if (info.proxyReachable === false) {
    return t('walletConnection.hostDidNotAnswer', { host })
  }
  return t('walletConnection.waitingOnHost', { host })
}

function serverSees(info: ConnectionInfo): string {
  const backend = info.chainBackend
  if (!backend) return t('walletConnection.notReported')
  if (backend.privacy === 'own-server') {
    return t('walletConnection.seesOwnServer')
  }
  if (backend.privacy === 'own-node' || backend.backend === 'own-node') {
    return t('walletConnection.seesOwnNode')
  }
  if (backend.fallbackActive || backend.privacy === 'public') {
    return t('walletConnection.seesPublicSandbox')
  }
  if (info.proxy) {
    return t('walletConnection.seesFilterPeers')
  }
  return t('walletConnection.seesPublicPeers')
}

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { formatNumber } from "../format";
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { portalHost } from './portalHost'
import { shopPairingMessage } from '../catalog'
import { nodeTarget, servedByHomeNode } from '../homeNode/transport'
import { bitcoinAmount } from '../nodeWallet'
import { useNodeResource } from '../useNodeResource'
import { CopyAddress } from './CopyAddress'
import {
  confirmBackup,
  fetchLock,
  issueTicket,
  lockWallet,
  passphraseError,
  reportActivity,
  revealPhrase,
  setupWallet,
  unlockRemembered,
  unlockWallet,
  updateLockSettings,
  type LockStatus,
  type Quote,
  type Ticket
} from '../walletLock'

const ACTIVITY_PING_MS = 30_000
const AUTO_LOCK_CHOICES = [1, 5, 15, 30, 60]

/** The node's lock status, plus activity pings while the user is at the app. */
export function useLockState(enabled = true) {
  const lock = useNodeResource(fetchLock, 10000, enabled)
  const lastPing = useRef(0)
  const unlocked = lock.data?.state === 'unlocked'
  const { update } = lock
  useEffect(() => {
    if (!unlocked || typeof window === 'undefined') return
    const ping = () => {
      const now = Date.now()
      if (now - lastPing.current < ACTIVITY_PING_MS) return
      lastPing.current = now
      void reportActivity().then(update, () => undefined)
    }
    window.addEventListener('pointerdown', ping)
    window.addEventListener('keydown', ping)
    return () => {
      window.removeEventListener('pointerdown', ping)
      window.removeEventListener('keydown', ping)
    }
  }, [unlocked, update])
  return lock
}
export type LockResource = ReturnType<typeof useLockState>

export function Passphrase({
  label,
  value,
  onChange,
  autoFocus = false,
  autoComplete = 'current-password'
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
  autoComplete?: string
}) {
  return (
    <label className='ob-field'>
      <span>{label}</span>
      <input
        type='password'
        value={value}
        autoFocus={autoFocus}
        data-dialog-autofocus={autoFocus || undefined}
        autoComplete={autoComplete}
        onChange={e => onChange(e.target.value)}
      />
    </label>
  )
}

export function useSubmit() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function run(task: () => Promise<void>, fallback: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(passphraseError(e, fallback))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export function FormError({ message }: { message: string }) {
  return message ? (
    <p className='ob-form-error' role='alert'>
      {message}
    </p>
  ) : null
}

/** Shows the phrase, then asks for the words at `positions`. */
function BackupCheck({
  phrase,
  positions,
  onDone
}: {
  phrase: string[]
  positions: number[]
  onDone: (status: LockStatus | null) => void
}) {
  const [written, setWritten] = useState(false)
  const [words, setWords] = useState(() => positions.map(() => ''))
  const { busy, error, run } = useSubmit()
  if (!written)
    return (
      <div className='ob-wallet-lock'>
        <h2>{t('walletLock.backupPhraseTitle')}</h2>
        <p>{t('walletLock.backupPhraseBody', { count: phrase.length })}</p>
        <ol className='ob-backup-phrase'>
          {phrase.map((word, i) => (
            <li key={i}>{word}</li>
          ))}
        </ol>
        <div className='ob-form-actions'>
          <button
            className='ob-primary'
            onClick={() =>
              positions.length ? setWritten(true) : onDone(null)
            }
          >
            {t('walletLock.wroteItDown')}
          </button>
        </div>
      </div>
    )
  return (
    <form
      className='ob-wallet-lock'
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void run(
          async () => onDone(await confirmBackup(words.map(w => w.trim()))),
          t('walletLock.wordsCheckFailed')
        )
      }}
    >
      <h2>{t('walletLock.confirmBackup')}</h2>
      {positions.map((position, i) => (
        <label className='ob-field' key={position}>
          <span>{t('walletLock.word', { number: position })}</span>
          <input
            autoComplete='off'
            autoCapitalize='none'
            spellCheck={false}
            value={words[i]}
            onChange={e =>
              setWords(w => w.map((v, j) => (j === i ? e.target.value : v)))
            }
          />
        </label>
      ))}
      <FormError message={error} />
      <div className='ob-form-actions'>
        <button className='ob-secondary' type='button' onClick={() => setWritten(false)}>
          {t('walletLock.showWordsAgain')}
        </button>
        <button className='ob-primary' disabled={busy}>
          {busy ? t('walletLock.checking') : t('walletLock.confirmBackupAction')}
        </button>
      </div>
    </form>
  )
}

type NewBackup = Awaited<ReturnType<typeof setupWallet>>

export function SetupWallet({ status, onCreated }: { status: LockStatus; onCreated: (backup: NewBackup) => void }) {
  const [passphrase, setPassphrase] = useState(''),
    [repeat, setRepeat] = useState('')
  const { busy, error, run } = useSubmit()
  const short = passphrase.length < status.minPassphraseChars
  return (
    <form
      className='ob-wallet-lock'
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (short || passphrase !== repeat) return
        void run(async () => {
          const created = await setupWallet(passphrase)
          setPassphrase('')
          setRepeat('')
          onCreated(created)
        }, t('walletLock.setPassphraseFailed'))
      }}
    >
      <h2>{t('walletLock.protectTitle')}</h2>
      <p>{t('walletLock.protectBody')}</p>
      <Passphrase label={t('walletLock.passphraseLabel')} value={passphrase} onChange={setPassphrase} autoFocus autoComplete='new-password' />
      <Passphrase label={t('walletLock.repeatPassphrase')} value={repeat} onChange={setRepeat} autoComplete='new-password' />
      {passphrase && short && (
        <p className='ob-page-intro'>{t('walletLock.minChars', { count: status.minPassphraseChars })}</p>
      )}
      {repeat && passphrase !== repeat && <p className='ob-page-intro'>{t('walletLock.mismatch')}</p>}
      <FormError message={error} />
      <div className='ob-form-actions'>
        <button className='ob-primary' disabled={busy || short || passphrase !== repeat}>
          {busy ? t('walletLock.settingPassphrase') : t('walletLock.setPassphrase')}
        </button>
      </div>
    </form>
  )
}

export function UnlockForm({
  status,
  onStatus,
  reason
}: {
  status: LockStatus
  onStatus: (s: LockStatus) => void
  reason?: string
}) {
  const [passphrase, setPassphrase] = useState('')
  const { busy, error, run } = useSubmit()
  return (
    <form
      className='ob-wallet-lock'
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void run(async () => {
          const next = await unlockWallet(passphrase)
          setPassphrase('')
          onStatus(next)
        }, t('walletLock.unlockFailed'))
      }}
    >
      <h2>{t('walletLock.lockedTitle')}</h2>
      <p>{reason ?? t('walletLock.unlockDefaultReason')}</p>
      <Passphrase label={t('walletLock.passphraseLabel')} value={passphrase} onChange={setPassphrase} autoFocus />
      {status.retryAfterSecs > 0 && (
        <p className='ob-page-intro'>{t('walletLock.retryWait', { seconds: status.retryAfterSecs })}</p>
      )}
      <FormError message={error} />
      <div className='ob-form-actions'>
        {status.rememberDevice && !servedByHomeNode() && nodeTarget() !== "home" && (
          <button
            className='ob-secondary'
            type='button'
            disabled={busy}
            onClick={() => void run(async () => onStatus(await unlockRemembered()), t('walletLock.deviceUnlockFailed'))}
          >
            {t('walletLock.unlockWithDevice')}
          </button>
        )}
        <button className='ob-primary' disabled={busy || !passphrase}>
          {busy ? t('walletLock.unlocking') : t('walletLock.unlockWallet')}
        </button>
      </div>
    </form>
  )
}

function BackupReminder({ onStatus }: { onStatus: (s: LockStatus) => void }) {
  const [passphrase, setPassphrase] = useState('')
  const [shown, setShown] = useState<{ phrase: string[]; confirmWords: number[] } | null>(null)
  const { busy, error, run } = useSubmit()
  const [localOnly, setLocalOnly] = useState(false)
  if (localOnly) return <div className='ob-wallet-lock'><h2>{t('walletLock.backupLocalTitle')}</h2><p>{t('walletLock.backupLocalBody')}</p></div>
  if (shown)
    return (
      <BackupCheck
        phrase={shown.phrase}
        positions={shown.confirmWords}
        onDone={next => {
          setShown(null)
          if (next) onStatus(next)
        }}
      />
    )
  return (
    <form
      className='ob-wallet-lock'
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void run(async () => {
          try {
            setShown(await revealPhrase(passphrase))
          } catch (err) {
            if (err instanceof Error && err.message.includes("backup phrase is shown only on the node's own machine")) {
              setLocalOnly(true)
              void fetchLock().then(onStatus, () => undefined)
              return
            }
            throw err
          } finally { setPassphrase('') }
        }, t('walletLock.backupShowFailed'))
      }}
    >
      <h2>{t('walletLock.backupTitle')}</h2>
      <p>{t('walletLock.backupBody')}</p>
      <Passphrase label={t('walletLock.passphraseLabel')} value={passphrase} onChange={setPassphrase} />
      <FormError message={error} />
      <div className='ob-form-actions'>
        <button className='ob-secondary' disabled={busy || !passphrase}>
          {t('walletLock.showBackupPhrase')}
        </button>
      </div>
    </form>
  )
}

function LockSettings({ status, onStatus }: { status: LockStatus; onStatus: (s: LockStatus) => void }) {
  const [minutes, setMinutes] = useState(status.autoLockMinutes),
    [remember, setRemember] = useState(status.rememberDevice),
    [passphrase, setPassphrase] = useState('')
  const { busy, error, run } = useSubmit()
  const [min, max] = status.autoLockRange
  const remote = servedByHomeNode() || nodeTarget() === "home"
  const choices = [...new Set([...AUTO_LOCK_CHOICES, status.autoLockMinutes])]
    .filter(m => m >= min && m <= max)
    .sort((a, b) => a - b)
  const changed = minutes !== status.autoLockMinutes || (!remote && remember !== status.rememberDevice)
  return (
    <form
      className='ob-wallet-lock'
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (!changed || !passphrase) return
        void run(async () => {
          onStatus(await updateLockSettings({ passphrase, autoLockMinutes: minutes, ...(!remote ? { rememberDevice: remember } : {}) }))
          setPassphrase('')
        }, t('walletLock.lockSettingsFailed'))
      }}
    >
      <label className='ob-field'>
        <span>{t('walletLock.lockAfter')}</span>
        <select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
          {choices.map(m => (
            <option key={m} value={m}>
              {m === 1 ? t('walletLock.oneMinute') : t('walletLock.minutes', { count: m })}
            </option>
          ))}
        </select>
      </label>
      {status.rememberAvailable && !servedByHomeNode() && nodeTarget() !== "home" && (
        <label className='ob-checkbox'>
          <input type='checkbox' checked={remember} onChange={e => setRemember(e.target.checked)} /> {t('walletLock.rememberDevice')}
        </label>
      )}
      {changed && <Passphrase label={t('walletLock.passphraseLabel')} value={passphrase} onChange={setPassphrase} />}
      <FormError message={error} />
      {changed && passphrase ? (
        <div className='ob-form-actions'>
          <button className='ob-secondary' disabled={busy}>
            {busy ? t('walletLock.saving') : t('walletLock.saveLockSettings')}
          </button>
        </div>
      ) : null}
    </form>
  )
}

/** The lock card on the wallet page. Settings stay collapsed until opened. */
export function WalletLockPanel({
  lock,
  purpose = "wallet",
  onBackupDone
}: {
  lock: LockResource
  purpose?: "wallet" | "moderator"
  onBackupDone?: () => void
}) {
  const status = lock.data
  const [error, setError] = useState('')
  // Kept here, not in SetupWallet: once the wallet is created the node no
  // longer reports `setup`, and the next status poll would unmount the form
  // and lose the phrase before the user could write it down.
  const [backup, setBackup] = useState<NewBackup | null>(null)
  if (backup)
    return (
      <BackupCheck
        phrase={backup.phrase}
        positions={backup.confirmWords}
        onDone={next => {
          setBackup(null)
          lock.update(next ?? backup.lock)
          onBackupDone?.()
        }}
      />
    )
  if (!status) {
    if (lock.error && shopPairingMessage(lock.error)) return null
    return <p role='status'>{lock.error || t('walletLock.checkingLock')}</p>
  }
  if (status.state === 'setup') return <SetupWallet status={status} onCreated={setBackup} />
  if (status.state === 'locked') return <UnlockForm status={status} onStatus={lock.update} reason={purpose === "moderator" ? t('walletLock.moderatorReason') : undefined} />
  const minutesLeft = status.lockInSecs == null ? null : Math.max(1, Math.ceil(status.lockInSecs / 60))
  return (
    <section className='ob-wallet-fund' aria-labelledby='ob-wallet-lock'>
      <div className='ob-section-heading ob-lock-line'>
        <h2 id='ob-wallet-lock'>{purpose === 'moderator' ? t('walletLock.unlockedSigning') : t('walletLock.unlockedViewing')}</h2>
        <button
          className='ob-secondary'
          type='button'
          onClick={() => {
            setError('')
            void lockWallet().then(lock.update, (e: unknown) =>
              setError(e instanceof Error ? e.message : t('walletLock.lockError'))
            )
          }}
        >
          {t('walletLock.lockNow')}
        </button>
      </div>
      <FormError message={error} />
      {!status.backupConfirmed && <BackupReminder onStatus={lock.update} />}
      <details className='ob-lock-details'>
        <summary>{t('walletLock.lockSettings')}</summary>
        <p>
          {minutesLeft == null
            ? t('walletLock.locksAfterPeriod')
            : t('walletLock.locksAfterMinutes', { count: minutesLeft })}
        </p>
        <LockSettings key={`${status.autoLockMinutes}-${status.rememberDevice}`} status={status} onStatus={lock.update} />
      </details>
    </section>
  )
}

export function Dialog({ label, onCancel, children, className = '' }: { label: string; onCancel: () => void; children: ReactNode; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const anchor = useRef<HTMLSpanElement>(null)
  const [host, setHost] = useState<Element | null>(null)
  useLayoutEffect(() => setHost(anchor.current?.closest('.ob-app') ?? portalHost(null)), [])
  useEffect(() => {
    if (!host) return
    const previous = document.activeElement as HTMLElement | null
    const current = dialog.current
    current?.showModal()
    current?.querySelector<HTMLInputElement>('[data-dialog-autofocus]')?.focus({ preventScroll: true })
    return () => {
      current?.close()
      previous?.focus()
    }
  }, [host])
  if (!host) return <span ref={anchor} hidden />
  // Callers render dialogs inside their own forms; the portal keeps the dialog's
  // form out of theirs, and React still bubbles submit along the component tree.
  return createPortal(
    <dialog
      ref={dialog}
      className={`ob-pay-confirm ${className}`}
      aria-label={label}
      onSubmit={e => e.stopPropagation()}
      onCancel={e => {
        e.preventDefault()
        onCancel()
      }}
    >
      {children}
    </dialog>,
    host
  )
}

/** Unlock prompt for a payment started while the wallet is locked. */
export function UnlockDialog({
  status,
  onCancel,
  onUnlocked,
  reason = t('walletLock.unlockToPay')
}: {
  status: LockStatus
  onCancel: () => void
  onUnlocked: (s: LockStatus) => void
  reason?: string
}) {
  return (
    <Dialog label={t('walletLock.unlockWallet')} onCancel={onCancel}>
      {status.state === 'setup' ? (
        <p>{t('walletLock.setPassphraseBeforePaying')}</p>
      ) : (
        <UnlockForm status={status} onStatus={onUnlocked} reason={reason} />
      )}
      <div className='ob-form-actions'>
        <button className='ob-secondary' onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </Dialog>
  )
}

/**
 * Step-up for one payment: the node's quoted terms, exactly as the node will
 * enforce them, and the passphrase. Resolves to a one-time spend ticket.
 */
export function SpendConfirmDialog({
  quote,
  seller,
  onCancel,
  onTicket
}: {
  quote: Quote
  seller: string
  onCancel: () => void
  onTicket: (ticket: Ticket) => void
}) {
  const [passphrase, setPassphrase] = useState('')
  const { busy, error, run } = useSubmit()
  const mainnet = quote.network === 'mainnet'
  return (
    <Dialog label={mainnet ? t('walletLock.sendRealBitcoin') : t('walletLock.confirmPayment')} onCancel={onCancel}>
      <form className='ob-spend-confirm'
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void run(async () => onTicket(await issueTicket(quote.quote, passphrase)), t('walletLock.paymentConfirmFailed'))
        }}
      >
        <h2>{mainnet ? t('walletLock.sendRealBitcoin') : t('walletLock.confirmPayment')}</h2>
        <dl className='ob-spend-terms'>
          <dt>{t('walletLock.pay')}</dt>
          <dd>
            {t('walletLock.satsTo', { sats: formatNumber(quote.amountSats), btc: bitcoinAmount(quote.amountSats), seller })}
          </dd>
          <dt>{t('walletLock.networkFee')}</dt>
          <dd>
            {t('walletLock.atMostFee', { sats: formatNumber(quote.feeCapSats), rate: quote.feeRateSatVb })}
          </dd>
          <dt>{t('walletLock.address')}</dt>
          <dd>
            <CopyAddress value={quote.address} label={t('walletLock.copyPaymentAddress')}/>
          </dd>
          <dt>{t('walletLock.network')}</dt>
          <dd>{mainnet ? t('walletLock.mainnet') : t('walletLock.testnet4')}</dd>
          <dt>{t('walletLock.order')}</dt>
          <dd>
            <code>{quote.orderId}</code>
          </dd>
        </dl>
        <p className='ob-page-intro'>
          {t('walletLock.nodeRefuse', { seconds: quote.expiresInSecs })}
        </p>
        <Passphrase label={t('walletLock.passphraseLabel')} value={passphrase} onChange={setPassphrase} autoFocus />
        <FormError message={error} />
        <div className='ob-form-actions'>
          <button className='ob-secondary' type='button' onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button className='ob-primary' disabled={busy || !passphrase}>
            {busy ? t('walletLock.confirming') : mainnet ? t('walletLock.confirmMainnetPayment') : t('walletLock.confirmPayment')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

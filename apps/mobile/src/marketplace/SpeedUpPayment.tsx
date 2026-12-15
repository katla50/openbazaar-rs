import { useState, type FormEvent } from 'react'
import { t } from '../i18n'
import type { NetworkName } from '../catalog'
import { bumpPayment } from '../nodeWallet'
import { isLocked, type LockStatus } from '../walletLock'
import { UnlockDialog } from './WalletLock'

/** A direct payment's vsize is small; this caps the fee at about this many vbytes. */
const CAP_VBYTES = 300

/** Replace an unconfirmed payment from this node with one at a higher fee. */
export function SpeedUpPayment({
  orderId,
  network,
  lock,
  onLock,
  onDone
}: {
  orderId: string
  network: NetworkName
  lock: LockStatus | null
  onLock: (status: LockStatus) => void
  onDone: () => void
}) {
  const [unlocking, setUnlocking] = useState(false)
  const [rate, setRate] = useState('3')
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const feeRate = Number(rate)
  const maxFeeSats = Math.ceil(feeRate * CAP_VBYTES)
  async function submit(e?: FormEvent) {
    e?.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await bumpPayment(orderId, network, {
        feeRateSatVb: feeRate,
        maxFeeSats,
        passphrase
      })
      setPassphrase('')
      onDone()
    } catch (err) {
      if (isLocked(err) && lock) return setUnlocking(true)
      setError(
        err instanceof Error ? err.message : t('speedUpPayment.failed')
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className='ob-external-payment'>
      <summary>{t('speedUpPayment.title')}</summary>
      <form onSubmit={e => void submit(e)} aria-label={t('speedUpPayment.title')}>
        <p className='ob-page-intro'>
          {t('speedUpPayment.note', { sats: Number.isFinite(maxFeeSats) ? maxFeeSats : 0 })}
        </p>
        <label className='ob-field'>
          <span>{t('speedUpPayment.feeRate')}</span>
          <input
            type='number'
            min={1}
            max={500}
            step='any'
            value={rate}
            onChange={e => setRate(e.target.value)}
            required
          />
        </label>
        <label className='ob-field'>
          <span>{t('walletLock.passphraseLabel')}</span>
          <input
            type='password'
            value={passphrase}
            onChange={e => setPassphrase(e.target.value)}
            autoComplete='current-password'
            required
          />
        </label>
        {error && (
          <p className='ob-form-error' role='alert'>
            {error}
          </p>
        )}
        <button className='ob-primary' disabled={busy || !(feeRate >= 1)}>
          {busy ? t('speedUpPayment.sending') : t('speedUpPayment.raise')}
        </button>
      </form>
      {unlocking && lock && (
        <UnlockDialog
          status={lock}
          reason={t('speedUpPayment.unlockReason')}
          onCancel={() => setUnlocking(false)}
          onUnlocked={status => {
            onLock(status)
            setUnlocking(false)
            if (status.state === 'unlocked') void submit()
          }}
        />
      )}
    </details>
  )
}

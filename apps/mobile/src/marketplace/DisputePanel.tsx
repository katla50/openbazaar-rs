import { useState, type FormEvent } from 'react'
import { formatNumber } from "../format";
import { t } from '../i18n'
import type { EscrowReceipt } from '../catalog'
import {
  disputeFeeText,
  filingFeeNote,
  openDispute,
  payDisputeFee,
  quoteDisputeFee,
  verifiedDenial,
  verifiedRecusal,
  verifiedReceipt,
  type DisputeFee,
  type DisputeFeeQuote
} from '../disputeFee'
import { ORDER_STATUS } from '../orderState'
import { Dialog, FormError, Passphrase, useSubmit } from './WalletLock'

const DISPUTABLE = new Set<string>([ORDER_STATUS.funded, ORDER_STATUS.fundedWithoutRefund])

/** The buyer's side of a dispute: the letter, then the filing fee the moderator asks for. */
export function DisputePanel({ id, status, escrow, onChange }: { id: string; status: string; escrow: EscrowReceipt; onChange: () => void }) {
  const [memo, setMemo] = useState('')
  const [quote, setQuote] = useState<DisputeFeeQuote | null>(null)
  const { busy, error, run } = useSubmit()
  const fee = escrow.disputeFee ?? null
  const disputed = status === ORDER_STATUS.disputed
  if (!disputed && !DISPUTABLE.has(status)) return null
  if (!disputed) {
    const note = filingFeeNote(escrow.feeKind, escrow.moderatorFeeSats)
    return (
      <details className='ob-dispute-panel'>
        <summary>{t('disputePanel.openTitle')}</summary>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await openDispute(id, memo.trim()); onChange() }, t('disputePanel.sendFailed')) }}>
          <p className='ob-page-intro'>{t('disputePanel.intro')}{note && ` ${note}`}</p>
          <label className='ob-field'>{t('disputePanel.whatWentWrong')}<textarea value={memo} maxLength={1000} required onChange={e => setMemo(e.target.value)} placeholder={t('disputePanel.memoPlaceholder')}/></label>
          <FormError message={error}/>
          <div className='ob-form-actions'><button className='ob-primary' disabled={busy || !memo.trim()}>{busy ? t('disputePanel.sending') : t('disputePanel.sendLetter')}</button></div>
        </form>
      </details>
    )
  }
  if (!fee) return escrow.feeKind === 'filing' ? <p className='ob-page-intro' role='status'>{t('disputePanel.sent')}</p> : null
  return (
    <section className='ob-dispute-panel' aria-label={t('disputePanel.feeAria')}>
      <p className='ob-page-intro' role='status'>{disputeFeeText(fee)}</p>
      <FeeProof fee={fee} moderator={escrow.moderator?.id}/>
      {fee.state === 'requested' && !fee.expired && (
        <>
          <FormError message={quote ? '' : error}/>
          <button className='ob-primary' disabled={busy} onClick={() => void run(async () => setQuote(await quoteDisputeFee(id)), t('disputePanel.quoteFailed'))}>
            {busy && !quote ? t('disputePanel.checking') : fee.amountSats != null ? t('disputePanel.payFee', { amount: formatNumber(fee.amountSats) }) : t('disputePanel.payFeeUnknown')}
          </button>
        </>
      )}
      {quote && <FeeConfirmDialog id={id} quote={quote} moderator={escrow.moderator?.name || t('disputePanel.theModerator')} onCancel={() => setQuote(null)} onPaid={() => { setQuote(null); onChange() }}/>}
    </section>
  )
}

function FeeProof({ fee, moderator }: { fee: DisputeFee; moderator?: string }) {
  if (!moderator) return null
  if (fee.receipt) {
    const receipt = verifiedReceipt(fee, moderator)
    return receipt
      ? <p className='ob-page-intro'>{t('disputePanel.receipt', { received: formatNumber(receipt.receivedSats), paid: formatNumber(receipt.paidHeight), due: formatNumber(receipt.dueHeight) })}</p>
      : <p className='ob-form-error' role='alert'>{t('disputePanel.badReceipt')}</p>
  }
  if (fee.denial && !verifiedDenial(fee, moderator, 'buyer')) return <p className='ob-form-error' role='alert'>{t('disputePanel.badDenial')}</p>
  if (fee.recusal && !verifiedRecusal(fee, moderator)) return <p className='ob-form-error' role='alert'>{t('disputePanel.badRecusal')}</p>
  return null
}

function FeeConfirmDialog({ id, quote, moderator, onCancel, onPaid }: { id: string; quote: DisputeFeeQuote; moderator: string; onCancel: () => void; onPaid: () => void }) {
  const [passphrase, setPassphrase] = useState('')
  const { busy, error, run } = useSubmit()
  const title = t('disputePanel.payTitle')
  return (
    <Dialog label={title} onCancel={onCancel}>
      <form className='ob-spend-confirm' onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await payDisputeFee(id, quote.quote, passphrase); onPaid() }, t('disputePanel.payFailed')) }}>
        <h2>{title}</h2>
        <dl className='ob-spend-terms'>
          <dt>{t('walletLock.pay')}</dt>
          <dd><strong>{formatNumber(quote.amountSats)} sats</strong> {t('disputePanel.toModerator', { moderator })}</dd>
          <dt>{t('disputePanel.rail')}</dt>
          <dd>{quote.rail === 'ln' ? 'Lightning' : t('disputePanel.railOnchain')}</dd>
          <dt>{quote.rail === 'ln' ? t('disputePanel.routingFee') : t('walletLock.networkFee')}</dt>
          <dd>{quote.feeSats !== null ? `${formatNumber(quote.feeSats)} sats` : t('disputePanel.atMost', { cap: formatNumber(quote.feeCapSats) })}</dd>
          {quote.totalSats !== null && <><dt>{t('disputePanel.total')}</dt><dd>{formatNumber(quote.totalSats)} sats</dd></>}
        </dl>
        <p className='ob-page-intro'>{t('disputePanel.feeNote', { seconds: quote.expiresInSecs })}</p>
        <Passphrase label={t('walletLock.passphraseLabel')} value={passphrase} onChange={setPassphrase} autoFocus/>
        <FormError message={error}/>
        <div className='ob-form-actions'>
          <button className='ob-secondary' type='button' onClick={onCancel}>{t('common.cancel')}</button>
          <button className='ob-primary' disabled={busy || !passphrase}>{busy ? t('disputePanel.paying') : t('disputePanel.confirmPayment')}</button>
        </div>
      </form>
    </Dialog>
  )
}

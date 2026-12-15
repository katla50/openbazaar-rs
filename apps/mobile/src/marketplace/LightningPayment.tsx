import { useRef, useState, type FormEvent } from 'react'
import { formatNumber } from "../format";
import { t } from '../i18n'
import { orderStatusText } from '../orderStatus'
import { fetchOrder, type BuyerOrder, type CurrencyCode, type RateTable, type SellerOrder } from '../catalog'
import {
  issueLnTicket,
  lnNetworkLabel,
  payLnOrder,
  quoteLnPayment,
  type LnInvoice,
  type LnQuote,
  type LnTicket
} from '../lightning'
import { type LockStatus, isLocked } from '../walletLock'
import { useNodeResource } from '../useNodeResource'
import { CopyPaymentValue, PaymentQr, usePairedNode } from './NodePayments'
import { RailMark } from './RailMark'
import { Dialog, FormError, Passphrase, UnlockDialog, useSubmit } from './WalletLock'

/** Payment of one order on the Lightning rail: the invoice, and paying it from this node. */
export function LightningOrderPayment({ id, initial, invoice, hideStatus = false }: { id: string; initial: BuyerOrder | SellerOrder; invoice: LnInvoice; hideStatus?: boolean }) {
  const { lock } = usePairedNode()
  const resource = useNodeResource(() => fetchOrder(id), 5000, true, o => o.status === 'Paid')
  const order = resource.data ?? initial
  const ln = order.payment?.ln ?? invoice
  const [step, setStep] = useState<{ kind: 'unlock' } | { kind: 'confirm'; quote: LnQuote } | null>(null)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const paid = order.status === 'Paid'
  const expired = ln.expired || ln.expiresAt * 1000 <= Date.now()
  const blocked = paid || expired || ln.local || order.paying || submitting.current
  async function start(status = lock.data) {
    if (blocked) return
    setError('')
    if (status?.state !== 'unlocked') {
      setStep({ kind: 'unlock' })
      return
    }
    submitting.current = true
    try {
      setStep({ kind: 'confirm', quote: await quoteLnPayment(id) })
    } catch (e) {
      if (isLocked(e)) {
        await lock.refresh()
        setStep({ kind: 'unlock' })
      } else setError(e instanceof Error ? e.message : t('lightningPayment.quoteFailed'))
    } finally {
      submitting.current = false
    }
  }
  function unlocked(status: LockStatus) {
    lock.update(status)
    setStep(null)
    if (status.state === 'unlocked') void start(status)
  }
  async function send(ticket: LnTicket) {
    setStep(null)
    submitting.current = true
    setError('')
    try {
      await payLnOrder(id, ticket.ticket, ticket.network === 'bitcoin')
    } catch (e) {
      if (isLocked(e)) void lock.refresh()
      setError(e instanceof Error ? e.message : t('lightningPayment.startFailed'))
    } finally {
      submitting.current = false
      await resource.refresh()
    }
  }
  return (
    <section className='ob-order-payment' aria-label={t('lightningPayment.sectionAria', { seller: order.seller })}>
      <div className='ob-payment-progress' aria-live='polite'>
        {(!hideStatus || order.status !== initial.status) && <strong>{orderStatusText(order.status)}</strong>}
        <span className='ob-rail'><RailMark rail='lightning' size={16} /> {t('lightningPayment.amountOverLightning', { sats: formatNumber(ln.amountSats) })}</span>
        {paid && ln.lspFeeSats != null && ln.local && <span>{t('lightningPayment.lspFee', { sats: formatNumber(ln.lspFeeSats) })}</span>}
      </div>
      {(error || order.payError || resource.error) && <p role='alert' className='ob-form-error'>{error || order.payError || resource.error}</p>}
      {order.paying && <p role='status'>{t('lightningPayment.paying')}</p>}
      {!paid && expired && <p className='ob-form-error' role='alert'>{t('lightningPayment.expired')}</p>}
      {!paid && !expired && (
        <div className='ob-payment-options'>
          {!ln.local && (
            <div className='ob-pay-wallet'>
              <button className='ob-primary' disabled={blocked} onClick={() => void start()}>{t('lightningPayment.payFromNode')}</button>
              <p className='ob-pay-note'>{t('lightningPayment.onlySeller', { seller: order.seller })}</p>
            </div>
          )}
          <div className='ob-wallet-receive'>
            <PaymentQr value={ln.uri} label={t('lightningPayment.qrLabel')} />
            <CopyPaymentValue label={t('lightningPayment.invoiceLabel')} value={ln.invoice} />
          </div>
          <p className='ob-page-intro'>
            {ln.local ? t('lightningPayment.localInvoiceNote') : t('lightningPayment.otherWalletNote')}
            {t('lightningPayment.expiresAt', { time: new Date(ln.expiresAt * 1000).toLocaleTimeString(undefined, { timeStyle: 'short' }) })}
            {ln.jit && ` ${t('lightningPayment.jitNote')}`}
          </p>
        </div>
      )}
      {step?.kind === 'unlock' && lock.data && <UnlockDialog status={lock.data} onCancel={() => setStep(null)} onUnlocked={unlocked} />}
      {step?.kind === 'confirm' && <LnConfirmDialog quote={step.quote} seller={order.seller} onCancel={() => setStep(null)} onTicket={ticket => void send(ticket)} />}
    </section>
  )
}

function LnConfirmDialog({ quote, seller, onCancel, onTicket }: { quote: LnQuote; seller: string; onCancel: () => void; onTicket: (ticket: LnTicket) => void }) {
  const [passphrase, setPassphrase] = useState('')
  const { busy, error, run } = useSubmit()
  const mainnet = quote.network === 'bitcoin'
  const title = mainnet ? t('lightningPayment.confirmMainnetTitle') : t('lightningPayment.confirmTitle')
  return (
    <Dialog label={title} onCancel={onCancel}>
      <form
        className='ob-spend-confirm'
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void run(async () => onTicket(await issueLnTicket(quote.quote, passphrase)), t('walletLock.paymentConfirmFailed'))
        }}
      >
        <h2>{title}</h2>
        <dl className='ob-spend-terms'>
          <dt>{t('walletLock.pay')}</dt>
          <dd><strong>{formatNumber(quote.amountSats)} sats</strong> {t('lightningPayment.toSeller', { seller })}</dd>
          <dt>{t('lightningPayment.routingFee')}</dt>
          <dd>{t('lightningPayment.atMostSats', { sats: formatNumber(quote.feeCapSats) })}</dd>
          <dt>{t('walletLock.network')}</dt>
          <dd>{lnNetworkLabel(quote.network)}</dd>
          <dt>{t('walletLock.order')}</dt>
          <dd><code>{quote.orderId}</code></dd>
        </dl>
        <p className='ob-page-intro'>{t('lightningPayment.confirmNote', { seconds: quote.expiresInSecs })}</p>
        <Passphrase label={t('walletLock.passphraseLabel')} value={passphrase} onChange={setPassphrase} autoFocus />
        <FormError message={error} />
        <div className='ob-form-actions'>
          <button className='ob-secondary' type='button' onClick={onCancel}>{t('common.cancel')}</button>
          <button className='ob-primary' disabled={busy || !passphrase}>{busy ? t('walletLock.confirming') : t('walletLock.confirmPayment')}</button>
        </div>
      </form>
    </Dialog>
  )
}

import { useState } from 'react'
import { formatNumber } from "../format";
import { t } from '../i18n'
import { lnNetworkLabel, type LnNetwork, type LnStatus } from '../lightning'
import { lnAddressProblem, lnInvoiceProblem, payLnInvoice, quoteLnInvoice, quoteLnWithdraw, withdrawLn, type LnInvoiceQuote, type LnWithdrawQuote } from '../lnSend'
import { parseSats } from '../walletSend'
import { CopyAddress } from './CopyAddress'
import { usePairedNode } from './NodePayments'
import { SendDialog, type SendRail } from './SendDialog'

const sats = (value: number) => `${formatNumber(value)} sats`

export function invoiceRail(network: LnNetwork): SendRail<LnInvoiceQuote> {
  return {
    rail: 'lightning',
    title: t('lightningSend.title'),
    network: lnNetworkLabel(network),
    destination: { label: t('lightningSend.invoice'), placeholder: network === 'signet' ? 'lntbs1…' : network === 'bitcoin' ? 'lnbc1…' : 'ln…', multiline: true },
    check: input => lnInvoiceProblem(input.destination, network),
    quote: input => quoteLnInvoice(input.destination),
    review: quote => ({
      rows: [
        [t('walletLock.pay'), <strong>{sats(quote.amountSats)}</strong>],
        [t('lightningSend.description'), quote.description || t('lightningSend.none')],
        [t('lightningSend.payee'), <code title={quote.payee}>{quote.payee.slice(0, 12)}…{quote.payee.slice(-8)}</code>],
        [t('lightningSend.routingFee'), t('lightningSend.atMost', { sats: sats(quote.feeCapSats) })],
        [t('sendRail.total'), t('lightningSend.atMost', { sats: sats(quote.amountSats + quote.feeCapSats) })],
        [t('walletLock.network'), lnNetworkLabel(quote.network)]
      ],
      note: t('lightningSend.irreversible'),
      expiresInSecs: quote.expiresInSecs
    }),
    send: async (quote, passphrase) => {
      const paid = await payLnInvoice(quote.quote, passphrase)
      if (paid.status === 'failed') throw new Error(t('lightningSend.failed'))
      return {
        idLabel: t('lightningSend.paymentHash'),
        id: paid.paymentHash,
        summary: paid.status === 'paid'
          ? t('lightningSend.paid', { sats: sats(paid.amountSats), fee: paid.feeSats ? t('lightningSend.paidWithFee', { sats: sats(paid.feeSats) }) : '' })
          : t('lightningSend.sending', { sats: sats(paid.amountSats) })
      }
    },
    sendLabel: t('lightningSend.payInvoice')
  }
}

export function withdrawRail(network: LnNetwork): SendRail<LnWithdrawQuote> {
  const name = network === 'signet' ? 'Mutinynet' : lnNetworkLabel(network).split(' · ')[0]
  return {
    rail: 'lightning',
    title: t('lightningSend.withdrawTitle'),
    network: lnNetworkLabel(network),
    destination: {
      label: t('lightningSend.recipientOn', { network: name }),
      placeholder: network === 'bitcoin' ? 'bc1q…' : 'tb1q…',
      help: t('lightningSend.withdrawHelp', { network: name, signet: network === 'signet' ? t('lightningSend.signetNoReceive') : '' })
    },
    amount: { label: t('sendRail.amountSats'), unit: 'sats', max: true },
    check: input => lnAddressProblem(input.destination, network)
      ?? (input.max || parseSats(input.amount) ? null : t('sendRail.enterSats')),
    quote: input => quoteLnWithdraw(input.destination, input.max ? undefined : parseSats(input.amount) ?? undefined),
    review: quote => ({
      rows: [
        [t('lightningSend.withdraw'), quote.max ? <><strong>{t('lightningSend.everythingOnChain')}</strong> ({t('lightningSend.now', { sats: sats(quote.amountSats) })})</> : <strong>{sats(quote.amountSats)}</strong>],
        [t('sendRail.to'), <CopyAddress value={quote.address} label={t('sendRail.copyRecipient')}/>],
        [t('walletLock.networkFee'), quote.max ? t('lightningSend.feeFromAmount') : t('lightningSend.feeOnTop')],
        [t('walletLock.network'), lnNetworkLabel(quote.network)]
      ],
      note: t('lightningSend.irreversible'),
      expiresInSecs: quote.expiresInSecs
    }),
    send: async (quote, passphrase) => {
      const sent = await withdrawLn(quote.quote, passphrase)
      return { idLabel: t('sendRail.transactionId'), id: sent.txid, summary: sent.max ? t('lightningSend.withdrewAll') : t('lightningSend.withdrew', { sats: sats(sent.amountSats) }) }
    },
    sendLabel: t('lightningSend.withdraw')
  }
}

/** The Lightning wallet's Pay invoice and Withdraw buttons, and their dialogs. */
export function LightningSendButtons({ ln }: { ln: LnStatus }) {
  const { lock } = usePairedNode()
  const [open, setOpen] = useState<'pay' | 'withdraw' | null>(null)
  const network = ln.network
  if (!network || !ln.enabled) return null
  const close = () => setOpen(null)
  return <>
    <button type='button' className='ob-secondary' disabled={!ln.running || !ln.balances?.lightningSats} onClick={() => setOpen('pay')}>{t('lightningSend.payInvoice')}</button>
    <button type='button' className='ob-secondary' disabled={!ln.running || !ln.balances?.onchainSats} onClick={() => setOpen('withdraw')}>{t('lightningSend.withdraw')}</button>
    {open === 'pay' && <SendDialog config={invoiceRail(network)} lock={lock} onCancel={close} onSent={() => undefined}/>}
    {open === 'withdraw' && <SendDialog config={withdrawRail(network)} lock={lock} onCancel={close} onSent={() => undefined}/>}
  </>
}

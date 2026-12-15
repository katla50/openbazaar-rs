import { useState } from 'react'
import { t } from '../i18n'
import { formatXmr, type XmrNetwork } from '../xmr'
import { parseXmrAmount, quoteXmrSend, sendXmr, xmrAddressProblem, type XmrSendQuote } from '../xmrSend'
import { CopyAddress } from './CopyAddress'
import { usePairedNode } from './NodePayments'
import { SendDialog, type SendRail } from './SendDialog'

const xmr = (piconero: bigint) => `${formatXmr(piconero)} XMR`

export function moneroRail(network: XmrNetwork): SendRail<XmrSendQuote> {
  const mainnet = network === 'mainnet'
  return {
    rail: 'monero',
    title: t('moneroSend.title'),
    network: mainnet ? t('moneroSend.mainnet') : t('sendRail.stagenetNoValue'),
    destination: { label: t('sendRail.recipientAddress'), placeholder: mainnet ? '4… or 8…' : '5… or 7…', multiline: true },
    amount: { label: t('moneroSend.amount'), unit: 'XMR', max: false },
    check: input => xmrAddressProblem(input.destination, network)
      ?? (parseXmrAmount(input.amount) ? null : t('moneroSend.badAmount')),
    quote: input => quoteXmrSend(input.destination, parseXmrAmount(input.amount) ?? 0n),
    review: quote => ({
      rows: [
        [t('common.send'), <strong>{xmr(quote.amount)}</strong>],
        [t('sendRail.to'), <CopyAddress value={quote.address} label={t('sendRail.copyRecipient')}/>],
        [t('walletLock.networkFee'), t('sendRail.feeCap', { fee: xmr(quote.fee), cap: xmr(quote.feeCap) })],
        [t('sendRail.total'), xmr(quote.total)],
        [t('walletLock.network'), mainnet ? t('walletLock.mainnet') : t('sendRail.stagenetNoValue')]
      ],
      note: t('moneroSend.note'),
      expiresInSecs: quote.expiresInSecs
    }),
    send: async (quote, passphrase) => {
      const sent = await sendXmr(quote.quote, passphrase)
      return {
        idLabel: t('sendRail.transactionId'),
        id: sent.txid,
        summary: t('moneroSend.summary', { amount: xmr(sent.amount), fee: xmr(sent.fee) }),
        note: t('moneroSend.balanceNote')
      }
    },
    sendLabel: mainnet ? t('moneroSend.sendReal') : t('moneroSend.sendTest')
  }
}

/** The Monero wallet's Send button and its dialog. */
export function MoneroSendButton({ network, blocked, onSent }: { network: XmrNetwork; blocked: boolean; onSent: () => void }) {
  const { lock } = usePairedNode()
  const [open, setOpen] = useState(false)
  return <>
    <button type='button' className='ob-secondary' disabled={blocked} onClick={() => setOpen(true)}>{t('common.send')}</button>
    {open && <SendDialog config={moneroRail(network)} lock={lock} onCancel={() => setOpen(false)} onSent={onSent}/>}
  </>
}

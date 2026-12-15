import { useState } from 'react'
import { t } from '../i18n'
import { formatZec } from '../zec'
import { parseZecAmount, quoteZecSend, sendZec, zecAddressProblem, type ZecSendQuote } from '../zecSend'
import { CopyAddress } from './CopyAddress'
import { usePairedNode } from './NodePayments'
import { SendDialog, type SendRail } from './SendDialog'

const zec = (zatoshi: bigint) => `${formatZec(zatoshi)} ZEC`

export function zcashRail(): SendRail<ZecSendQuote> {
  return {
    rail: 'zcash',
    title: t('zcashSend.title'),
    network: t('wallet.testnetTest'),
    destination: { label: t('sendRail.recipientAddress'), placeholder: 'utest1…', multiline: true },
    amount: { label: t('nodePayments.amountZec'), unit: 'ZEC', max: false },
    check: input => zecAddressProblem(input.destination, 'testnet')
      ?? (parseZecAmount(input.amount) ? null : t('zcashSend.badAmount')),
    quote: input => quoteZecSend(input.destination, parseZecAmount(input.amount) ?? 0n),
    review: quote => ({
      rows: [
        [t('common.send'), <strong>{zec(quote.amount)}</strong>],
        [t('sendRail.to'), <CopyAddress value={quote.address} label={t('sendRail.copyRecipient')}/>],
        [t('walletLock.networkFee'), t('sendRail.feeCap', { fee: zec(quote.fee), cap: zec(quote.feeCap) })],
        [t('sendRail.total'), zec(quote.total)],
        [t('walletLock.network'), t('wallet.testnetTest')]
      ],
      note: t('zcashSend.note'),
      expiresInSecs: quote.expiresInSecs
    }),
    send: async (quote, passphrase) => {
      const sent = await sendZec(quote.quote, passphrase)
      return {
        idLabel: t('sendRail.transactionId'),
        id: sent.txid,
        summary: t('zcashSend.summary', { amount: zec(sent.amount), fee: zec(sent.fee) }),
        note: t('zcashSend.balanceNote')
      }
    },
    sendLabel: t('zcashSend.sendTest')
  }
}

/** The Zcash wallet's Send button and its dialog. Testnet only. */
export function ZcashSendButton({ blocked, onSent }: { blocked: boolean; onSent: () => void }) {
  const { lock } = usePairedNode()
  const [open, setOpen] = useState(false)
  return <>
    <button type='button' className='ob-secondary' disabled={blocked} onClick={() => setOpen(true)}>{t('common.send')}</button>
    {open && <SendDialog config={zcashRail()} lock={lock} onCancel={() => setOpen(false)} onSent={onSent}/>}
  </>
}

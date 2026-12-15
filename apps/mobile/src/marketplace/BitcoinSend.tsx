import { useState } from 'react'
import { formatNumber } from "../format";
import { t } from '../i18n'
import type { NetworkName } from '../catalog'
import { bitcoinAmount } from '../nodeWallet'
import { bitcoinAddressProblem, parseSats, quoteBitcoinSend, sendBitcoin, type BitcoinSendQuote } from '../walletSend'
import { CopyAddress } from './CopyAddress'
import { usePairedNode } from './NodePayments'
import { SendDialog, type SendRail } from './SendDialog'

const sats = (value: number) => `${formatNumber(value)} sats`

export function bitcoinRail(network: NetworkName): SendRail<BitcoinSendQuote> {
  const mainnet = network === 'mainnet'
  return {
    rail: 'bitcoin',
    title: t('bitcoinSend.title'),
    network: mainnet ? t('sendRail.bitcoinMainnet') : t('sendRail.testnet4NoValue'),
    destination: { label: t('sendRail.recipientAddress'), placeholder: mainnet ? 'bc1q…' : 'tb1q…' },
    amount: { label: t('sendRail.amountSats'), unit: 'sats', max: true },
    linkable: true,
    check: input => bitcoinAddressProblem(input.destination, network)
      ?? (input.max || parseSats(input.amount) ? null : t('sendRail.enterSats')),
    quote: input => quoteBitcoinSend({
      address: input.destination,
      amountSats: input.max ? undefined : parseSats(input.amount) ?? undefined,
      linkCoins: input.linkCoins
    }),
    review: quote => ({
      rows: [
        [t('common.send'), <><strong>{sats(quote.amountSats)}</strong> ({bitcoinAmount(quote.amountSats)} BTC){quote.max ? ` · ${t('bitcoinSend.everything')}` : ''}</>],
        [t('sendRail.to'), <CopyAddress value={quote.address} label={t('sendRail.copyRecipient')}/>],
        [t('walletLock.networkFee'), t('bitcoinSend.feeRow', { fee: sats(quote.feeSats), rate: quote.feeRateSatVb, cap: sats(quote.feeCapSats) })],
        [t('sendRail.total'), sats(quote.totalSats)],
        [t('walletLock.network'), mainnet ? t('walletLock.mainnet') : t('sendRail.testnet4NoValue')]
      ],
      note: mainnet ? t('bitcoinSend.noteMainnet') : t('bitcoinSend.noteTestnet'),
      heldBackSats: quote.heldBackSats,
      expiresInSecs: quote.expiresInSecs
    }),
    send: async (quote, passphrase) => {
      const sent = await sendBitcoin(quote.quote, passphrase)
      return {
        idLabel: t('sendRail.transactionId'),
        id: sent.txid,
        summary: t('bitcoinSend.summary', { amount: sats(sent.amountSats), fee: sats(sent.feeSats) }),
        note: t('bitcoinSend.pendingNote')
      }
    },
    sendLabel: mainnet ? t('bitcoinSend.sendReal') : t('bitcoinSend.sendTest')
  }
}

/** The bitcoin wallet's Send button and its dialog. */
export function BitcoinSendButton() {
  const { wallet, network, lock } = usePairedNode()
  const [open, setOpen] = useState(false)
  const current = wallet.data
  const mismatch = !!current && !!network.data && current.network !== network.data.network
  const empty = !!current && current.balance.spendableSats + current.balance.heldBackSats === 0
  const blocked = !current || mismatch || empty || !!wallet.error || !!network.error
  return <>
    <button type='button' className='ob-secondary' disabled={blocked} title={empty ? t('bitcoinSend.nothing') : undefined} onClick={() => setOpen(true)}>{t('common.send')}</button>
    {open && current && <SendDialog config={bitcoinRail(current.network)} lock={lock} onCancel={() => setOpen(false)} onSent={() => void wallet.refresh()}/>}
  </>
}

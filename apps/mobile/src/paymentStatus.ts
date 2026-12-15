import type { NetworkName } from './catalog'
import { formatNumber } from "./format.ts";
import { t } from './i18n/index.ts'
import { ORDER_STATUS } from './orderState.ts'

// The node does not expose a fee estimate, so the client keeps this much back
// for the network fee before it offers to pay from the node wallet. It covers
// a one-recipient payment of a few inputs at a generous rate for each network.
// The node still builds the transaction and refuses if the real fee does not fit.
export const FEE_RESERVE_SATS: Record<NetworkName, number> = {
  testnet4: 500,
  mainnet: 10_000
}

export type PaymentStatusInput = {
  network: NetworkName
  status: string
  confirmations: number
  /** What the node has seen arrive; above zero means it saw the payment. */
  receivedSats?: number
  requiredConfirmations?: number
  dueSats: number
  sending: boolean
  payTxid?: string | null
  wallet?: { spendableSats: number; totalSats: number; heldBackSats?: number } | null
}

/** Why the node wallet cannot pay yet. `pending` clears once coins confirm. */
export type BalanceNote = { kind: 'pending' | 'short'; message: string }

export type PaymentStatusView = {
  confirmations: string
  progress: string | null
  balance: BalanceNote | null
}

const sats = (value: number) => formatNumber(value)

export function paymentStatusView(input: PaymentStatusInput): PaymentStatusView {
  return {
    confirmations: confirmationsText(input),
    progress: progressText(input),
    balance: balanceNote(input)
  }
}

function confirmationsText({ status, confirmations, requiredConfirmations }: PaymentStatusInput): string {
  if (status === 'Shipped' || status === ORDER_STATUS.completed)
    return confirmations > 0 ? t('paymentStatus.confirmations', { count: confirmations }) : t('paymentStatus.localUnavailable')
  if (status === ORDER_STATUS.paid) return t('paymentStatus.confirmed')
  return requiredConfirmations === undefined
    ? t('paymentStatus.confirmations', { count: confirmations })
    : t('paymentStatus.confirmationsOf', { count: confirmations, required: requiredConfirmations })
}

function progressText({ status, confirmations, receivedSats = 0, requiredConfirmations, sending, payTxid }: PaymentStatusInput): string | null {
  if (status === 'Shipped' || status === ORDER_STATUS.completed) return null
  if (sending) return t('paymentStatus.sending')
  if (status === ORDER_STATUS.paid) return null
  if (status === ORDER_STATUS.paymentSeen) {
    if (requiredConfirmations === undefined) return t('paymentStatus.seenWaiting')
    const left = Math.max(1, requiredConfirmations - confirmations)
    return t('paymentStatus.seenWaitingMore', { count: left })
  }
  if (payTxid && confirmations === 0 && receivedSats === 0) return t('paymentStatus.sentWaiting')
  return null
}

function balanceNote({ network, status, dueSats, wallet }: PaymentStatusInput): BalanceNote | null {
  if (status === ORDER_STATUS.paid || status === 'Shipped' || status === ORDER_STATUS.completed) return null
  if (!wallet || dueSats <= 0) return null
  const reserve = FEE_RESERVE_SATS[network]
  const needed = dueSats + reserve
  if (wallet.spendableSats >= needed) return null
  // Coins from other wallets count only once they confirm; the wallet's own
  // unconfirmed change is already part of the spendable balance, and change
  // held back for privacy will not confirm into it.
  const heldBack = wallet.heldBackSats ?? 0
  const unconfirmed = Math.max(0, wallet.totalSats - wallet.spendableSats - heldBack)
  if (wallet.spendableSats + unconfirmed >= needed)
    return {
      kind: 'pending',
      message: t('paymentStatus.pendingConfirm', { sats: sats(unconfirmed) })
    }
  const waiting = (unconfirmed > 0 ? t('paymentStatus.moreWaiting', { sats: sats(unconfirmed) }) : '')
    + (heldBack > 0 ? t('paymentStatus.heldBack', { sats: sats(heldBack) }) : '')
  return {
    kind: 'short',
    message: t('paymentStatus.short', { spendable: sats(wallet.spendableSats), needed: sats(needed), reserve: sats(reserve), waiting })
  }
}

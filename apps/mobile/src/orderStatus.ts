import { t } from "./i18n/index.ts";

/** The node's order status values, as the display keys they read as. */
const KEYS: Record<string, string> = {
  "Awaiting seller": "orderStatus.awaitingSeller",
  "Awaiting payment": "orderStatus.awaitingPayment",
  "Awaiting funding": "orderStatus.awaitingFunding",
  "Awaiting review": "orderStatus.awaitingReview",
  "Payment seen": "orderStatus.paymentSeen",
  "Paid": "orderStatus.paid",
  "Funded": "orderStatus.funded",
  "Disputed": "orderStatus.disputed",
  "Shipped": "orderStatus.shipped",
  "Delivered": "orderStatus.delivered",
  "Completed": "orderStatus.completed",
  "Declined by the seller": "orderStatus.declinedBySeller",
};

/**
 * The words for a status the node stored. The stored value is data and stays
 * as it is; only what is shown goes through here. An unknown value is shown
 * as it came, so a status a newer node adds is never blank.
 */
export function orderStatusText(status: string): string {
  const key = KEYS[status];
  return key ? t(key) : status;
}

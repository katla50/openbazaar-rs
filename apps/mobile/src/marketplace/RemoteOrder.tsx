import { useState } from "react";
import { t } from "../i18n";
import type { BuyerOrder } from "../catalog";
import { completeOrder, requestReturn, sendOrderMessage, shipReturn } from "../seller";
import { OrderReviewForm } from "./Reviews";
import { TrackingTimeline } from "./TrackingTimeline";
import { MessageThread } from "./MessageThread";
import { ReturnCase } from "./ReturnCase";

/** Delivery and seller replies for an order to a store on another node. */
export function RemoteOrderStatus({ order, onChange }: { order: BuyerOrder; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remote = order.remote;
  if (!remote) return null;
  async function complete() {
    setBusy(true);
    setError("");
    try {
      await completeOrder(order.id);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("remoteOrder.completeFailed"));
    } finally {
      setBusy(false);
    }
  }
  const sent = remote.fulfillment;
  return <div className="ob-remote-order" aria-live="polite">
    {order.status === "Awaiting seller" && <p className="ob-page-intro">{remote.delivered ? t("remoteOrder.waitingTerms", { seller: order.seller }) : remote.error ?? t("remoteOrder.sendingOrder")}</p>}
    {order.status === "Declined by the seller" && <p className="ob-form-error" role="alert">{remote.reason ?? t("nodePayments.declined")} {t("nodePayments.nothingPaid")}</p>}
    {remote.sellerSawPayment && order.status !== "Completed" && <p className="ob-page-intro">{t("remoteOrder.paymentConfirmed")}</p>}
    {remote.oversold && <p className="ob-form-error" role="alert">{t("remoteOrder.oversold", { seller: order.seller })}</p>}
    {sent && <div className="ob-remote-fulfillment">
      <strong>{sent.content ? t("remoteOrder.delivered") : t("remoteOrder.shipped")}</strong>
      {!sent.content && (sent.carrier || sent.tracking) && <TrackingTimeline tracking={remote.tracking} carrier={sent.carrier} trackingNumber={sent.tracking}/>}
      {sent.note && <p>{sent.note}</p>}
      {sent.content && <p className="ob-sale-content">{sent.content}</p>}
    </div>}
    <ReturnCase viewer="buyer" status={order.status} policy={remote.returnPolicy} returnCase={remote.returnCase} allowShipment={!!sent && !sent.content} onRequest={async text => { await requestReturn(order.id, text); onChange(); }} onShip={async shipment => { await shipReturn(order.id, shipment); onChange(); }}/>
    <MessageThread messages={remote.messages} viewer="buyer" otherLabel={order.seller} onSend={async text => { await sendOrderMessage(order.id, text); onChange(); }}/>
    {order.status === "Shipped" && <button className="ob-primary" disabled={busy} onClick={() => void complete()}>{busy ? t("remoteOrder.confirming") : t("remoteOrder.confirmArrived")}</button>}
    {order.status === "Completed" && <p className="ob-page-intro">{t("remoteOrder.completed")}</p>}
    {error && <p className="ob-form-error" role="alert">{error}</p>}
    <OrderReviewForm order={order} onChange={onChange}/>
  </div>;
}

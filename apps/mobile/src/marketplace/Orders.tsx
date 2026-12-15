import { useRef, useState } from "react";
import { t } from "../i18n";
import type { BuyerOrder, CurrencyCode, RateTable } from "../catalog";
import { fetchOrders, onThisComputer, shopPairingMessage } from "../catalog";
import { pairingKind, pairingOrdersText } from "../pairingUi";
import { ordersSettled } from "../orderState";
import { orderTime, sameOrderSnapshot } from "../orderList";
import { orderStatusText } from "../orderStatus";
import { useNodeResource } from "../useNodeResource";
import { Empty, Icon, Money, Payment } from "./Marketplace";
import { PairButton } from "./PairingDialog";
import { PageHeading } from "./PageHeading";
import { RemoteOrderStatus } from "./RemoteOrder";
import { returnStateLabel } from "../returnCase";
import { OrderWorkspace, type OrderWorkspaceState } from "./OrderWorkspace";

function nextStep(order: BuyerOrder): string {
  if (order.remote?.oversold) return t("orders.next.oversold");
  if (order.payError) return t("orders.next.payError");
  if (order.settlement === "escrow") return t("orders.next.escrow");
  if (order.status === "Awaiting payment") return t("orders.next.awaitingPayment");
  if (order.status === "Payment seen") return t("orders.next.paymentSeen");
  if (order.status === "Paid") return t("orders.next.paid");
  if (order.status === "Shipped") return order.remote?.fulfillment?.content ? t("orders.next.shippedDigital") : t("orders.next.shipped");
  if (order.status === "Completed") return t("orders.next.completed");
  if (order.status === "Awaiting seller") return t("orders.next.awaitingSeller");
  return t("orders.next.default");
}

function orderRailLabel(order: BuyerOrder): string | undefined {
  if (order.payment?.ln) return "Lightning";
  if (order.payment?.rail === "xmr") return "Monero";
  if (order.payment?.rail === "zec") return "Zcash";
  if (order.payment || order.settlement === "escrow") return "Bitcoin";
  return undefined;
}

function orderNeedsAttention(order: BuyerOrder): boolean {
  return ["Awaiting payment", "Shipped"].includes(order.status)
    || !!order.payError
    || !!order.remote?.oversold
    || order.remote?.returnCase?.state === "requested";
}

function PaymentRecord({ order }: { order: BuyerOrder }) {
  const settled = ["Paid", "Shipped", "Completed"].includes(order.status);
  // An order opened while awaiting payment stays visible as confirmation arrives.
  const [open, setOpen] = useState(!settled);
  return <details className={settled ? "ob-order-record" : "ob-order-live-payment"} open={!settled || open} onToggle={event => { if (settled) setOpen(event.currentTarget.open); }}><summary hidden={!settled}>{t("orders.paymentRecord")}</summary><Payment receipt={order} hideStatus/></details>;
}

function PurchaseDetail({ order, rates, currency, onChange }: { order: BuyerOrder; rates: RateTable; currency: CurrencyCode; onChange: () => void }) {
  const settled = ["Paid", "Shipped", "Completed"].includes(order.status);
  // Keep payment first when an order is opened while still awaiting payment.
  const [paymentFirst] = useState(!settled);
  const showPayment = !order.remote || !!order.payment;
  const payment = showPayment ? <PaymentRecord order={order}/> : null;
  const date = new Date(orderTime(order.created));
  const rail = orderRailLabel(order);
  const title = order.lines.map(line => line.title).join(", ") || t("orders.titleFallback", { id: order.id.slice(0, 8) });
  const attention = orderNeedsAttention(order);
  return (
    <div className="ob-order-detail-body ob-purchase-detail">
      <header className="ob-order-detail-header">
        <div className="ob-order-detail-title">
          <div className="ob-order-detail-meta">
            <span>#{order.id.slice(0, 8)}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={date.toISOString()}>{date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
            {rail && <><span aria-hidden="true">·</span><span>{rail}</span></>}
            {order.seller && <><span aria-hidden="true">·</span><span>{order.seller}</span></>}
          </div>
          <h1>{title}</h1>
        </div>
        <div className="ob-order-detail-summary-meta">
          <span className={`ob-order-status ${attention ? "is-actionable" : ""}`}>{orderStatusText(order.status)}</span>
          <Money sats={order.totalSats} rates={rates} currency={currency}/>
        </div>
      </header>
      <div className="ob-order-next">
        <h2>{orderStatusText(order.status)}</h2>
        <p>{nextStep(order)}</p>
      </div>
      <div className="ob-order-detail-grid">
        <div className="ob-order-primary">
          {paymentFirst && payment}
          <RemoteOrderStatus order={order} onChange={onChange}/>
          {!paymentFirst && payment}
        </div>
        <aside className="ob-order-facts-panel">
          <h3>{t("orders.summary")}</h3>
          <ul>{order.lines.map((line, index) => <li key={`${line.listingHash}-${index}`}><span>{line.title}{line.variantLabel && <small>{line.variantLabel}</small>}</span><span>× {line.quantity}</span></li>)}</ul>
          <dl>
            <div><dt>{t("orders.items")}</dt><dd><Money sats={order.itemsSats} rates={rates} currency={currency}/></dd></div>
            <div><dt>{t("bag.shipping")}</dt><dd><Money sats={order.shippingSats} rates={rates} currency={currency}/></dd></div>
            <div><dt>{t("bag.total")}</dt><dd><Money sats={order.totalSats} rates={rates} currency={currency}/></dd></div>
          </dl>
          <details className="ob-order-record"><summary>{t("orders.reference")}</summary><code>{order.id}</code></details>
        </aside>
      </div>
    </div>
  );
}

type OrdersProps = {
  rates: RateTable;
  currency: CurrencyCode;
  onBrowse: () => void;
  selectedOrderId?: string | null;
  unreadByOrder?: Record<string, number>;
  onSelectOrder: (id: string) => void;
  onBack: () => void;
};

export function Orders({ rates, currency, onBrowse, selectedOrderId = null, unreadByOrder = {}, onSelectOrder, onBack }: OrdersProps) {
  const resource = useNodeResource(fetchOrders, 12000, true, ordersSettled, sameOrderSnapshot);
  const orders = resource.data ?? [];
  const listState = useRef<OrderWorkspaceState | null>(null);

  if (selectedOrderId) {
    const order = orders.find(item => item.id === selectedOrderId) ?? null;
    return (
      <section className="ob-orders ob-order-center ob-order-detail-page">
        <button type="button" className="ob-back ob-order-back" onClick={onBack}>
          <Icon name="arrow" size={16}/>{t("orders.back")}
        </button>
        {resource.error && (
          shopPairingMessage(resource.error)
            ? <Empty icon="bag" title={t("orders.pairTitle")} text={pairingOrdersText(pairingKind(onThisComputer()))}><PairButton/></Empty>
            : <p className="ob-form-error" role="alert">{resource.error}</p>
        )}
        {resource.loading && !resource.data
          ? <p role="status">{t("orders.loadingOne")}</p>
          : !resource.data
            ? null
            : !order
              ? <Empty icon="bag" title={t("orders.notFoundTitle")} text={t("orders.notFoundText")}><button type="button" className="ob-primary" onClick={onBack}>{t("orders.back")}</button></Empty>
              : <PurchaseDetail key={order.id} order={order} rates={rates} currency={currency} onChange={() => void resource.refresh()}/>}
      </section>
    );
  }

  return (
    <section className="ob-orders ob-order-center">
      <PageHeading title={t("orders.title")} description={t("orders.description")} action={<button aria-label={t("orders.refreshAria")} className="ob-secondary" disabled={resource.loading} onClick={() => void resource.refresh()}>{t("orders.refresh")}</button>}/>
      {resource.error && (shopPairingMessage(resource.error) ? <Empty icon="bag" title={t("orders.pairTitle")} text={pairingOrdersText(pairingKind(onThisComputer()))}><PairButton/></Empty> : <p className="ob-form-error" role="alert">{resource.error}</p>)}
      {resource.loading && !resource.data ? <p role="status">{t("orders.loading")}</p> : !resource.data ? null : !orders.length ? <Empty icon="bag" title={t("orders.noneTitle")} text={t("orders.noneText")}><button className="ob-primary" onClick={onBrowse}>{t("bag.browseProducts")}</button></Empty> : (
        <OrderWorkspace
          rates={rates}
          currency={currency}
          onSelect={onSelectOrder}
          savedStateRef={listState}
          rows={orders.map(order => ({
            id: order.id,
            title: order.lines.map(line => line.title).join(", "),
            subtitle: order.seller,
            created: order.created,
            amount: order.totalSats,
            status: order.status,
            rail: orderRailLabel(order),
            hint: order.remote?.returnCase ? t("orders.hintWithReturn", { step: nextStep(order), state: returnStateLabel(order.remote.returnCase.state) }) : nextStep(order),
            attention: orderNeedsAttention(order),
            closed: ["Completed", "Declined by the seller"].includes(order.status),
            messageCount: order.remote?.messages.length ?? 0,
            unreadMessages: unreadByOrder[order.id] ?? 0,
          }))}
        />
      )}
    </section>
  );
}

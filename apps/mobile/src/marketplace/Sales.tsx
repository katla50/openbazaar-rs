import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import type { CurrencyCode, RateTable } from "../catalog";
import { EXTERNAL_TX_NOTE } from "../nodeWallet";
import { decideReturn, fetchSales, fulfillSale, sendSaleMessage, type Sale } from "../seller";
import { returnStateLabel } from "../returnCase";
import { useNodeResource } from "../useNodeResource";
import { orderTime, sameOrderSnapshot, salesRefreshInterval, type OrderListRow } from "../orderList";
import { orderStatusText } from "../orderStatus";
import { Empty, Icon, Money } from "./Marketplace";
import { OfferInbox } from "./OfferInbox";
import { PageHeading } from "./PageHeading";
import { OrderWorkspace, type OrderWorkspaceState } from "./OrderWorkspace";
import { InfoTip } from "./InfoTip";
import { CopyAddress, CopyButton } from "./CopyAddress";
import { CARRIER_OPTIONS } from "../shipment";
import { TrackingTimeline } from "./TrackingTimeline";
import { MessageThread } from "./MessageThread";
import { ReturnCase } from "./ReturnCase";


/** Sales, polled while the node is a store. Calls `onNew` once for each sale that appears. */
export function useSales(enabled: boolean, onNew: (sale: Sale) => void, viewingSales = true) {
  const resource = useNodeResource(fetchSales, data => salesRefreshInterval(data, viewingSales), enabled, undefined, sameOrderSnapshot);
  const wasViewing = useRef(viewingSales);
  useEffect(() => {
    if (viewingSales && !wasViewing.current) void resource.refresh();
    wasViewing.current = viewingSales;
  }, [viewingSales, resource.refresh]);
  const seen = useRef<Set<string> | null>(null);
  const notify = useRef(onNew);
  notify.current = onNew;
  useEffect(() => {
    const sales = resource.data;
    if (!sales) return;
    if (seen.current) for (const sale of sales) if (!seen.current.has(sale.id)) notify.current(sale);
    seen.current = new Set(sales.map(sale => sale.id));
  }, [resource.data]);
  return resource;
}
export type SalesResource = ReturnType<typeof useSales>;

/** The buyer says it paid, or the chain shows it unconfirmed; not paid until a block. */
function paymentSent(sale: Sale): boolean {
  return sale.status === "Payment seen" || (sale.status === "Awaiting payment" && !!sale.sentTxid);
}

function TxId({ txid }: { txid: string }) {
  return <div className="ob-transaction-value"><code>{txid}</code><div className="ob-transaction-actions"><CopyButton value={txid} label={t("sales.copyTxid")}/><InfoTip label={t("sales.txPrivacy")}>{EXTERNAL_TX_NOTE}</InfoTip></div></div>;
}

function deliverySummary(sale: Sale): string {
  const quantity = sale.lines.reduce((sum, line) => sum + line.quantity, 0);
  const delivery = sale.lines.some(line => line.kind === "physical") ? t("sales.physicalDelivery") : t("bag.digitalDelivery");
  return t("sales.deliverySummary", { count: quantity, delivery });
}

function saleRailLabel(sale: Sale): string | undefined {
  if (sale.zcash) return "Zcash";
  if (sale.address) return "Bitcoin";
  return undefined;
}

type FulfillmentDraft = { carrier: string; tracking: string; note: string; content: string };
type Drafts = Map<string, FulfillmentDraft>;

function FulfillForm({ sale, onDone, drafts }: { sale: Sale; onDone: (sale: Sale) => void; drafts: Drafts }) {
  const digital = sale.lines.some(line => line.kind === "digital");
  const physical = sale.lines.some(line => line.kind === "physical");
  const initial = drafts.get(sale.id);
  const knownCarrier = CARRIER_OPTIONS.some(option => option.value === initial?.carrier);
  const [carrierChoice, setCarrierChoice] = useState(initial?.carrier ? (knownCarrier ? initial.carrier : "Other") : "USPS");
  const [customCarrier, setCustomCarrier] = useState(knownCarrier ? "" : initial?.carrier ?? "");
  const carrier = carrierChoice === "Other" ? customCarrier : carrierChoice;
  const [tracking, setTracking] = useState(initial?.tracking ?? ""), [note, setNote] = useState(initial?.note ?? ""), [content, setContent] = useState(initial?.content ?? "");
  useEffect(() => { drafts.set(sale.id, { carrier, tracking, note, content }); }, [drafts, sale.id, carrier, tracking, note, content]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (digital && !physical && !content.trim()) {
      setError(t("sales.contentNeeded"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated = await fulfillSale(sale.id, { carrier, tracking, note, content });
      drafts.delete(sale.id);
      onDone(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("sales.markFailed"));
    } finally {
      setBusy(false);
    }
  }
  return <form className="ob-fulfill" onSubmit={e => void submit(e)} aria-label={t("sales.markSent")}>
    <h3>{physical ? t("sales.shipOrder") : t("sales.deliverOrder")}</h3>
    <div className="ob-field-grid">
      {physical && <label className="ob-field"><span>{t("sales.carrier")}</span><select value={carrierChoice} onChange={e => setCarrierChoice(e.target.value)}>{CARRIER_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
      {physical && carrierChoice === "Other" && <label className="ob-field"><span>{t("returnCase.carrierName")}</span><input value={customCarrier} maxLength={60} onChange={e => setCustomCarrier(e.target.value)}/></label>}
      {physical && <label className="ob-field"><span>{t("sales.trackingNumber")}</span><input value={tracking} maxLength={100} onChange={e => setTracking(e.target.value)}/></label>}
      {digital && <label className="ob-field ob-field-wide"><span>{t("sales.deliveryForBuyer")}</span><textarea value={content} maxLength={4000} placeholder={t("sales.deliveryPlaceholder")} onChange={e => setContent(e.target.value)}/></label>}
      <label className="ob-field ob-field-wide"><span>{t("sales.noteOptional")}</span><input value={note} maxLength={1000} onChange={e => setNote(e.target.value)}/></label>
    </div>
    {error && <p className="ob-form-error" role="alert">{error}</p>}
    <div className="ob-form-actions"><button className="ob-primary" disabled={busy}>{busy ? t("sales.sending") : physical ? t("sales.markShipped") : t("sales.sendToBuyer")}</button></div>
  </form>;
}

function SaleDetail({ sale, rates, currency, onChange, drafts }: { sale: Sale; rates: RateTable; currency: CurrencyCode; onChange: (sale: Sale) => void; drafts: Drafts }) {
  const physical = sale.lines.some(line => line.kind === "physical");
  const paid = sale.status === "Paid";
  const received = sale.zcash ? `${sale.zcash.receivedZec} / ${sale.zcash.amountZec} ZEC` : t("sales.receivedSats", { received: formatNumber(sale.receivedSats), total: formatNumber(sale.totalSats) });
  const pending = ["Awaiting payment", "Payment seen"].includes(sale.status);
  const title = paid ? physical ? t("sales.readyToShip") : t("sales.readyForDelivery") : sale.status === "Shipped" ? t("sales.awaitingBuyer") : sale.status === "Completed" ? t("sales.complete") : pending ? t("sales.awaitingConfirmedPayment") : orderStatusText(sale.status);
  const description = paid ? t("sales.paidDescription") : sale.status === "Shipped" ? t("sales.shippedDescription") : sale.status === "Completed" ? t("sales.completedDescription") : pending ? t("sales.pendingDescription") : t("sales.defaultDescription");
  const destination = <>{sale.shipTo && <><h3>{t("sales.deliveryAddress")}</h3><p className="ob-sale-address">{sale.shipTo}</p></>}{sale.deliveryNote && <><h3>{t("sales.buyerNote")}</h3><p>{sale.deliveryNote}</p></>}</>;
  const date = new Date(orderTime(sale.created));
  const rail = saleRailLabel(sale);
  const itemHeading = sale.lines.map(line => line.title).join(", ") || t("sales.saleFallback", { id: sale.id.slice(0, 8) });
  const attention = sale.status === "Paid" || sale.returnCase?.state === "requested";
  return (
    <div className="ob-order-detail-body ob-sale-detail">
      <header className="ob-order-detail-header">
        <div className="ob-order-detail-title">
          <div className="ob-order-detail-meta">
            <span>#{sale.id.slice(0, 8)}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={date.toISOString()}>{date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
            {rail && <><span aria-hidden="true">·</span><span>{rail}</span></>}
            <span aria-hidden="true">·</span>
            <span>{deliverySummary(sale)}</span>
          </div>
          <h1>{itemHeading}</h1>
        </div>
        <div className="ob-order-detail-summary-meta">
          <span className={`ob-order-status ${attention ? "is-actionable" : ""}`}>{orderStatusText(sale.status)}</span>
          <Money sats={sale.totalSats} rates={rates} currency={currency}/>
        </div>
      </header>
      <div className="ob-order-next"><h2>{title}</h2><p>{description}</p></div>
      <div className="ob-order-detail-grid">
        <div className="ob-order-primary">
          {paid && (sale.shipTo || sale.deliveryNote) && <section className="ob-sale-delivery-context">{destination}</section>}
          {paid && <FulfillForm sale={sale} onDone={onChange} drafts={drafts}/>}
          {sale.fulfillment && <section className="ob-order-delivery"><h3>{t("sales.deliveryRecord")}</h3>{physical ? <TrackingTimeline tracking={sale.tracking} carrier={sale.fulfillment.carrier} trackingNumber={sale.fulfillment.tracking}/> : <p>{t("sales.deliveredDigitally")}</p>}{sale.fulfillment.note && <p>{sale.fulfillment.note}</p>}{sale.fulfillment.content && <p className="ob-sale-content">{sale.fulfillment.content}</p>}</section>}
          {sale.zcash?.expired ? <p className="ob-form-error" role="alert">{t("sales.zcashExpired")}</p> : pending && !sale.fulfillment && <div className="ob-sale-payment-hold"><strong>{sale.status === "Payment seen" ? t("sales.paymentDetected") : sale.sentTxid ? t("sales.buyerReported") : t("sales.paymentOutstanding")}</strong><p>{paymentSent(sale) ? t("sales.waitForConfirmation") : t("sales.noPaymentYet")}</p></div>}
          <ReturnCase viewer="seller" status={sale.status} policy={sale.returnPolicy} returnCase={sale.returnCase} allowShipment={physical} onDecide={async (decision, text) => { onChange(await decideReturn(sale.id, decision, text)); }}/>
          <MessageThread messages={sale.messages} viewer="seller" otherLabel={t("sales.buyer")} onSend={async text => { onChange(await sendSaleMessage(sale.id, text)); }}/>
          <details className="ob-order-record">
            <summary>{t("sales.paymentRecords")}</summary>
            <dl className="ob-sale-facts">
              <div><dt>{t("sales.received")}</dt><dd>{t("sales.receivedWithConfirmations", { received, count: sale.confirmations })}</dd></div>
              <div><dt>{sale.zcash ? t("sales.zcashAddress") : t("sales.paymentAddress")}</dt><dd><CopyAddress value={sale.zcash?.address ?? sale.address} label={sale.zcash ? t("sales.copyZcash") : t("sales.copyPayment")}/></dd></div>
              {sale.sentTxid && !sale.txids.includes(sale.sentTxid) && <div><dt>{t("sales.buyerReportedTx")}</dt><dd><TxId txid={sale.sentTxid}/></dd></div>}
              {sale.txids.map(txid => <div key={txid}><dt>{t("sales.transaction")}</dt><dd><TxId txid={txid}/></dd></div>)}
            </dl>
          </details>
        </div>
        <aside className="ob-order-facts-panel">
          <h3>{t("orders.summary")}</h3>
          <ul>{sale.lines.map((line, index) => <li key={`${line.listingHash}-${index}`}><span>{line.title}</span><span>× {line.quantity}</span></li>)}</ul>
          <dl><div><dt>{t("orders.items")}</dt><dd><Money sats={sale.itemsSats} rates={rates} currency={currency}/></dd></div><div><dt>{t("bag.shipping")}</dt><dd><Money sats={sale.shippingSats} rates={rates} currency={currency}/></dd></div><div><dt>{t("bag.total")}</dt><dd><Money sats={sale.totalSats} rates={rates} currency={currency}/></dd></div></dl>
          {!paid && (sale.shipTo || sale.deliveryNote) && <details className="ob-order-record"><summary>{t("sales.deliveryDetails")}</summary>{destination}</details>}
          <details className="ob-order-record"><summary>{t("orders.reference")}</summary><code>{sale.id}</code></details>
        </aside>
      </div>
    </div>
  );
}

type SalesProps = {
  sales: SalesResource;
  rates: RateTable;
  currency: CurrencyCode;
  onSeen?: (list: Sale[]) => void;
  selectedSaleId?: string | null;
  unreadBySale?: Record<string, number>;
  onSelectSale: (id: string) => void;
  onBack: () => void;
};

export function Sales({ sales, rates, currency, onSeen, selectedSaleId = null, unreadBySale = {}, onSelectSale, onBack }: SalesProps) {
  const [view, setView] = useState("orders");
  const list = sales.data ?? [];
  const seen = useRef(onSeen);
  seen.current = onSeen;
  useEffect(() => { if (sales.data) seen.current?.(sales.data); }, [sales.data]);
  // Unsent fulfillment details stay in memory while the console is mounted.
  const drafts = useRef<Drafts>(new Map()).current;
  const listState = useRef<OrderWorkspaceState | null>(null);
  const latest = useRef(list);
  latest.current = list;

  if (selectedSaleId) {
    const sale = list.find(item => item.id === selectedSaleId) ?? null;
    return (
      <section className="ob-orders ob-sales ob-order-center ob-order-detail-page">
        <button type="button" className="ob-back ob-order-back" onClick={onBack}>
          <Icon name="arrow" size={16}/>{t("sales.back")}
        </button>
        {sales.error && <p className="ob-form-error" role="alert">{sales.error}</p>}
        {sales.loading && !sales.data
          ? <p role="status">{t("sales.loadingOne")}</p>
          : !sales.data
            ? null
            : !sale
              ? <Empty icon="paper" title={t("sales.notFoundTitle")} text={t("sales.notFoundText")}><button type="button" className="ob-primary" onClick={onBack}>{t("sales.back")}</button></Empty>
              : (
                <SaleDetail
                  key={sale.id}
                  sale={sale}
                  rates={rates}
                  currency={currency}
                  drafts={drafts}
                  onChange={updated => {
                    sales.update(latest.current.map(item => item.id === updated.id ? updated : item));
                    void sales.refresh();
                  }}
                />
              )}
      </section>
    );
  }

  const rows = list.map((sale): OrderListRow => {
    const physical = sale.lines.some(line => line.kind === "physical");
    const confirmed = ["Paid", "Shipped", "Completed"].includes(sale.status);
    return {
      id: sale.id, title: sale.lines.map(line => line.title).join(", "), subtitle: "", amount: sale.totalSats, created: sale.created,
      itemSummary: sale.lines.map(line => `${line.quantity} × ${line.title}`).join(", "), deliveryKind: physical ? "physical" : "digital",
      attention: sale.status === "Paid" || sale.returnCase?.state === "requested", awaitingPayment: ["Awaiting payment", "Payment seen"].includes(sale.status), closed: sale.status === "Completed",
      status: sale.status,
      paymentStatus: confirmed ? t("sales.paymentPaid") : sale.status === "Payment seen" ? t("sales.paymentConfirming") : sale.status === "Awaiting payment" ? (sale.zcash ? Number(sale.zcash.receivedZec) > 0 : sale.receivedSats > 0) ? t("sales.paymentPartial") : sale.sentTxid ? t("sales.paymentReported") : t("sales.paymentUnpaid") : t("sales.paymentReview"),
      fulfillmentStatus: sale.status === "Paid" ? t("sales.fulfillUnfulfilled") : sale.status === "Shipped" ? physical ? t("orderStatus.shipped") : t("sales.fulfillDelivered") : sale.status === "Completed" ? t("orderStatus.completed") : t("sales.fulfillOnHold"),
      hint: [deliverySummary(sale), sale.returnCase ? returnStateLabel(sale.returnCase.state) : ""].filter(Boolean).join(" · "),
      messageCount: sale.messages.length,
      unreadMessages: unreadBySale[sale.id] ?? 0,
    };
  });
  return <section className="ob-orders ob-sales ob-order-center">
    <PageHeading title={t("sales.title")} action={<button aria-label={t("sales.refreshAria")} className="ob-secondary" disabled={sales.loading} onClick={() => void sales.refresh()}>{t("orders.refresh")}</button>}/>
    <nav className="ob-sales-views" aria-label={t("sales.views")}><button aria-current={view === "orders" ? "page" : undefined} onClick={() => setView("orders")}>{t("orders.noun.orders")}</button><button aria-current={view === "offers" ? "page" : undefined} onClick={() => setView("offers")}>{t("sales.offers")}</button></nav>
    {sales.error && <p className="ob-form-error" role="alert">{sales.error}</p>}
    {view === "offers" ? <><h2 className="ob-offers-title">{t("sales.offers")}</h2><OfferInbox showEmpty/></>
      : sales.loading && !sales.data ? <p role="status">{t("sales.loading")}</p>
      : !list.length ? (sales.error ? null : <Empty icon="paper" title={t("sales.noneTitle")} text={t("sales.noneText")}/>)
      : <OrderWorkspace seller rates={rates} currency={currency} rows={rows} onSelect={onSelectSale} savedStateRef={listState}/>}
  </section>;
}

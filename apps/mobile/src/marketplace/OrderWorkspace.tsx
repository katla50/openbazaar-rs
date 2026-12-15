import { useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import type { CurrencyCode, RateTable } from "../catalog";
import { indexOrders, orderPage, orderTime, selectOrders, type OrderFilter, type OrderListRow, type OrderQuery, type OrderSort, type OrderRange } from "../orderList";
import { orderStatusText } from "../orderStatus";
import { Money } from "./Marketplace";
import { SalesLedger } from "./SalesLedger";

export type OrderWorkspaceState = {
  query: OrderQuery;
  page: number;
  size: number;
  focusId: string | null;
};

export function OrderMessageBadge({ count = 0, unread = 0 }: { count?: number; unread?: number }) {
  if (count <= 0 && unread <= 0) return null;
  const hasUnread = unread > 0;
  const label = hasUnread
    ? (unread === 1 ? t("orders.msgNew") : t("orders.msgUnread", { count: unread }))
    : (count === 1 ? t("orders.msgOne") : t("orders.msgCount", { count }));
  const title = hasUnread && count > unread ? t("orders.msgUnreadOf", { unread, count }) : undefined;
  return (
    <span className={`ob-order-msg-badge${hasUnread ? " is-unread" : ""}`} title={title}>
      {hasUnread && <span className="ob-order-msg-dot" aria-hidden="true"/>}
      <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
      <span>{label}</span>
    </span>
  );
}

type Props = { rows: OrderListRow[]; rates: RateTable; currency: CurrencyCode; onSelect: (id: string) => void; seller?: boolean; savedStateRef?: MutableRefObject<OrderWorkspaceState | null> };
export function OrderWorkspace({ rows, rates, currency, onSelect, seller = false, savedStateRef }: Props) {
  const [query, setQuery] = useState<OrderQuery>(() => savedStateRef?.current?.query ?? ({ filter: seller && rows.some(row => row.attention) ? "attention" : "all", search: "", sort: "priority", range: "all", from: "", to: "" }));
  const [page, setPage] = useState(() => savedStateRef?.current?.page ?? 0);
  const [size, setSize] = useState(() => savedStateRef?.current?.size ?? 25);
  const [focusId, setFocusId] = useState<string | null>(() => savedStateRef?.current?.focusId ?? null);
  const top = useRef<HTMLDivElement>(null);
  const queue = useRef<HTMLDivElement>(null);
  const indexed = useMemo(() => indexOrders(rows), [rows]);
  const selected = useMemo(() => selectOrders(indexed, query), [indexed, query]);
  const visible = orderPage(selected.rows, page, size, focusId);
  if (savedStateRef) savedStateRef.current = { query, page: visible.page, size, focusId };
  const noun = seller ? t("orders.noun.sales") : t("orders.noun.orders");
  const one = seller ? t("orders.noun.sale") : t("orders.noun.order");
  const countNoun = selected.rows.length === 1 ? one : noun;
  const invalidDates = query.range === "custom" && query.from && query.to && query.from > query.to;
  const filters: [OrderFilter, string][] = seller ? [["attention", t("orders.filter.toFulfill")], ["awaiting", t("orders.filter.awaitingPayment")], ["progress", t("orders.filter.inProgress")], ["closed", t("orders.filter.closed")], ["all", t("orders.filter.all")]] : [["all", t("orders.filter.all")], ["attention", t("orders.filter.needsAttention")], ["progress", t("orders.filter.inProgress")], ["closed", t("orders.filter.closedBuyer")]];
  useLayoutEffect(() => {
    const group = queue.current;
    if (!seller || !group) return;
    const reveal = () => {
      const active = group.querySelector('button[aria-pressed="true"]');
      if (!active) return;
      const edge = group.getBoundingClientRect(), item = active.getBoundingClientRect();
      if (item.left < edge.left) group.scrollLeft -= edge.left - item.left;
      else if (item.right > edge.right) group.scrollLeft += item.right - edge.right;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(group);
    return () => observer.disconnect();
  }, [seller, query.filter]);
  function startOfList() {
    if (seller) top.current?.closest('.ob-content')?.scrollTo({ top: 0, behavior: 'instant' });
  }
  function changeQuery(change: Partial<OrderQuery>) {
    setQuery(previous => ({ ...previous, ...change }));
    setPage(0);
    setFocusId(null);
    startOfList();
  }
  function changePage(next: number, fromBottom = false) {
    setPage(next);
    setFocusId(null);
    startOfList();
    if (fromBottom) {
      if (!seller) top.current?.scrollIntoView({ block: "start" });
      top.current?.focus({ preventScroll: true });
    }
  }
  function selectRow(id: string) {
    if (savedStateRef) savedStateRef.current = { query, page: visible.page, size, focusId: id };
    onSelect(id);
  }
  function pagination(bottom = false) {
    return <nav className="ob-order-pagination" aria-label={t(bottom ? "orders.paginationBottom" : "orders.pagination", { noun })}>
      <button aria-label={t("common.firstPage")} disabled={visible.page === 0} onClick={() => changePage(0, bottom)}>«</button>
      <button disabled={visible.page === 0} onClick={() => changePage(visible.page - 1, bottom)}>{t("common.previous")}</button>
      <span>{t("common.pageOf", { page: visible.page + 1, pages: formatNumber(visible.pages) })}</span>
      <button disabled={visible.page + 1 >= visible.pages} onClick={() => changePage(visible.page + 1, bottom)}>{t("common.next")}</button>
      <button aria-label={t("common.lastPage")} disabled={visible.page + 1 >= visible.pages} onClick={() => changePage(visible.pages - 1, bottom)}>»</button>
    </nav>;
  }
  return <>
    <div className={seller ? "ob-sales-toolbar" : undefined}>
    <div className="ob-order-controls" ref={top} tabIndex={-1}>
      <div ref={queue} role="group" aria-label={t("orders.filterGroup", { noun })}>{filters.map(([key, label]) => <button key={key} aria-pressed={query.filter === key} onClick={() => changeQuery({ filter: key })}>{label}<span>{formatNumber(selected.counts[key])}</span></button>)}</div>
      <input type="search" aria-label={seller ? t("orders.searchSales") : t("orders.searchOrders")} placeholder={seller ? t("orders.searchSalesPlaceholder") : t("orders.searchOrdersPlaceholder")} value={query.search} onChange={event => changeQuery({ search: event.target.value })}/>
    </div>
    </div>
    <div className="ob-order-refine">
      <label>{t("orders.sortBy")}<select aria-label={t("orders.sort", { noun })} value={query.sort} onChange={event => changeQuery({ sort: event.target.value as OrderSort })}><option value="priority">{t("orders.sortPriority")}</option><option value="newest">{t("orders.sortNewest")}</option><option value="oldest">{t("orders.sortOldest")}</option><option value="highest">{t("orders.sortHighest")}</option><option value="lowest">{t("orders.sortLowest")}</option></select></label>
      <label>{t("orders.rangeLabel")}<select aria-label={t("orders.rangeLabel")} value={query.range} onChange={event => changeQuery({ range: event.target.value as OrderRange })}><option value="all">{t("orders.rangeAll")}</option><option value="7">{t("orders.rangeLast", { days: 7 })}</option><option value="30">{t("orders.rangeLast", { days: 30 })}</option><option value="90">{t("orders.rangeLast", { days: 90 })}</option><option value="custom">{t("orders.rangeCustom")}</option></select></label>
      <label>{t("common.perPage")}<select aria-label={t("orders.perPage")} value={size} onChange={event => { setSize(Number(event.target.value)); setPage(0); setFocusId(null); startOfList(); }}><option value={25}>25</option><option value={50}>50</option></select></label>
      {query.range === "custom" && <><label>{t("orders.rangeFrom")}<input type="date" aria-label={t("orders.rangeFromAria")} value={query.from} onChange={event => changeQuery({ from: event.target.value })}/></label><label>{t("orders.rangeThrough")}<input type="date" aria-label={t("orders.rangeThroughAria")} min={query.from || undefined} value={query.to} onChange={event => changeQuery({ to: event.target.value })}/></label></>}
      {(query.search || query.range !== "all") && <button className="ob-text-link" onClick={() => changeQuery({ search: "", range: "all", from: "", to: "" })}>{t("orders.resetSearch")}</button>}
    </div>
    {invalidDates && <p className="ob-form-error" role="alert">{t("orders.invalidDates")}</p>}
    <div className="ob-order-list-meta">
      <p role="status" aria-live="polite">{selected.rows.length ? t("orders.rangeOf", { from: formatNumber(visible.start + 1), to: formatNumber(Math.min(visible.start + size, selected.rows.length)), total: formatNumber(selected.rows.length), noun: countNoun }) : t("orders.zero", { noun })}</p>
      {selected.rows.length > size && pagination()}
    </div>
    {!selected.rows.length && <div className="ob-order-no-results"><h2>{seller && query.filter === "attention" && !query.search && query.range === "all" ? t("orders.noFulfillTitle") : t("orders.noResultsTitle", { noun })}</h2><p>{seller && query.filter === "attention" && !query.search && query.range === "all" ? t("orders.noFulfillText") : t("orders.noResultsHint")}</p><button className="ob-text-link" onClick={() => changeQuery({ filter: "all", search: "", range: "all", from: "", to: "" })}>{t("orders.clearFilters")}</button></div>}
    {seller ? <SalesLedger rows={visible.rows} rates={rates} currency={currency} onSelect={selectRow}/> : selected.rows.length > 0 ? <>
      <div className="ob-order-ledger">{visible.rows.map(row => <article className={`ob-order-row ${row.attention ? "needs-action" : ""}${row.unreadMessages ? " has-unread" : ""}`} key={row.id}>
        <button type="button" className="ob-order-toggle" aria-label={t("orders.searchRow", { seller: row.subtitle, title: row.title })} onClick={() => selectRow(row.id)}>
          <span className="ob-order-name">
            <span className="ob-order-row-meta">{new Date(orderTime(row.created)).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} · #{row.id.slice(0, 8)}{row.rail ? ` · ${row.rail}` : ""}</span>
            <strong>{row.title}</strong>
            <span className="ob-order-row-sub"><span>{row.subtitle}</span><OrderMessageBadge count={row.messageCount} unread={row.unreadMessages}/></span>
          </span>
          <span className={`ob-order-status ${row.attention ? "is-actionable" : ""}`}>{orderStatusText(row.status)}</span>
          <Money sats={row.amount} rates={rates} currency={currency}/>
          <span className="ob-order-row-open" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m6 3 5 5-5 5"/></svg>
          </span>
        </button>
      </article>)}</div>
    </> : null}
    {selected.rows.length > size && <div className="ob-order-pagination-footer">{pagination(true)}</div>}
  </>;
}

import type { CurrencyCode, RateTable } from '../catalog';
import { t } from '../i18n';
import { orderTime, type OrderListRow } from '../orderList';
import { Money } from './Marketplace';
import { OrderMessageBadge } from './OrderWorkspace';

type Props = {
  rows: OrderListRow[];
  rates: RateTable;
  currency: CurrencyCode;
  onSelect: (id: string) => void;
};

export function SalesLedger({ rows, rates, currency, onSelect }: Props) {
  if (!rows.length) return null;
  return (
    <div className="ob-sales-ledger">
      <table className="ob-sales-table">
        <caption className="ob-sr-only">{t("ledger.caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("ledger.orderItems")}</th>
            <th scope="col">{t("ledger.placed")}</th>
            <th scope="col">{t("ledger.payment")}</th>
            <th scope="col">{t("ledger.fulfillment")}</th>
            <th scope="col">{t("bag.total")}</th>
            <th scope="col"><span className="ob-sr-only">{t("ledger.action")}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const date = new Date(orderTime(row.created));
            const action = row.attention ? (row.deliveryKind === 'digital' ? t("ledger.deliver") : t("ledger.ship")) : t("ledger.view");
            return (
              <tr
                className={`ob-order-row ${row.attention ? 'needs-action' : ''}${row.unreadMessages ? ' has-unread' : ''}`}
                key={row.id}
                onClick={() => onSelect(row.id)}
              >
                <td className="ob-sales-item">
                  <span className="ob-sales-reference">
                    <span>#{row.id.slice(0, 8)}</span>
                    {row.hint && <small>{row.hint}</small>}
                    <OrderMessageBadge count={row.messageCount} unread={row.unreadMessages}/>
                    <time className="ob-sales-compact-date" dateTime={date.toISOString()} title={date.toLocaleDateString()}>
                      {date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' })}
                    </time>
                  </span>
                  <strong title={row.itemSummary ?? row.title}>{row.itemSummary ?? row.title}</strong>
                </td>
                <td className="ob-sales-placed" data-label={t("ledger.placed")}>
                  <time dateTime={date.toISOString()}>{date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
                </td>
                <td className="ob-sales-payment-cell" data-label={t("ledger.payment")}>
                  <span className={`ob-sales-payment ${row.awaitingPayment ? 'is-pending' : ''}`}>{row.paymentStatus}</span>
                </td>
                <td className="ob-sales-state-cell" data-label={t("ledger.fulfillment")}>
                  <span className="ob-sales-compact-payment">
                    <span className="ob-sr-only">{t("ledger.paymentSr")}</span>{row.paymentStatus}
                    <span className="ob-sales-state-separator" aria-hidden="true">·</span>
                  </span>
                  <span className={`ob-order-status ${row.attention ? 'is-actionable' : ''}`}>{row.fulfillmentStatus}</span>
                </td>
                <td className="ob-sales-total" data-label={t("bag.total")}>
                  <Money sats={row.amount} rates={rates} currency={currency}/>
                </td>
                <td className="ob-sales-action">
                  <button
                    type="button"
                    className={row.attention ? 'ob-sales-fulfill' : 'ob-sales-view'}
                    aria-label={t("ledger.actionAria", { action, title: row.title })}
                    onClick={event => { event.stopPropagation(); onSelect(row.id); }}
                  >
                    {action}
                    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

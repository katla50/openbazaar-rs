// Shared Tor Browser order detail view & UI primitives used by both
// TorCheckout (immediately after placing an order) and TorOrders (when
// reopening a saved or restored order).

import { useEffect, useMemo, useState } from "react";
import { formatNumber } from "../format";
import QRCode from "qrcode";
import { t } from "../i18n";
import { orderStatusText } from "../orderStatus";
import type { LightOrderRecord } from "../buyerLight/contracts.ts";
import {
  confirmLightOrderComplete,
  pullLightOrderStatus,
  sendLightOrderMessage,
} from "../buyerLight/client.ts";
import type { BuyerSeed } from "../buyerLight/keys.ts";
import { CopyButton } from "./CopyAddress.tsx";
import { PageHeading } from "./PageHeading.tsx";
import { buildReceiptRestoreUrl } from "./torReceiptLink.ts";

/* ── Shared: status pill metadata ─────────────────────────────── */

export function torStatusMeta(order: LightOrderRecord): { badgeClass: string; label: string } {
  const badgeClass =
    order.status === "Awaiting payment" || order.status === "Awaiting funding" ? "is-waiting" :
    order.status === "Payment seen" ? "is-seen" :
    order.status === "Paid" || order.status === "Funded" ? "is-paid" :
    order.status === "Shipped" ? "is-shipped" :
    order.status === "Completed" ? "is-complete" :
    order.status === "Declined by the seller" || order.status === "Disputed" ? "is-declined" : "";

  const label =
    order.status === "Payment seen"
      ? order.confirmations === 0
        ? t("torOrderDetail.paymentSeenUnconfirmed")
        : t("torOrderDetail.paymentSeenConfirming")
      : order.status === "Funded"
        ? t("torOrderDetail.statusFunded")
        : order.status === "Disputed"
          ? t("torOrderDetail.statusDisputed")
          : orderStatusText(order.status);

  return { badgeClass, label };
}

/* ── Shared: QR code rendered locally (works over Tor) ────────── */

export function TorPaymentQr({ value, label = t("torOrderDetail.bitcoinQrLabel") }: { value: string; label?: string }) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setSrc("");
    setError(false);
    void QRCode.toString(value, {
      type: "svg",
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#ffffff" },
    }).then(
      (svg: string) => {
        if (active) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [value]);

  if (error) return <p className="ob-tor-qr-error" role="alert">{t("torOrderDetail.qrUnavailable")}</p>;
  if (!src) return <p className="ob-meta" role="status">{t("torOrderDetail.qrPreparing")}</p>;
  return (
    <div className="ob-tor-qr-frame">
      <img className="ob-tor-qr-img" width={200} height={200} src={src} alt={label} data-payment-uri={value} />
    </div>
  );
}

/* ── Shared: 3×4 word grid with numbered chips ────────────────── */

export function WordGrid({ words, copyValue }: { words: string[]; copyValue?: string }) {
  return (
    <div className="ob-tor-word-card">
      <div className="ob-tor-word-grid">
        {words.map((w, i) => (
          <span key={i} className="ob-tor-word-chip">
            <span className="ob-tor-word-num">{i + 1}</span>
            <span>{w}</span>
          </span>
        ))}
      </div>
      {copyValue && (
        <div className="ob-tor-word-copy">
          <CopyButton value={copyValue} label={t("torOrderDetail.copyAllWords")} />
        </div>
      )}
    </div>
  );
}

/* ── Shared: monospace code box with inline copy ──────────────── */

export function CodeCopyRow({ value, label }: { value: string; label: string }) {
  return (
    <div className="ob-tor-code-row">
      <code>{value}</code>
      <CopyButton value={value} label={label} />
    </div>
  );
}

/* ── Shared: Order detail & live seller status / chat ─────────── */

export function TorOrderDetail({
  order,
  seed,
  phrase,
  onUpdated,
  onBack,
  backLabel,
}: {
  order: LightOrderRecord;
  seed: BuyerSeed;
  phrase?: string;
  onUpdated: (order: LightOrderRecord) => void;
  onBack: () => void;
  backLabel: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatDraft, setChatDraft] = useState("");

  const receiptLink = useMemo(() => {
    if (!phrase || typeof window === "undefined") return "";
    try {
      return buildReceiptRestoreUrl(window.location.origin, phrase, [order.sellerUrl], [order.checkoutId]);
    } catch {
      return "";
    }
  }, [phrase, order.sellerUrl, order.checkoutId]);

  const pullStatus = async () => {
    setBusy(true);
    setError("");
    try {
      const updated = await pullLightOrderStatus(order, seed);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("torOrderDetail.refreshFailed"));
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    if (!chatDraft.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await sendLightOrderMessage(order, seed, chatDraft);
      setChatDraft("");
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("torOrderDetail.sendFailed"));
    } finally {
      setBusy(false);
    }
  };

  const confirmArrival = async () => {
    setBusy(true);
    setError("");
    try {
      const updated = await confirmLightOrderComplete(order, seed);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("torOrderDetail.confirmFailed"));
    } finally {
      setBusy(false);
    }
  };

  const { badgeClass, label: statusLabel } = torStatusMeta(order);

  return (
    <section className="ob-tor-checkout">
      <button className="ob-back" type="button" onClick={onBack}>
        {backLabel}
      </button>
      <PageHeading
        title={t("torOrderDetail.orderTitle", { title: order.title })}
        description={`${order.sellerName} · #${order.id.slice(0, 8)}`}
      />
      {error && <p className="ob-error" role="alert">{error}</p>}
      {order.declinedReason && <p className="ob-error" role="alert">{order.declinedReason}</p>}

      {/* Status card */}
      <div className="ob-tor-card">
        <div className="ob-tor-status-header">
          <span className={`ob-tor-status-badge ${badgeClass}`}>{statusLabel}</span>
          <strong className="ob-tor-total">{formatNumber(order.totalSats)} sats</strong>
        </div>
        {order.status === "Payment seen" && (
          <p className="ob-meta">
            {order.confirmations === 0
              ? t("torOrderDetail.mempoolWaiting")
              : t("torOrderDetail.confirmingOnChain", { count: order.confirmations })}
          </p>
        )}
        {order.receivedSats > 0 && (
          <p className="ob-meta">
            {t("torOrderDetail.received", { received: formatNumber(order.receivedSats), count: order.confirmations })}
          </p>
        )}
        <div className="ob-tor-status-actions">
          <button className="ob-secondary" type="button" disabled={busy} onClick={() => void pullStatus()}>
            {busy ? t("torOrderDetail.refreshing") : t("torOrderDetail.refreshStatus")}
          </button>
          {order.status === "Shipped" && (
            <button className="ob-primary" type="button" disabled={busy} onClick={() => void confirmArrival()}>
              {t("torOrderDetail.confirmArrival")}
            </button>
          )}
        </div>
      </div>

      {/* Payment card */}
      {order.paymentAddress && order.paymentUri && (
        <div className="ob-tor-card">
          <h3>{t("torOrderDetail.payTitle")}</h3>
          <p className="ob-meta">
            {t("torOrderDetail.sendExactly")}{" "}
            <strong>{formatNumber(order.totalSats)} sats</strong>{" "}
            {t("torOrderDetail.sendToAddress")}
          </p>
          <TorPaymentQr value={order.paymentUri} />
          <CodeCopyRow value={order.paymentAddress} label={t("torOrderDetail.copyAddress")} />
          <CodeCopyRow value={order.paymentUri} label={t("torOrderDetail.copyBip21")} />
        </div>
      )}

      {/* Fulfillment card */}
      {order.fulfillment && (
        <div className="ob-tor-card">
          <h3>{order.fulfillment.content ? t("checkout.digitalDelivery") : t("torOrderDetail.shipment")}</h3>
          {order.fulfillment.carrier && <p><strong>{t("torOrderDetail.carrier")}</strong> {order.fulfillment.carrier}</p>}
          {order.fulfillment.tracking && <p><strong>{t("torOrderDetail.tracking")}</strong> {order.fulfillment.tracking}</p>}
          {order.trackingStatus && <p><strong>{t("torOrderDetail.statusLabel")}</strong> {order.trackingStatus}</p>}
          {order.fulfillment.note && <p>{order.fulfillment.note}</p>}
          {order.fulfillment.content && <pre className="ob-digital-content">{order.fulfillment.content}</pre>}
        </div>
      )}

      {/* Messages card */}
      {order.messages.length > 0 && (
        <div className="ob-tor-card">
          <h3>{t("torOrderDetail.messages")}</h3>
          <div className="ob-tor-messages">
            {order.messages.map((msg) => (
              <div key={msg.id} className={`ob-tor-msg ${msg.from === "buyer" ? "is-mine" : "is-theirs"}`}>
                <strong>{msg.from === "buyer" ? t("torOrderDetail.you") : order.sellerName}</strong>
                <p>{msg.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Chat input card */}
      <div className="ob-tor-card">
        <h3>{t("torOrderDetail.messageSeller")}</h3>
        <div className="ob-tor-chat-input">
          <textarea
            className="ob-textarea"
            value={chatDraft}
            onChange={(e) => setChatDraft(e.target.value)}
            placeholder={t("torOrderDetail.messageSellerPlaceholder")}
            rows={2}
          />
          <button className="ob-primary" type="button" disabled={busy || !chatDraft.trim()} onClick={() => void sendMessage()}>
            {t("torOrderDetail.sendMessage")}
          </button>
        </div>
      </div>

      {/* 1-tap receipt link card */}
      {receiptLink && (
        <div className="ob-tor-card">
          <h3>{t("torOrderDetail.saveReceiptLink")}</h3>
          <p className="ob-meta">{t("torOrderDetail.receiptLinkHelper")}</p>
          <div className="ob-tor-receipt-link-row">
            <CopyButton value={receiptLink} label={t("torOrderDetail.copyReceiptLink")} className="ob-secondary" />
          </div>
        </div>
      )}

      <p className="ob-meta">
        {t("torOrderDetail.footerNote")}
      </p>
    </section>
  );
}

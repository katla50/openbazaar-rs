// Tor Browser direct-pay checkout for buyer-only pull-mode orders.
//
// Runs entirely inside the moderator-served shop page so it must work
// cross-origin: sealed orders go to `POST {vendorUrl}/mail` and status
// pulls go to `POST {vendorUrl}/mail/pull`. The sale_gate on the vendor
// node allows these two routes with CORS.
//
// Key management uses the same deterministic BIP-39 seed derivation as
// the native BuyerLightApp, stored in localStorage via webStore.ts.

import { useEffect, useMemo, useState } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import type { ListingHeader } from "../catalog.ts";
import type { LightOrderRecord } from "../buyerLight/contracts.ts";
import {
  fetchVerifiedStore,
  nextTorCheckoutId,
  submitLightOrder,
  type VerifiedPublicStore,
} from "../buyerLight/client.ts";
import {
  buyerSeedFromPhrase,
  DEFAULT_BUYER_NETWORK,
  generateBuyerPhrase,
  isValidBuyerPhrase,
  normalizeBuyerPhrase,
  type BuyerSeed,
} from "../buyerLight/keys.ts";
import { createWebBuyerStore } from "../buyerLight/webStore.ts";
import { CopyButton } from "./CopyAddress.tsx";
import { PageHeading } from "./PageHeading.tsx";
import { TorOrderDetail, WordGrid } from "./TorOrderDetail.tsx";
import { buildReceiptRestoreUrl } from "./torReceiptLink.ts";

const store = createWebBuyerStore();

type Phase = "seed" | "form" | "placed";

/* ── Root ─────────────────────────────────────────────────────── */

export function TorCheckout({
  listing,
  vendorUrl,
  onBack,
  backLabel,
}: {
  listing: ListingHeader;
  vendorUrl: string;
  onBack: () => void;
  backLabel: string;
}) {
  const [phrase, setPhrase] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [order, setOrder] = useState<LightOrderRecord | null>(null);
  const [phase, setPhase] = useState<Phase>("seed");
  const [verifiedStore, setVerifiedStore] = useState<VerifiedPublicStore | null>(null);
  const [storeError, setStoreError] = useState("");

  useEffect(() => {
    void store.loadPhrase().then((saved) => {
      if (saved && isValidBuyerPhrase(saved)) {
        setPhrase(saved);
        setPhase("form");
      }
      setBooting(false);
    });
    void fetchVerifiedStore(vendorUrl).then(setVerifiedStore).catch((err) => {
      setStoreError(err instanceof Error ? err.message : t("torCheckout.storeVerifyFailed"));
    });
  }, [vendorUrl]);

  const seed = useMemo<BuyerSeed | null>(() => {
    if (!phrase) return null;
    try {
      return buyerSeedFromPhrase(phrase, DEFAULT_BUYER_NETWORK);
    } catch {
      return null;
    }
  }, [phrase]);

  if (booting || (!verifiedStore && !storeError)) {
    return (
      <section className="ob-tor-checkout">
        <p className="ob-meta">{t("torCheckout.loading")}</p>
      </section>
    );
  }

  if (storeError) {
    return (
      <section className="ob-tor-checkout">
        <button className="ob-back" type="button" onClick={onBack}>{backLabel}</button>
        <p className="ob-error">{storeError}</p>
      </section>
    );
  }

  if (phase === "seed" || !seed || !phrase) {
    return (
      <SeedStep
        vendorUrl={vendorUrl}
        onReady={(chosen) => {
          const clean = normalizeBuyerPhrase(chosen);
          void store.savePhrase(clean);
          setPhrase(clean);
          setPhase("form");
        }}
        onBack={onBack}
        backLabel={backLabel}
      />
    );
  }

  if (phase === "placed" && order) {
    return (
      <TorOrderDetail
        order={order}
        seed={seed}
        phrase={phrase}
        onUpdated={(next) => {
          setOrder(next);
          void store.loadOrders().then((all) => {
            void store.saveOrders([next, ...all.filter((o) => o.id !== next.id)]);
          });
        }}
        onBack={onBack}
        backLabel={backLabel}
      />
    );
  }

  return (
    <CheckoutForm
      listing={listing}
      verifiedStore={verifiedStore!}
      seed={seed}
      phrase={phrase}
      onPlaced={(record) => {
        setOrder(record);
        setPhase("placed");
        void store.loadOrders().then((all) => {
          void store.saveOrders([record, ...all.filter((o) => o.id !== record.id)]);
        });
      }}
      onBack={onBack}
      backLabel={backLabel}
    />
  );
}

/* ── Seed step ────────────────────────────────────────────────── */

function SeedStep({
  vendorUrl,
  onReady,
  onBack,
  backLabel,
}: {
  vendorUrl: string;
  onReady: (phrase: string) => void;
  onBack: () => void;
  backLabel: string;
}) {
  const [mode, setMode] = useState<"choose" | "create" | "restore">("choose");
  const [generated, setGenerated] = useState("");
  const [backedUp, setBackedUp] = useState(false);
  const [restoreText, setRestoreText] = useState("");
  const [showRestorePhrase, setShowRestorePhrase] = useState(false);
  const [error, setError] = useState("");

  const receiptLink = useMemo(() => {
    if (!generated || typeof window === "undefined") return "";
    try {
      return buildReceiptRestoreUrl(window.location.origin, generated, [vendorUrl]);
    } catch {
      return "";
    }
  }, [generated, vendorUrl]);

  if (mode === "create") {
    const words = generated.split(" ");
    return (
      <section className="ob-tor-checkout">
        <button className="ob-back" type="button" onClick={() => setMode("choose")}>
          {t("torCheckout.back")}
        </button>
        <PageHeading
          title={t("torCheckout.createTitle")}
          description={t("torCheckout.createDescription")}
        />
        <WordGrid words={words} copyValue={generated} />
        {receiptLink && (
          <div className="ob-tor-card">
            <h3>{t("torCheckout.receiptLinkTitle")}</h3>
            <p className="ob-meta">{t("torCheckout.receiptLinkHelper")}</p>
            <div className="ob-tor-receipt-link-row">
              <CopyButton value={receiptLink} label={t("torCheckout.copyReceiptLink")} className="ob-secondary" />
            </div>
          </div>
        )}
        <form
          className="ob-tor-autofill-form"
          autoComplete="on"
          onSubmit={(e) => {
            e.preventDefault();
            if (!backedUp) return;
            onReady(generated);
          }}
        >
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={t("torCheckout.receiptAutofillName")}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="ob-autofill-username"
          />
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            value={generated}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="ob-autofill-username"
          />
          <label className="ob-tor-checkbox-row">
            <input
              type="checkbox"
              checked={backedUp}
              onChange={() => setBackedUp((v) => !v)}
            />
            <span>{t("torCheckout.savedWordsCheck")}</span>
          </label>
          <button
            className="ob-primary"
            type="submit"
            disabled={!backedUp}
          >
            {t("bag.continue")}
          </button>
          <p className="ob-meta">
            {t("torCheckout.autofillNote")}
          </p>
        </form>
      </section>
    );
  }

  if (mode === "restore") {
    return (
      <section className="ob-tor-checkout">
        <button className="ob-back" type="button" onClick={() => setMode("choose")}>
          {t("torCheckout.back")}
        </button>
        <PageHeading
          title={t("torCheckout.restoreTitle")}
          description={t("torCheckout.restoreDescription")}
        />
        {error && <p className="ob-error" role="alert">{error}</p>}
        <form
          className="ob-tor-autofill-form"
          autoComplete="on"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isValidBuyerPhrase(restoreText)) {
              setError(t("torCheckout.invalidRecoveryPhrase"));
              return;
            }
            setError("");
            onReady(restoreText);
          }}
        >
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={t("torCheckout.receiptAutofillName")}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="ob-autofill-username"
          />
          <label className="ob-tor-compact-field">
            <span>{t("torCheckout.receiptCodeLabel")}</span>
            <div className="ob-tor-secret-row">
              <input
                className="ob-tor-input"
                type={showRestorePhrase ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                value={restoreText}
                onChange={(e) => setRestoreText(e.target.value)}
                placeholder={t("torCheckout.receiptCodePlaceholder")}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
              />
              <button
                className="ob-secondary ob-tor-secret-toggle"
                type="button"
                aria-pressed={showRestorePhrase}
                onClick={() => setShowRestorePhrase((v) => !v)}
              >
                {showRestorePhrase ? t("safety.hide") : t("safety.show")}
              </button>
            </div>
          </label>
          <button
            className="ob-primary"
            type="submit"
            disabled={!restoreText.trim()}
          >
            {t("torCheckout.restoreContinue")}
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="ob-tor-checkout">
      <button className="ob-back" type="button" onClick={onBack}>
        {backLabel}
      </button>
      <PageHeading
        title={t("torCheckout.title")}
        description={t("torCheckout.description")}
      />
      <div className="ob-empty-actions">
        <button
          className="ob-primary"
          onClick={() => {
            setGenerated(generateBuyerPhrase());
            setBackedUp(false);
            setMode("create");
          }}
        >
          {t("torCheckout.createNew")}
        </button>
        <button className="ob-secondary" onClick={() => setMode("restore")}>
          {t("torCheckout.restoreExisting")}
        </button>
      </div>
    </section>
  );
}

/* ── Checkout form ────────────────────────────────────────────── */

function CheckoutForm({
  listing,
  verifiedStore,
  seed,
  phrase,
  onPlaced,
  onBack,
  backLabel,
}: {
  listing: ListingHeader;
  verifiedStore: VerifiedPublicStore;
  seed: BuyerSeed;
  phrase: string;
  onPlaced: (record: LightOrderRecord) => void;
  onBack: () => void;
  backLabel: string;
}) {
  const [quantity, setQuantity] = useState(1);
  const [shipTo, setShipTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const existing = await store.loadOrders();
      const checkoutId = nextTorCheckoutId(existing, listing.storeId);
      const record = await submitLightOrder({
        seed,
        store: verifiedStore,
        listing,
        quantity,
        shipTo,
        settlement: "direct",
        rail: "btc",
        checkoutId,
      });
      onPlaced(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("torCheckout.placeFailed"));
    } finally {
      setBusy(false);
    }
  };

  const words = phrase.split(" ");
  const unitPrice = listing.priceSats;
  const total = unitPrice * quantity;

  return (
    <section className="ob-tor-checkout">
      <button className="ob-back" type="button" onClick={onBack}>
        {backLabel}
      </button>
      <PageHeading title={listing.title} description={`${formatNumber(unitPrice)} sats · ${listing.seller}`} />

      <div className="ob-tor-card">
        <div className="ob-tor-card-header">
          <h3>{t("torCheckout.receiptCodeTitle")}</h3>
          <CopyButton value={phrase} label={t("torCheckout.copyReceiptCode")} />
        </div>
        <p className="ob-meta">
          {t("torCheckout.saveWordsNote")}
        </p>
        <WordGrid words={words} />
      </div>

      <div className="ob-tor-card">
        <h3>{t("nav.orderDetails")}</h3>
        <label className="ob-tor-compact-field">
          <span>{t("bag.quantity")}</span>
          <input
            className="ob-tor-qty"
            type="number"
            min={1}
            max={99}
            value={quantity}
            onChange={(e) => setQuantity(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
          />
        </label>
        <div className="ob-tor-order-summary">
          <span>{listing.title}</span>
          <span>{quantity} × {formatNumber(unitPrice)} sats</span>
          <strong>{t("torCheckout.total", { amount: formatNumber(total) })}</strong>
        </div>
        <label className="ob-tor-compact-field">
          <span>{listing.kind === "physical" ? t("torCheckout.shippingAddress") : t("torCheckout.deliveryNote")}</span>
          <textarea
            className="ob-textarea"
            value={shipTo}
            onChange={(e) => setShipTo(e.target.value)}
            placeholder={
              listing.kind === "physical"
                ? t("torCheckout.shippingPlaceholder")
                : t("torCheckout.deliveryPlaceholder")
            }
            rows={3}
          />
        </label>
      </div>

      {error && <p className="ob-error">{error}</p>}
      <button className="ob-primary" disabled={busy || !shipTo.trim()} onClick={() => void submit()}>
        {busy ? t("torCheckout.placing") : t("torCheckout.placeOrder")}
      </button>
      <p className="ob-meta">
        {t("torCheckout.footerNote")}
      </p>
    </section>
  );
}

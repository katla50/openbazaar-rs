import { useState, type FormEvent } from "react";
import { t } from "../i18n";
import type { ListingHeader } from "../catalog";
import { offerSubmission, submitOffer } from "../offers";
import { formatPrice, type PriceCurrency } from "../seller";
import type { BuyChoice } from "./ListingBuy";

/// One sealed bid for the variant and quantity already chosen on this listing.
export function OfferSheet({ listing, choice }: { listing: ListingHeader; choice: BuyChoice }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const price = listing.price;
  if (!listing.commerce?.acceptsOffers || !price || !listing.listingId) return null;
  const currency = price.currency as PriceCurrency;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    let post;
    try {
      post = offerSubmission({ listingHash: listing.hash, variant: choice.variant, quantity: choice.quantity, amount, currency });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("offerSheet.enterAmount"));
      return;
    }
    setBusy(true);
    try {
      await submitOffer({ listingHash: post.body.listingHash, variant: post.body.variant, quantity: post.body.quantity, amount, currency });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("offerSheet.sendFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (sent) return <p className="ob-shipping-note" role="status">{t("offerSheet.sent")}</p>;
  if (!open) return <button type="button" className="ob-secondary" onClick={() => setOpen(true)}>{t("offerSheet.make")}</button>;
  return <form className="ob-field-grid ob-offer-form" onSubmit={event => void submit(event)} aria-label={t("offerSheet.formAria", { title: listing.title })}>
    <label className="ob-field ob-field-wide"><span>{t("offerSheet.yourPrice", { currency })}</span>
      <input inputMode="decimal" autoComplete="off" value={amount} onChange={event => setAmount(event.target.value)}/>
    </label>
    <p className="ob-shipping-note">{t("offerSheet.listPrice", { price: formatPrice(price.amount, currency), quantity: choice.quantity })}</p>
    {error && <p className="ob-form-error" role="alert">{error}</p>}
    <div className="ob-form-actions">
      <button type="submit" className="ob-primary" disabled={busy}>{busy ? t("offerSheet.sending") : t("offerSheet.sendOffer")}</button>
      <button type="button" className="ob-secondary" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>{t("common.cancel")}</button>
    </div>
  </form>;
}

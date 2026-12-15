import { useState } from "react";
import { t } from "../i18n";
import { formatNumber } from "../format";
import type { CartPackage } from "../cart";
import { satsPerMinor, termsOf } from "../cart";
import type { ListingHeader, RateTable } from "../catalog";
import { basePrice, formatMinor, NO_VARIANT, unitToday } from "../pricing";
import { initialSelection, listingSellable, maxQuantity, selectedVariant, sellable, type Selection } from "../variants";
import { choiceDisplayName } from "../listingFields";
import { placeDisplayName } from "../countries";
import { ListingFacts, PriceTag, QuantityStepper, useListingStyles, VariantPicker } from "./VariantPicker";

export { QuantityStepper };

/** What the buyer picked on a version 7 listing. */
export type BuyChoice = { variant?: string; quantity: number };

function today(): number {
  const now = new Date();
  return now.getUTCFullYear() * 10_000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
}

/// The buyer's variant and quantity on a listing page, and whether that can be bought.
export function useBuyChoice(listing: ListingHeader) {
  const commerce = listing.commerce ?? null;
  const [selection, setSelection] = useState<Selection>(() => (commerce ? initialSelection(commerce) : []));
  const [quantity, setQuantity] = useState(1);
  const variant = commerce ? selectedVariant(commerce, selection) : null;
  const available = !commerce ? listing.stock : variant ? sellable(commerce, variant) : commerce.axes.length ? 0 : listingSellable(commerce, listing.stock);
  const max = commerce ? maxQuantity(commerce, available) : Math.min(listing.stock, 99);
  const choice: BuyChoice = { variant: variant?.id, quantity: max > 0 ? Math.min(Math.max(1, quantity), max) : 0 };
  const select = (next: Selection) => { setSelection(next); setQuantity(1); };
  return { selection, select, quantity: choice.quantity, setQuantity, choice, canBuy: max > 0, max };
}

/// What shipping adds to a physical listing's price, for the line under it.
function shippingNote(listing: ListingHeader): string {
  if (listing.kind === "digital" || !listing.price) return "";
  const services = listing.commerce?.shipping.services ?? [];
  const prices = services.length ? services.map(s => s.price) : [listing.price.shipping];
  const least = Math.min(...prices);
  const amount = formatMinor(least, listing.price.currency);
  if (prices.some(p => p !== least)) return least ? t("listing.shippingFrom", { amount }) : t("listing.freeShippingAvailable");
  return least ? t("listing.shippingAdd", { amount }) : t("listing.freeShipping");
}

/// Price, options and quantity for a version 7 listing. The seller's fiat
/// price leads; the line under it gives the sats it comes to and the shipping.
export function ListingBuyTerms({ listing, buy, rates }: { listing: ListingHeader; buy: ReturnType<typeof useBuyChoice>; rates: RateTable }) {
  const commerce = listing.commerce;
  if (!commerce || !listing.price) return null;
  const variant = buy.choice.variant ?? NO_VARIANT;
  const unit = basePrice(termsOf(listing), variant);
  const sats = Math.round(unitToday(termsOf(listing), variant, today()) * satsPerMinor(listing, rates));
  return <>
    <PriceTag commerce={commerce} price={listing.price} unit={unit} today={today()}/>
    <p className="ob-btc-price">{[sats > 0 && t("listing.aboutSats", { sats: formatNumber(sats) }), shippingNote(listing), t("listing.paidInSats")].filter(Boolean).join(" · ")}</p>
    <VariantPicker commerce={commerce} stock={listing.stock} selection={buy.selection} onSelect={buy.select} quantity={buy.quantity} onQuantity={buy.setQuantity} asOf={0}/>
  </>;
}

export function ListingBuyFacts({ listing }: { listing: ListingHeader }) {
  return listing.commerce && listing.price ? <ListingFacts commerce={listing.commerce} currency={listing.price.currency}/> : null;
}

/// Shipping service and coupon code for one package at checkout.
export function PackageTerms({ pkg, coupon, onService, onCoupon }: { pkg: CartPackage; coupon: string; onService: (index: number) => void; onCoupon: (code: string) => void }) {
  useListingStyles();
  if (!pkg.items.some(i => i.listing.commerce)) return null;
  const currency = pkg.quote?.currency ?? pkg.items[0].listing.price?.currency ?? "USD";
  const pickup = pkg.items.find(i => i.listing.commerce?.shipping.pickup)?.listing.commerce?.shipping.pickup ?? null;
  return <div className="ob-package-terms">
    {pkg.physical && (pkg.services.length > 0 || pickup) && <label className="ob-field">{t("listing.shipping")}
      <select value={pkg.service} onChange={e => onService(Number(e.target.value))}>
        {pkg.services.map((s, i) => <option key={s.name} value={i}>{choiceDisplayName(s.name)} · {t("listing.daysRange", { min: s.daysMin, max: s.daysMax })} · {s.price ? formatMinor(s.price, currency) : t("listing.free")}</option>)}
        {pickup && <option value={-1}>{t("listing.localPickupIn", { place: placeDisplayName(pickup) })}</option>}
      </select>
    </label>}
    {pkg.service === -1 && <p className="ob-pickup-note">{t("listing.pickupNote")}</p>}
    <label className="ob-field">{t("listing.couponOptional")}
      <input value={coupon} maxLength={24} autoCapitalize="characters" onChange={e => onCoupon(e.target.value.toUpperCase())} placeholder="FALL-10"/>
    </label>
    {coupon && <p className="ob-shipping-note">{t("listing.couponNote")}</p>}
    {pkg.quote && <p className="ob-shipping-note">{t("listing.quoteNote", { total: formatMinor(pkg.quote.total, pkg.quote.currency), shipping: pkg.quote.shipping ? formatMinor(pkg.quote.shipping, pkg.quote.currency) : t("listing.free") })}</p>}
    {pkg.problem && <p className="ob-form-error">{pkg.problem}</p>}
  </div>;
}

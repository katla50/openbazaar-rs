import { useState } from "react";
import { t } from "../i18n";
import { placeDisplayName } from "../countries";
import { lookUpDisputeShipment, type DisputeTracking, type LocationVerdict } from "../moderator";
import { CARRIER_OPTIONS } from "../shipment";

// The carriers the node can look up live; "Other" is manual-entry only.
const LOOKUP_CARRIERS = CARRIER_OPTIONS.filter(option => option.value !== "Other");

const failed = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

function when(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const place = (city: string, state: string, country: string) => [city, state, placeDisplayName(country)].filter(Boolean).join(", ");

function verdictLabel(verdict: LocationVerdict): string {
  switch (verdict) {
    case "match": return t("disputeShipment.verdictMatch");
    case "mismatch": return t("disputeShipment.verdictMismatch");
    case "unverifiable": return t("disputeShipment.verdictUnverifiable");
  }
}

function carrierOption(slug: string): string {
  return LOOKUP_CARRIERS.find(option => option.value.toLowerCase() === slug)?.value ?? "USPS";
}

/**
 * This node's own carrier lookup for a disputed shipment. The operator copies
 * the carrier, tracking number, and (from the buyer's letter) the expected
 * ship-to locality out of the memos; the node asks the tracking provider
 * itself over Tor. The answer is evidence the moderator observed first-hand,
 * and it is advisory: no checkpoint shows what the parcel held.
 */
export function DisputeShipment({ id, tracking, onLooked }: { id: string; tracking: DisputeTracking | null; onLooked: () => Promise<void> | void }) {
  const [carrier, setCarrier] = useState(() => (tracking ? carrierOption(tracking.carrier) : "USPS"));
  const [number, setNumber] = useState(tracking?.trackingNumber ?? "");
  const [city, setCity] = useState(tracking?.shipTo?.city ?? "");
  const [state, setState] = useState(tracking?.shipTo?.state ?? "");
  const [country, setCountry] = useState(tracking?.shipTo?.country ?? "");
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const check = tracking?.locationCheck ?? null;
  const events = tracking ? [...tracking.events].reverse() : [];

  async function lookUp() {
    if (looking) return;
    if (!number.trim()) { setError(t("disputeShipment.trackingRequired")); return; }
    if (!city.trim() && (state.trim() || country.trim())) { setError(t("disputeShipment.cityRequired")); return; }
    setLooking(true);
    setError("");
    try {
      await lookUpDisputeShipment(id, {
        carrier,
        trackingNumber: number,
        ...(city.trim() ? { shipTo: { city: city.trim(), state: state.trim(), country: country.trim() } } : {}),
      });
      await onLooked();
    } catch (err) {
      setError(failed(err, t("disputeShipment.lookupFailed")));
    } finally {
      setLooking(false);
    }
  }

  return <section className="ob-case-shipment" aria-label={t("disputeShipment.title")}>
    <header><h3>{t("disputeShipment.title")}</h3><span>{t("disputeShipment.intro")}</span></header>
    <div className="ob-case-shipment-form">
      <label>{t("disputeShipment.carrier")}<select value={carrier} onChange={event => setCarrier(event.target.value)}>{LOOKUP_CARRIERS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label>{t("disputeShipment.trackingNumber")}<input value={number} onChange={event => setNumber(event.target.value)} placeholder={t("disputeShipment.trackingPlaceholder")} autoComplete="off"/></label>
      <label>{t("disputeShipment.city")}<input value={city} onChange={event => setCity(event.target.value)} placeholder={t("disputeShipment.cityPlaceholder")} autoComplete="off"/></label>
      <label>{t("disputeShipment.state")}<input value={state} onChange={event => setState(event.target.value)} placeholder={t("disputeShipment.optional")} autoComplete="off"/></label>
      <label>{t("disputeShipment.country")}<input value={country} onChange={event => setCountry(event.target.value)} placeholder={t("disputeShipment.optional")} autoComplete="off"/></label>
      <button className="ob-secondary" disabled={looking} onClick={() => void lookUp()}>{looking ? t("disputeShipment.looking") : tracking ? t("disputeShipment.lookAgain") : t("disputeShipment.lookUp")}</button>
    </div>
    {error && <p className="ob-form-error" role="alert">{error}</p>}
    {tracking && <div className="ob-case-shipment-result">
      <p><strong>{tracking.label}</strong>{tracking.deliveredAt ? ` · ${when(tracking.deliveredAt)}` : ""} · {tracking.carrier.toUpperCase()} {tracking.trackingNumber}</p>
      {check && <p className={`ob-shipment-verdict is-${check.verdict}`}>
        <strong>{verdictLabel(check.verdict)}.</strong> {check.reason}
        {check.verdict !== "unverifiable" && tracking.shipTo && <> {t("disputeShipment.expected", { expected: place(tracking.shipTo.city, tracking.shipTo.state, tracking.shipTo.country), delivered: place(check.deliveredCity, check.deliveredState, check.deliveredCountry) || t("disputeShipment.noPlace") })}</>}
      </p>}
      {events.length > 0 && <ol className="ob-tracking-events">
        {events.map((event, index) => <li key={`${event.at}-${event.status}-${index}`}>
          <span className="ob-tracking-dot" aria-hidden="true"/>
          <div><strong>{event.label}</strong><span>{when(event.at)}{place(event.city, event.state, event.country) ? ` · ${place(event.city, event.state, event.country)}` : ""}</span></div>
        </li>)}
      </ol>}
    </div>}
    <p className="ob-case-shipment-note">{t("disputeShipment.privacyNote")}</p>
  </section>;
}

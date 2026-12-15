import { useState } from "react";
import { t } from "../i18n";
import { formatCurrency, formatNumber } from "../format";
import { placeDisplayName } from "../countries";
import type { CurrencyCode, ListingHeader, RateTable } from "../catalog";
import { purchaseTerms, type AvailabilityDraft } from "../commerceDraft";
import { inventoryCount } from "../inventoryCount";
import { bulkEditListings, deleteDraft, deleteListing, fetchDrafts, fetchOwnListings, formatPrice, type SavedDraft, type SellerProfile } from "../seller";
import { useNodeResource } from "../useNodeResource";
import { ListingEditor } from "./ListingEditor";
import { Empty } from "./Marketplace";
import { PageHeading } from "./PageHeading";
import { MediaImage, useLockedAction } from "./SellerKit";
import { categoryDisplayName, categoryLabel } from "../listingFields";
import { merchantBulkPrice } from "../bulkEdit";

/** Fiat estimate of a sat price, hidden when it repeats the currency the seller already set. */
function displayEstimate(sats: number, rates: RateTable, currency: CurrencyCode, priceCurrency: string | undefined) {
  if (priceCurrency && priceCurrency !== "SAT" && priceCurrency === currency) return null;
  const rate = rates[currency];
  if (!rate) return null;
  return formatCurrency((sats / 1e8) * rate, currency);
}

/** The seller's own listings: add, edit, and remove. Each change is signed by the node. */
export function StoreListings({ profile, rates, currency, startNew = false, onChanged, onOpenSettings }: { profile: SellerProfile; rates: RateTable; currency: CurrencyCode; startNew?: boolean; onChanged: (message: string) => void; onOpenSettings: () => void }) {
  const resource = useNodeResource(() => fetchOwnListings(profile.storeKey), 0);
  const drafts = useNodeResource(() => fetchDrafts(), 0);
  const [editing, setEditing] = useState<ListingHeader | "new" | SavedDraft | null>(startNew && profile.setUp ? "new" : null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<"price" | "availability">("price");
  const [bulkPrice, setBulkPrice] = useState("");
  const [bulkAvailability, setBulkAvailability] = useState<AvailabilityDraft>({ kind: "in-stock", shipsOn: "", days: "" });
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const { run, dialog } = useLockedAction(setError);
  const listings = resource.data ?? [];
  const selectedCurrencies = listings.filter(listing => selected.includes(listing.listingId ?? "")).map(listing => listing.price?.currency ?? "SAT");
  const priceCurrency = new Set(selectedCurrencies).size === 1 ? selectedCurrencies[0] : null;
  const search = query.trim().toLocaleLowerCase();
  const visible = listings.filter(listing => {
    const matches = !search || [listing.title, listing.category, ...(listing.commerce?.variants.map(variant => variant.sku) ?? [])].some(value => value.toLocaleLowerCase().includes(search));
    return matches && (stockFilter === "all" || (stockFilter === "available" ? listing.stock > 0 : stockFilter === "low" ? listing.stock > 0 && listing.stock <= 5 : listing.stock === 0));
  });
  async function changed(message: string) {
    setEditing(null);
    await resource.refresh();
    await drafts.refresh();
    onChanged(message);
  }
  function toggle(id: string) {
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }
  async function applyBulk() {
    const ids = selected.filter(id => listings.some(listing => listing.listingId === id));
    if (!ids.length) return;
    let change: Parameters<typeof bulkEditListings>[1];
    if (bulk === "price") {
      const priced = merchantBulkPrice(bulkPrice, selectedCurrencies);
      if (typeof priced === "string") {
        setError(priced);
        return;
      }
      change = priced;
    } else {
      const terms = purchaseTerms("1", bulkAvailability);
      if (typeof terms === "string") {
        setError(terms);
        return;
      }
      change = { availability: terms.availability };
    }
    setError("");
    await run(async () => {
      await bulkEditListings(ids, change);
      setSelected([]);
      await changed(t("listings.updated"));
    });
  }
  async function remove(listing: ListingHeader) {
    if (!listing.listingId) return;
    const id = listing.listingId;
    setError("");
    await run(async () => {
      await deleteListing(id);
      setConfirm(null);
      await changed(t("listings.removed"));
    });
  }
  async function removeDraft(draft: SavedDraft) {
    setError("");
    await run(async () => {
      await deleteDraft(draft.draftId);
      setConfirm(null);
      await changed(t("listings.draftRemoved"));
    });
  }
  const savedDraft = editing && editing !== "new" && "draftId" in editing ? editing : null;
  const published = editing && editing !== "new" && !("draftId" in editing) ? editing : null;
  if (editing) return <section className="ob-store-listings">
    <PageHeading title={editing === "new" ? t("listings.new") : savedDraft ? t("listings.draftTitle", { title: savedDraft.listing.title || t("listings.listingFallback") }) : t("listings.editTitle", { title: published?.title ?? t("listings.listingFallback") })} description={t("listings.editorDescription")}/>
    <ListingEditor listing={published} savedDraft={savedDraft} rates={rates} onSaved={message => void changed(message)} onCancel={() => setEditing(null)}/>
  </section>;
  return <section className="ob-store-listings">
    <PageHeading title={t("listings.title")} description={profile.setUp ? t("listings.descriptionOn", { store: profile.name }) : t("listings.descriptionOff")} action={profile.setUp ? <button className="ob-primary" onClick={() => setEditing("new")}>{t("listings.new")}</button> : <button className="ob-primary" onClick={onOpenSettings}>{t("listings.goToSettings")}</button>}/>
    {listings.length > 0 && <div className="ob-inventory-toolbar">
      <label className="ob-field"><span>{t("listings.search")}</span><input type="search" value={query} placeholder={t("listings.searchPlaceholder")} onChange={event => setQuery(event.target.value)}/></label>
      <label className="ob-field"><span>{t("listings.stock")}</span><select value={stockFilter} onChange={event => setStockFilter(event.target.value)}><option value="all">{t("listings.filterAll")}</option><option value="available">{t("listings.inStock")}</option><option value="low">{t("listings.filterLow")}</option><option value="empty">{t("listings.outOfStock")}</option></select></label>
      <p role="status">{inventoryCount(listings.length, visible.length, (drafts.data ?? []).length)}</p>
    </div>}
    {(error || resource.error) && <p className="ob-form-error" role="alert">{error || resource.error}</p>}
    {selected.length > 0 && <div className="ob-bulk-bar" role="group" aria-label={t("listings.bulkGroup")}>
      <p className="ob-bulk-count">{t("listings.selected", { count: selected.length })} <button className="ob-text-link" onClick={() => setSelected([])}>{t("listings.clear")}</button></p>
      <label className="ob-field"><span>{t("listings.change")}</span><select value={bulk} onChange={e => setBulk(e.target.value as "price" | "availability")}><option value="price">{t("listings.changePrice")}</option><option value="availability">{t("listings.changeAvailability")}</option></select></label>
      {bulk === "price" ? <label className="ob-field"><span>{priceCurrency ? t("listings.priceWithUnit", { unit: priceCurrency === "SAT" ? t("listings.satsUnit") : priceCurrency }) : t("listings.changePrice")}</span><input inputMode="decimal" value={bulkPrice} disabled={!priceCurrency} placeholder={priceCurrency === "SAT" || priceCurrency === "JPY" ? "25000" : "25.00"} onChange={e => setBulkPrice(e.target.value)}/>{!priceCurrency && <small className="ob-field-hint">{t("listings.oneCurrencyHint")}</small>}</label> : <>
        <label className="ob-field"><span>{t("listings.availability")}</span><select value={bulkAvailability.kind} onChange={e => setBulkAvailability({ ...bulkAvailability, kind: e.target.value })}><option value="in-stock">{t("listings.inStock")}</option><option value="pre-order">{t("listings.preOrder")}</option><option value="made-to-order">{t("listings.madeToOrder")}</option><option value="away">{t("listings.away")}</option></select></label>
        {bulkAvailability.kind === "pre-order" && <label className="ob-field"><span>{t("listings.shipsOn")}</span><input type="date" value={bulkAvailability.shipsOn} onChange={e => setBulkAvailability({ ...bulkAvailability, shipsOn: e.target.value })}/></label>}
        {bulkAvailability.kind === "made-to-order" && <label className="ob-field"><span>{t("listings.readyInDays")}</span><input inputMode="numeric" value={bulkAvailability.days} placeholder="14" onChange={e => setBulkAvailability({ ...bulkAvailability, days: e.target.value })}/></label>}
      </>}
      <button className="ob-secondary" onClick={() => void applyBulk()}>{t("listings.apply")}</button>
    </div>}
    {resource.loading ? <p role="status">{t("listings.loading")}</p> : !profile.setUp ? <Empty icon="bag" title={t("listings.openStoreTitle")} text={t("listings.openStoreText")}><button className="ob-primary" onClick={onOpenSettings}>{t("listings.goToSettings")}</button></Empty> : !listings.length ? <Empty icon="bag" title={t("catalog.noListingsTitle")} text={t("listings.noneText")}/> : !visible.length ? <p className="ob-shipping-note">{t("listings.noMatch")} <button className="ob-text-link" onClick={() => { setQuery(""); setStockFilter("all"); }}>{t("directory.clearFilters")}</button></p> : <ul className="ob-own-listings">{visible.map(listing => {
      const estimate = displayEstimate(listing.priceSats, rates, currency, listing.price?.currency);
      const stock = listing.stock > 0 ? t("listings.inStockCount", { count: listing.stock }) : t("listings.outOfStock");
      return <li key={listing.hash} className={`ob-own-listing${listing.listingId ? " is-selectable" : ""}`}>
      {listing.listingId ? <label className="ob-default-address"><input type="checkbox" checked={selected.includes(listing.listingId)} onChange={() => toggle(listing.listingId!)} aria-label={t("listings.selectAria", { title: listing.title })}/></label> : null}
      <span className="ob-own-listing-image">{listing.images[0] ? <MediaImage hash={listing.images[0]} alt={listing.title}/> : <span aria-hidden="true">{listing.title.charAt(0)}</span>}</span>
      <span className="ob-own-listing-copy">
        <strong>{listing.title}</strong>
        <span className="ob-own-listing-meta">
          <span>{categoryDisplayName(categoryLabel(listing))}</span>
          {listing.kind === "digital" ? <span>{t("listings.digital")}</span> : listing.shipFrom ? <span className="ob-own-listing-from">{t("listings.shipsFrom", { place: placeDisplayName(listing.shipFrom) })}</span> : null}
          <span className="ob-own-listing-stock">{stock}</span>
          {listing.contentRating !== "general" ? <span>{listing.contentRating}</span> : null}
        </span>
      </span>
      <span className="ob-own-listing-price">
        <span className="ob-own-listing-sats">{formatNumber(listing.priceSats)} <small>{t("listings.satsUnit")}</small></span>
        {listing.price && listing.price.currency !== "SAT" ? <span className="ob-own-listing-ask">{formatPrice(listing.price.amount, listing.price.currency)}</span> : null}
        {estimate ? <span className="ob-own-listing-estimate">≈ {estimate}</span> : null}
      </span>
      <span className="ob-own-listing-actions">
        {confirm === listing.hash ? <>
          <button className="ob-secondary" onClick={() => setConfirm(null)}>{t("listings.keep")}</button>
          <button className="ob-danger" onClick={() => void remove(listing)}>{t("listings.removeListing")}</button>
        </> : <>
          <button className="ob-secondary" onClick={() => setEditing(listing)} aria-label={t("listings.editAria", { title: listing.title })}>{t("listings.edit")}</button>
          <button className="ob-secondary" onClick={() => setConfirm(listing.hash)} aria-label={t("listings.removeAria", { title: listing.title })}>{t("bag.remove")}</button>
        </>}
      </span>
    </li>;
    })}</ul>}
    {(drafts.data ?? []).length > 0 && <ul className="ob-own-listings">{(drafts.data ?? []).map(draft => {
      const title = draft.listing.title || t("listings.untitledDraft");
      return <li key={draft.draftId} className="ob-own-listing is-draft">
      <span className="ob-own-listing-image">{draft.listing.images[0] ? <MediaImage hash={draft.listing.images[0]} alt={title}/> : <span aria-hidden="true">{title.charAt(0)}</span>}</span>
      <span className="ob-own-listing-copy">
        <strong>{title}</strong>
        <span className="ob-own-listing-status">{t("listings.draftStatus")}</span>
      </span>
      <span className="ob-own-listing-actions">
        {confirm === draft.draftId ? <>
          <button className="ob-secondary" onClick={() => setConfirm(null)}>{t("listings.keep")}</button>
          <button className="ob-danger" onClick={() => void removeDraft(draft)}>{t("listings.removeDraft")}</button>
        </> : <>
          <button className="ob-secondary" onClick={() => setEditing(draft)} aria-label={t("listings.editDraftAria", { title: draft.listing.title || t("listings.listingFallback") })}>{t("listings.editDraft")}</button>
          <button className="ob-secondary" onClick={() => setConfirm(draft.draftId)} aria-label={t("listings.removeDraftAria", { title: draft.listing.title || t("listings.listingFallback") })}>{t("bag.remove")}</button>
        </>}
      </span>
    </li>;
    })}</ul>}
    {dialog}
  </section>;
}

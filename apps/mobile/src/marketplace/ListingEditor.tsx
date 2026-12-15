import { useEffect, useState, type FormEvent } from "react";
import { t } from "../i18n";
import { formatNumber } from "../format";
import type { CurrencyCode, ListingHeader, RateTable } from "../catalog";
import type { Commerce } from "../commerce";
import { CONTENT_TAGS, MAX_LISTING_IMAGES, PRICE_CURRENCIES, deleteDraft, draftOf, formatPrice, fromMinorUnits, saveDraft, saveListing, toMinorUnits, type ListingDraft, type PriceCurrency, type SavedDraft } from "../seller";
import { ImageUpload, MediaImage, useLockedAction } from "./SellerKit";
import { TAXONOMY, axesProblem, compareAtText, emptyCommerce, listingFacts, packageFieldsOf, priceTerms, purchaseFields, purchaseTerms, returnsDraft, rowsOf, saleFieldsOf, scheduledSale, shippingTerms, specificRows, tierRows, volumeTiers, withPackage, withVariantWeights, type AvailabilityDraft, type ReturnsDraft, type SpecificRow, type TierRow } from "../commerceDraft";
import { draftListingId } from "../listingDraft";
import { categoryDisplayName, categoryFieldsOf, filledSpecifics, filledTiers, signedCategory } from "../listingFields";
import { movePhoto } from "../photoOrder";
import { ItemDetails, OptionFields, ReturnsFields, ShippingServices, type PackageFields } from "./CommerceFields";
import { CountrySelect, Field, Reveal, WholeNumber, type Problem } from "./EditorFields";
import { Dialog } from "./WalletLock";

type Form = Omit<ListingDraft, "price" | "shipping" | "stock"> & PackageFields & { price: string; shipping: string; stock: string; salePrice: string; saleStarts: string; saleEnds: string; compareAt: string; acceptsOffers: boolean; lotSize: string; availability: AvailabilityDraft; tiers: TierRow[]; variantWeights: string[]; taxonomy: string; subcategory: string; specifics: SpecificRow[]; returns: ReturnsDraft };

const EMPTY: ListingDraft = { title: "", description: "", category: "", kind: "physical", shipFrom: "", stock: 1, images: [], currency: "USD", price: 0, shipping: 0, contentRating: "general", contentTags: [] };
const MAX_TIERS = 4;

// Section ids, in page order, and the section each field sits in.
const BASICS = "ob-listing-details", PHOTOS = "ob-listing-photos", PRICING = "ob-listing-pricing", DISCOUNTS = "ob-listing-discounts", ITEM = "ob-listing-item", OPTIONS = "ob-listing-options", SHIPPING = "ob-listing-shipping", RETURNS = "ob-listing-returns", CONTENT = "ob-listing-content";
const TITLE = "ob-f-title", CATEGORY = "ob-f-category", SUBCATEGORY = "ob-f-subcategory", CURRENCY = "ob-f-currency", PRICE = "ob-f-price", STOCK = "ob-f-stock", SHIP_FROM = "ob-f-ship-from", FLAT_SHIPPING = "ob-f-shipping";
const SECTION_OF: Record<string, string> = { [TITLE]: BASICS, [CATEGORY]: BASICS, [SUBCATEGORY]: BASICS, [CURRENCY]: PRICING, [PRICE]: PRICING, [STOCK]: PRICING, [SHIP_FROM]: SHIPPING, [FLAT_SHIPPING]: SHIPPING };

function formOf(draft: ListingDraft): Form {
  const sale = saleFieldsOf(draft.price, draft.commerce?.sale ?? null, draft.currency);
  const purchase = purchaseFields(draft.commerce);
  const rows = draft.commerce ? rowsOf(draft.commerce) : [];
  return { ...draft, ...packageFieldsOf(draft.commerce?.shipping, draft.currency), ...categoryFieldsOf(draft.category, draft.commerce?.taxonomy ?? 0), specifics: filledSpecifics(specificRows(draft.commerce?.specifics)), returns: returnsDraft(draft.commerce?.returns), price: draft.price ? fromMinorUnits(draft.price, draft.currency) : "", shipping: draft.shipping ? fromMinorUnits(draft.shipping, draft.currency) : "", stock: String(draft.stock), salePrice: sale.price, saleStarts: sale.startsOn, saleEnds: sale.endsOn, compareAt: compareAtText(draft.commerce?.compareAt ?? 0, draft.currency), acceptsOffers: draft.commerce?.acceptsOffers ?? false, lotSize: purchase.lotSize, availability: purchase.availability, tiers: filledTiers(tierRows(draft.price, draft.commerce?.tiers ?? [], draft.currency)), variantWeights: rows.map(row => row.weightG ? String(row.weightG) : "") };
}

/// The draft the node takes, or what to fix first and where.
function draftFrom(form: Form): ListingDraft | Problem {
  const fail = (at: string, message: string): Problem => ({ at, message });
  const fiat = form.currency !== "SAT";
  const { salePrice: _salePrice, saleStarts: _saleStarts, saleEnds: _saleEnds, compareAt: _compareAt, acceptsOffers: _acceptsOffers, lotSize: _lotSize, availability: _availability, tiers: _tiers, variantWeights: _variantWeights, taxonomy: _taxonomy, subcategory: _subcategory, weightG: _weightG, lengthMm: _lengthMm, widthMm: _widthMm, heightMm: _heightMm, handlingDays: _handlingDays, freeOver: _freeOver, specifics: _specifics, returns: _returns, ...rest } = form;
  if (!form.title.trim()) return fail(TITLE, t("listingEditor.error.title"));
  const category = signedCategory(form, fiat);
  if (typeof category === "string") return fail(category.startsWith("A subcategory") ? SUBCATEGORY : CATEGORY, category);
  const price = toMinorUnits(form.price, form.currency);
  if (!price) return fail(PRICE, fiat ? t("listingEditor.error.priceFiat", { currency: form.currency }) : t("listingEditor.error.priceSats"));
  const stock = Number(form.stock);
  if (!Number.isInteger(stock) || stock < 0 || stock > 1_000_000) return fail(STOCK, t("listingEditor.error.stock"));
  if (form.kind === "physical" && !form.shipFrom.trim()) return fail(SHIP_FROM, t("listingEditor.error.shipFrom"));
  const shipping = form.kind === "digital" || !form.shipping.trim() ? 0 : toMinorUnits(form.shipping, form.currency);
  if (shipping === null) return fail(FLAT_SHIPPING, t("listingEditor.error.shipping"));
  if (!fiat) {
    // A sats price is signed without the version 7 block, so the terms that live there are left off.
    if (form.commerce?.variants.length || form.commerce?.shipping.services.length) return fail(CURRENCY, t("listingEditor.error.satsCurrency"));
    return { ...rest, category: category.category, price, shipping, stock, commerce: null };
  }
  let commerce: Commerce = { ...(form.commerce ?? emptyCommerce()), taxonomy: category.taxonomy };
  const sale = scheduledSale(price, form.currency, { price: form.salePrice, startsOn: form.saleStarts, endsOn: form.saleEnds });
  if (typeof sale === "string") return fail(DISCOUNTS, sale);
  commerce = { ...commerce, sale };
  if (form.kind === "physical") {
    const terms = shippingTerms(form.currency, {
      weightG: form.weightG, lengthMm: form.lengthMm, widthMm: form.widthMm, heightMm: form.heightMm,
      handlingDays: form.handlingDays, freeOver: form.freeOver,
      regions: commerce.shipping.services.map(service => service.regions.join(", ")),
    });
    if (typeof terms === "string") return fail(SHIPPING, terms);
    commerce = withPackage(commerce, terms) ?? commerce;
    const names = commerce.shipping.services.map(service => service.name.trim().toLowerCase());
    if (commerce.shipping.services.some(s => !s.name.trim() || s.daysMin > s.daysMax)) return fail(SHIPPING, t("listingEditor.error.serviceNames"));
    if (new Set(names).size !== names.length) return fail(SHIPPING, t("listingEditor.error.serviceUnique"));
    if (commerce.shipping.services.some(s => s.extraItem > s.price)) return fail(SHIPPING, t("listingEditor.error.extraItem"));
  }
  const facts = listingFacts(form.specifics, form.returns);
  if (typeof facts === "string") return fail(facts.startsWith("A returns") ? RETURNS : ITEM, facts);
  commerce = { ...commerce, specifics: facts.specifics, returns: facts.returns };
  const priced = priceTerms(price, form.currency, form.compareAt, form.acceptsOffers, commerce.variants.map(variant => variant.price));
  if (typeof priced === "string") return fail(DISCOUNTS, priced);
  commerce = { ...commerce, compareAt: priced.compareAt, acceptsOffers: priced.acceptsOffers };
  const purchase = purchaseTerms(form.lotSize, form.availability);
  if (typeof purchase === "string") return fail(PRICING, purchase);
  commerce = { ...commerce, lotSize: purchase.lotSize, availability: purchase.availability };
  const tiers = volumeTiers(price, form.currency, form.tiers);
  if (typeof tiers === "string") return fail(DISCOUNTS, tiers);
  commerce = { ...commerce, tiers };
  const rows = rowsOf(commerce);
  if (commerce.variants.length) {
    const weights = form.variantWeights.length === rows.length ? rows.flatMap((row, index) => (row.offered ? [form.variantWeights[index] ?? ""] : [])) : form.variantWeights;
    const variants = withVariantWeights(commerce.variants, weights);
    if (typeof variants === "string") return fail(OPTIONS, variants);
    commerce = { ...commerce, variants };
  }
  const problem = axesProblem(commerce.axes, rows);
  if (problem) return fail(OPTIONS, problem);
  return { ...rest, category: category.category, price, shipping, stock, commerce };
}

/// What the price is worth in sats at today's rate, for the seller's reference.
function satsHint(amount: number | null, currency: PriceCurrency, rates: RateTable) {
  if (!amount || currency === "SAT") return null;
  const rate = rates[currency as CurrencyCode];
  if (!rate) return null;
  const major = currency === "JPY" ? amount : amount / 100;
  return t("listingEditor.satsHint", { sats: formatNumber(Math.round((major / rate) * 1e8)) });
}

export function ListingEditor({ listing, savedDraft, rates, onSaved, onCancel }: { listing: ListingHeader | null; savedDraft?: SavedDraft | null; rates: RateTable; onSaved: (message: string) => void; onCancel: () => void }) {
  const [form, setForm] = useState<Form>(() => formOf(savedDraft?.listing ?? (listing ? draftOf(listing) : EMPTY)));
  const [draftId, setDraftId] = useState(savedDraft?.draftId ?? null);
  const listingId = draftListingId(listing, savedDraft);
  const [busy, setBusy] = useState(false);
  const [larger, setLarger] = useState<number | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [saleOn, setSaleOn] = useState(() => Boolean(form.salePrice || form.saleStarts || form.saleEnds));
  const [compareOn, setCompareOn] = useState(() => Boolean(form.compareAt));
  const { run, dialog } = useLockedAction(message => setError(message ? { at: "", message } : null));
  const patch = (change: Partial<Form>) => { setError(null); setForm(f => ({ ...f, ...change })); };
  const set = <K extends keyof Form>(key: K, value: Form[K]) => patch({ [key]: value } as unknown as Partial<Form>);
  // Take the seller to the field or section the editor refused.
  useEffect(() => {
    const target = error?.at ? document.getElementById(error.at) : null;
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) target.focus({ preventScroll: true });
  }, [error]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const publish = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("data-action") !== "draft";
    const draft = draftFrom(form);
    if ("message" in draft) {
      setError(draft);
      return;
    }
    setBusy(true);
    setError(null);
    await run(async () => {
      if (!publish) {
        const saved = await saveDraft(draftId, { ...draft, listingId });
        setDraftId(saved.draftId);
        onSaved(t("listingEditor.draftSaved"));
        return;
      }
      await saveListing(listingId, draft);
      if (draftId) await deleteDraft(draftId);
      onSaved(listing ? t("listingEditor.updated") : t("listingEditor.published"));
    });
    setBusy(false);
  }
  const fiat = form.currency !== "SAT";
  const physical = form.kind === "physical";
  const unit = fiat ? form.currency : "sats";
  const commerce = form.commerce ?? emptyCommerce();
  const setCommerce = (next: Commerce) => set("commerce", next);
  const variants = fiat && commerce.variants.length > 0;
  const services = fiat && commerce.shipping.services.length > 0;
  const at = (id: string) => (error?.at === id ? error.message : null);
  const errorSection = error ? SECTION_OF[error.at] ?? error.at : "";
  const sections: [string, string][] = [[BASICS, t("listingEditor.section.basics")], [PHOTOS, t("listingEditor.section.photos")], [PRICING, t("listingEditor.section.pricing")]];
  if (fiat) sections.push([DISCOUNTS, t("listingEditor.section.discounts")], [ITEM, t("listingEditor.section.item")], [OPTIONS, t("listingEditor.section.options")]);
  if (physical) sections.push([SHIPPING, t("listingEditor.section.shipping")]);
  if (fiat) sections.push([RETURNS, t("listingEditor.section.returns")]);
  sections.push([CONTENT, t("listingEditor.section.content")]);
  const sectionError = (id: string) => at(id) && <p className="ob-section-error">{at(id)}</p>;
  return <form id="ob-listing-form" className="ob-listing-editor" noValidate onSubmit={e => void save(e)} aria-label={listing ? t("listingEditor.editAria", { title: listing.title }) : t("listingEditor.newListing")}>
    <nav className="ob-editor-sections" aria-label={t("listingEditor.sectionsAria")}>
      {sections.map(([id, label]) => <a key={id} href={`#${id}`} className={errorSection === id ? "has-error" : undefined}>{label}</a>)}
    </nav>

    <fieldset className="ob-store-section" id={BASICS}>
      <legend>{t("listingEditor.section.basics")}</legend>
      <div className="ob-field-grid">
        <Field label={t("listingEditor.title")} wide error={at(TITLE)}><input id={TITLE} value={form.title} maxLength={120} aria-invalid={at(TITLE) ? true : undefined} onChange={e => set("title", e.target.value)}/></Field>
        <Field label={t("listingEditor.description")} wide><textarea value={form.description} maxLength={5000} onChange={e => set("description", e.target.value)}/></Field>
        <div className="ob-field ob-field-wide" role="radiogroup" aria-label={t("listingEditor.typeOfGood")}><span>{t("listingEditor.typeOfGood")}</span><div className="ob-kind-choice">
          {(["physical", "digital"] as const).map(kind => <label key={kind} className={form.kind === kind ? "is-selected" : ""}><input type="radio" name="kind" checked={form.kind === kind} onChange={() => set("kind", kind)}/>{kind === "physical" ? t("listingEditor.physical") : t("listingEditor.digital")}</label>)}
        </div></div>
        <Field label={t("listingEditor.category")} error={at(CATEGORY)}>
          <select id={CATEGORY} value={form.taxonomy} aria-invalid={at(CATEGORY) ? true : undefined} onChange={e => set("taxonomy", e.target.value)}>
            <option value="" disabled>{t("listingEditor.chooseCategory")}</option>
            {TAXONOMY.map(entry => <option key={entry.id} value={String(entry.id)}>{categoryDisplayName(entry.name)}</option>)}
          </select>
        </Field>
        {fiat && <Field label={t("listingEditor.subcategory")} hint={t("listingEditor.subcategoryHint")} error={at(SUBCATEGORY)}><input id={SUBCATEGORY} value={form.subcategory} maxLength={40} autoCapitalize="off" aria-invalid={at(SUBCATEGORY) ? true : undefined} onChange={e => set("subcategory", e.target.value)}/></Field>}
      </div>
    </fieldset>

    <fieldset className="ob-store-section" id={PHOTOS} aria-label={t("listingEditor.mediaAria")}>
      <legend>{t("listingEditor.section.photos")}</legend>
      <p className="ob-field-hint">{t("listingEditor.photosHint", { count: MAX_LISTING_IMAGES })}</p>
      <div className="ob-listing-photos">
        {form.images.map((hash, i) => <figure key={hash} className="ob-listing-photo">
          <button type="button" className="ob-photo-open" aria-label={t("listingEditor.viewPhotoLarger", { number: i + 1 })} onClick={() => setLarger(i)}><MediaImage hash={hash} alt={t("listingEditor.photo", { number: i + 1 })}/></button>
          {i === 0 ? <figcaption className="ob-photo-cover">{t("listingEditor.cover")}</figcaption> : null}
          <button type="button" className="ob-icon-button" aria-label={t("listingEditor.removePhoto", { number: i + 1 })} onClick={() => { if (larger === i) setLarger(null); set("images", form.images.filter(h => h !== hash)); }}>×</button>
          <span className="ob-photo-moves">
            <button type="button" aria-label={t("listingEditor.moveEarlier", { number: i + 1 })} disabled={i === 0} onClick={() => set("images", movePhoto(form.images, i, -1))}>{t("listingEditor.earlier")}</button>
            <button type="button" aria-label={t("listingEditor.moveLater", { number: i + 1 })} disabled={i === form.images.length - 1} onClick={() => set("images", movePhoto(form.images, i, 1))}>{t("listingEditor.later")}</button>
          </span>
        </figure>)}
        {form.images.length < MAX_LISTING_IMAGES && <ImageUpload label={t("listingEditor.addPhotos")} multiple onUploaded={hash => setForm(f => f.images.includes(hash) || f.images.length >= MAX_LISTING_IMAGES ? f : { ...f, images: [...f.images, hash] })}/>}
      </div>
      {larger !== null && form.images[larger] ? <Dialog label={t("listingEditor.photo", { number: larger + 1 })} className="ob-photo-dialog" onCancel={() => setLarger(null)}><div className="ob-photo-large"><MediaImage hash={form.images[larger]} alt={t("listingEditor.photo", { number: larger + 1 })}/></div><div className="ob-form-actions"><button type="button" className="ob-secondary" onClick={() => setLarger(null)}>{t("common.close")}</button></div></Dialog> : null}
    </fieldset>

    <fieldset className="ob-store-section" id={PRICING}>
      <legend>{t("listingEditor.section.pricing")}</legend>
      {sectionError(PRICING)}
      <div className="ob-field-grid">
        <Field label={t("listingEditor.priceCurrency")} error={at(CURRENCY)} hint={fiat ? null : t("listingEditor.satsCurrencyHint")}><select id={CURRENCY} value={form.currency} onChange={e => set("currency", e.target.value as PriceCurrency)}>{PRICE_CURRENCIES.map(c => <option key={c} value={c}>{c === "SAT" ? t("listingEditor.bitcoinSats") : c}</option>)}</select></Field>
        <Field label={t("listingEditor.price", { unit })} error={at(PRICE)} hint={satsHint(toMinorUnits(form.price, form.currency), form.currency, rates) ?? (fiat ? t("listingEditor.priceHintFiat") : t("listingEditor.priceHintSats"))}><input id={PRICE} inputMode="decimal" value={form.price} aria-invalid={at(PRICE) ? true : undefined} onChange={e => set("price", e.target.value)}/></Field>
        {variants ? <p className="ob-shipping-note">{t("listingEditor.variantStockPrefix")}<a href={`#${OPTIONS}`}>{t("listingEditor.options")}</a>{t("listingEditor.variantStockSuffix")}</p> : <Field label={t("listingEditor.inStock")} error={at(STOCK)}><WholeNumber id={STOCK} value={form.stock} max={1_000_000} invalid={Boolean(at(STOCK))} onChange={stock => set("stock", stock)}/></Field>}
        {fiat && <>
          <Field label={t("listingEditor.availability")}><select value={form.availability.kind} onChange={e => set("availability", { ...form.availability, kind: e.target.value })}><option value="in-stock">{t("listingEditor.avail.inStock")}</option><option value="pre-order">{t("listingEditor.avail.preOrder")}</option><option value="made-to-order">{t("listingEditor.avail.madeToOrder")}</option><option value="away">{t("listingEditor.avail.away")}</option></select></Field>
          {form.availability.kind === "pre-order" && <Field label={t("listingEditor.shipsOn")}><input type="date" value={form.availability.shipsOn} onChange={e => set("availability", { ...form.availability, shipsOn: e.target.value })}/></Field>}
          {form.availability.kind === "made-to-order" && <Field label={t("listingEditor.readyInDays")} hint={t("listingEditor.readyInDaysHint")}><WholeNumber value={form.availability.days} max={365} onChange={days => set("availability", { ...form.availability, days })}/></Field>}
          <Field label={t("listingEditor.lotSize")} hint={t("listingEditor.lotSizeHint")}><WholeNumber value={form.lotSize} min={1} max={65_535} onChange={lotSize => set("lotSize", lotSize)}/></Field>
          <Field label={t("listingEditor.maxPerOrder")} hint={t("listingEditor.maxPerOrderHint")}><WholeNumber value={commerce.maxPerOrder ? String(commerce.maxPerOrder) : ""} min={1} max={999} onChange={value => setCommerce({ ...commerce, maxPerOrder: Math.min(999, Number(value) || 0) })}/></Field>
        </>}
      </div>
    </fieldset>

    {fiat && <fieldset className="ob-store-section" id={DISCOUNTS}>
      <legend>{t("listingEditor.section.discounts")}</legend>
      {sectionError(DISCOUNTS)}
      <Reveal label={t("listingEditor.acceptOffers")} hint={t("listingEditor.acceptOffersHint")} on={form.acceptsOffers} onToggle={on => set("acceptsOffers", on)}/>
      <Reveal label={t("listingEditor.runSale")} hint={t("listingEditor.runSaleHint")} on={saleOn} onToggle={on => { setSaleOn(on); if (!on) patch({ salePrice: "", saleStarts: "", saleEnds: "" }); }}>
        <div className="ob-field-grid ob-field-grid-3">
          <Field label={t("listingEditor.salePrice", { unit })} hint={t("listingEditor.salePriceHint")}><input inputMode="decimal" value={form.salePrice} onChange={e => set("salePrice", e.target.value)}/></Field>
          <Field label={t("listingEditor.saleStarts")}><input type="date" value={form.saleStarts} onChange={e => set("saleStarts", e.target.value)}/></Field>
          <Field label={t("listingEditor.saleEnds")}><input type="date" value={form.saleEnds} min={form.saleStarts || undefined} onChange={e => set("saleEnds", e.target.value)}/></Field>
        </div>
      </Reveal>
      <Reveal label={t("listingEditor.compareAtToggle")} hint={t("listingEditor.compareAtHint")} on={compareOn} onToggle={on => { setCompareOn(on); if (!on) set("compareAt", ""); }}>
        <div className="ob-field-grid"><Field label={t("listingEditor.compareAt", { unit })} hint={t("listingEditor.compareAtFieldHint")}><input inputMode="decimal" value={form.compareAt} onChange={e => set("compareAt", e.target.value)}/></Field></div>
      </Reveal>
      <Reveal label={t("listingEditor.volumePricing")} hint={t("listingEditor.volumePricingHint")} on={form.tiers.length > 0} onToggle={on => set("tiers", on ? [{ qty: "", price: "" }] : [])}>
        {form.tiers.map((tier, index) => <div className="ob-service-row ob-volume-tier" key={index}>
          <Field label={t("listingEditor.buyAtLeast")} hint={t("listingEditor.buyAtLeastHint")}><WholeNumber value={tier.qty} min={2} max={65_535} onChange={qty => set("tiers", form.tiers.map((item, n) => n === index ? { ...item, qty } : item))}/></Field>
          <Field label={t("listingEditor.each", { unit })} hint={t("listingEditor.eachHint")}><input inputMode="decimal" value={tier.price} onChange={e => set("tiers", form.tiers.map((item, n) => n === index ? { ...item, price: e.target.value } : item))}/></Field>
          <button type="button" className="ob-text-link" aria-label={t("listingEditor.removeTier", { number: index + 1 })} onClick={() => set("tiers", form.tiers.filter((_, n) => n !== index))}>{t("listingEditor.remove")}</button>
        </div>)}
        {form.tiers.length < MAX_TIERS && <button type="button" className="ob-secondary" onClick={() => set("tiers", [...form.tiers, { qty: "", price: "" }])}>{t("listingEditor.addTier")}</button>}
        <p className="ob-shipping-note">{t("listingEditor.tierNote")}</p>
      </Reveal>
    </fieldset>}

    {fiat && <fieldset className="ob-store-section" id={ITEM}>
      <legend>{t("listingEditor.section.item")}</legend>
      {sectionError(ITEM)}
      <ItemDetails commerce={commerce} onChange={setCommerce} specifics={form.specifics} onSpecifics={specifics => set("specifics", specifics)}/>
    </fieldset>}

    {fiat && <fieldset className="ob-store-section" id={OPTIONS}>
      <legend>{t("listingEditor.section.options")}</legend>
      {sectionError(OPTIONS)}
      <OptionFields commerce={commerce} onChange={setCommerce} currency={form.currency} basePrice={toMinorUnits(form.price, form.currency) ?? 0} images={form.images} variantWeights={form.variantWeights} onVariantWeights={variantWeights => set("variantWeights", variantWeights)}/>
    </fieldset>}

    {physical && <fieldset className="ob-store-section" id={SHIPPING}>
      <legend>{t("listingEditor.section.shipping")}</legend>
      {sectionError(SHIPPING)}
      <div className="ob-field-grid">
        <CountrySelect id={SHIP_FROM} label={t("listingEditor.shipsFrom")} value={form.shipFrom} error={at(SHIP_FROM)} hint={t("listingEditor.shipsFromHint")} onChange={name => set("shipFrom", name)}/>
        {!services && <Field label={t("listingEditor.shipping", { unit })} error={at(FLAT_SHIPPING)} hint={t("listingEditor.shippingHint")}><input id={FLAT_SHIPPING} inputMode="decimal" value={form.shipping} aria-invalid={at(FLAT_SHIPPING) ? true : undefined} onChange={e => set("shipping", e.target.value)}/></Field>}
      </div>
      {fiat && <ShippingServices commerce={commerce} onChange={setCommerce} currency={form.currency} packageFields={form} onPackage={change => patch(change)}/>}
    </fieldset>}

    {fiat && <fieldset className="ob-store-section" id={RETURNS}>
      <legend>{t("listingEditor.section.returns")}</legend>
      {sectionError(RETURNS)}
      <ReturnsFields returns={form.returns} onReturns={change => patch({ returns: { ...form.returns, ...change } })}/>
    </fieldset>}

    <fieldset className="ob-store-section" id={CONTENT}>
      <legend>{t("listingEditor.section.content")}</legend>
      <div className="ob-field-grid">
        <Field label={t("listingEditor.rating")}><select value={form.contentRating} onChange={e => set("contentRating", e.target.value as ListingDraft["contentRating"])}><option value="general">{t("listingEditor.rating.general")}</option><option value="sensitive">{t("listingEditor.rating.sensitive")}</option><option value="adult">{t("listingEditor.rating.adult")}</option></select></Field>
        <div className="ob-field" role="group" aria-label={t("listingEditor.contains")}><span>{t("listingEditor.contains")}</span><div className="ob-tag-choice">{CONTENT_TAGS.map(tag => <label key={tag}><input type="checkbox" checked={form.contentTags.includes(tag)} onChange={e => set("contentTags", e.target.checked ? [...form.contentTags, tag] : form.contentTags.filter(t => t !== tag))}/>{t(`safety.tag.${tag}`)}</label>)}</div></div>
      </div>
    </fieldset>

    <div className="ob-editor-actions">
      {listing?.price && <p className="ob-page-intro">{t("listingEditor.signedAt", { price: formatPrice(listing.price.amount, listing.price.currency), sats: formatNumber(listing.priceSats) })}</p>}
      {error && <p className="ob-form-error" role="alert">{error.message}</p>}
      <div className="ob-form-actions">
        <button type="button" className="ob-secondary" onClick={onCancel}>{t("common.cancel")}</button>
        <button type="submit" data-action="draft" className="ob-secondary" disabled={busy}>{t("listingEditor.saveDraft")}</button>
        <button type="submit" data-action="publish" className="ob-primary" disabled={busy}>{busy ? t("listingEditor.saving") : listingId ? t("listingEditor.saveChanges") : t("listingEditor.publish")}</button>
      </div>
    </div>
    {dialog}
  </form>;
}

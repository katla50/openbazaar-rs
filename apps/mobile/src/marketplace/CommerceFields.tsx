import { useState } from "react";
import { t } from "../i18n";
import { CONDITION_LABELS, type Commerce, type Condition, type Service } from "../commerce";
import { defaultService, rowsOf, withRows, type PackageInput, type ReturnsDraft, type SpecificRow, type VariantRow } from "../commerceDraft";
import { SERVICE_NAMES, SPECIFIC_KEYS, choiceDisplayName } from "../listingFields";
import { fromMinor, toMinor } from "../pricing";
import { ChoiceOrOther, CountryPicker, Field, WholeNumber, useRowIds } from "./EditorFields";
import { VariantEditor } from "./VariantEditor";

export type PackageFields = Omit<PackageInput, "regions">;

/// Most shipping services one listing signs: `MAX_SERVICES` in crates/protocol/src/shipping.rs.
const MAX_SERVICES = 6;
/// Most countries one service names: `MAX_SERVICE_REGIONS` in the same file.
const MAX_SERVICE_REGIONS = 32;
const MAX_SPECIFICS = 24;

type Change = (commerce: Commerce) => void;

/// Condition and the item specifics buyers filter and compare by.
export function ItemDetails({ commerce, onChange, specifics, onSpecifics }: { commerce: Commerce; onChange: Change; specifics: SpecificRow[]; onSpecifics: (rows: SpecificRow[]) => void }) {
  const ids = useRowIds(specifics.length);
  const setRow = (index: number, patch: Partial<SpecificRow>) => onSpecifics(specifics.map((row, at) => at === index ? { ...row, ...patch } : row));
  return <>
    <div className="ob-field-grid">
      <Field label={t("editor.condition")}><select value={commerce.condition} onChange={e => onChange({ ...commerce, condition: e.target.value as Condition, conditionNote: e.target.value === "new" ? "" : commerce.conditionNote })}>{Object.entries(CONDITION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      {commerce.condition !== "new" && <Field label={t("editor.conditionNote")} hint={t("editor.conditionNoteHint")}><input value={commerce.conditionNote} maxLength={200} onChange={e => onChange({ ...commerce, conditionNote: e.target.value })}/></Field>}
    </div>
    <div className="ob-editor-subsection">
      <h3>{t("editor.itemSpecifics")}</h3>
      <p className="ob-field-hint">{t("editor.itemSpecificsHint")}</p>
      {specifics.map((row, index) => <div className="ob-service-row" key={ids.key(index)}>
        <ChoiceOrOther label={t("editor.specific")} value={row.key} options={SPECIFIC_KEYS} maxLength={32} onChange={key => setRow(index, { key })}/>
        <Field label={t("editor.value")}><input value={row.value} maxLength={120} onChange={e => setRow(index, { value: e.target.value })}/></Field>
        <button type="button" className="ob-text-link" aria-label={t("editor.removeSpecific", { number: index + 1 })} onClick={() => { ids.remove(index); onSpecifics(specifics.filter((_, at) => at !== index)); }}>{t("bag.remove")}</button>
      </div>)}
      {specifics.length < MAX_SPECIFICS && <button type="button" className="ob-secondary" onClick={() => { ids.add(); onSpecifics([...specifics, { key: "", value: "" }]); }}>{t("editor.addSpecific")}</button>}
    </div>
  </>;
}

/// Option axes and the variants they make. The rows live here so a row the
/// seller switched off is still listed while they edit.
export function OptionFields({ commerce, onChange, currency, basePrice, images, variantWeights, onVariantWeights }: { commerce: Commerce; onChange: Change; currency: string; basePrice: number; images: string[]; variantWeights: string[]; onVariantWeights: (weights: string[]) => void }) {
  const [rows, setRows] = useState<VariantRow[]>(() => rowsOf(commerce).map((row, index) => ({ ...row, weight: variantWeights[index] ?? (row.weightG ? String(row.weightG) : "") })));
  return <VariantEditor axes={commerce.axes} rows={rows} currency={currency} basePrice={basePrice} images={images} onChange={(axes, next) => { setRows(next); onVariantWeights(next.map(row => row.weight ?? "")); onChange(withRows(commerce, axes, next)); }}/>;
}

/// Shipping services, the package they carry, and local pickup.
export function ShippingServices({ commerce, onChange, currency, packageFields, onPackage }: { commerce: Commerce; onChange: Change; currency: string; packageFields: PackageFields; onPackage: (patch: Partial<PackageFields>) => void }) {
  const shipping = commerce.shipping;
  const ids = useRowIds(shipping.services.length);
  const setShipping = (patch: Partial<Commerce["shipping"]>) => onChange({ ...commerce, shipping: { ...shipping, ...patch } });
  const setService = (i: number, patch: Partial<Service>) => setShipping({ services: shipping.services.map((s, n) => n === i ? { ...s, ...patch } : s) });
  const money = (value: string, fallback: number) => value.trim() ? toMinor(value, currency) ?? fallback : 0;
  const days = (value: string) => Math.min(Number(value) || 0, 60);
  const unused = SERVICE_NAMES.find(name => !shipping.services.some(s => s.name.toLowerCase() === name.toLowerCase())) ?? "";
  return <>
    <div className="ob-editor-subsection">
      <h3>{t("editor.shippingServices")}</h3>
      <p className="ob-field-hint">{t("editor.shippingServicesHint")}</p>
      {shipping.services.map((s, i) => <div className="ob-service-row ob-shipping-service" key={ids.key(i)}>
        <ChoiceOrOther label={t("editor.service")} value={s.name} options={SERVICE_NAMES} maxLength={40} onChange={name => setService(i, { name })}/>
        <Field label={t("editor.priceIn", { currency })}><input inputMode="decimal" defaultValue={s.price ? fromMinor(s.price, currency) : ""} placeholder={t("listing.free")} onChange={e => setService(i, { price: money(e.target.value, s.price) })}/></Field>
        <Field label={t("editor.eachExtraIn", { currency })} hint={t("editor.eachExtraHint")}><input inputMode="decimal" defaultValue={s.extraItem ? fromMinor(s.extraItem, currency) : ""} placeholder={t("listing.free")} onChange={e => setService(i, { extraItem: money(e.target.value, s.extraItem) })}/></Field>
        <div className="ob-field ob-day-range" role="group" aria-label={t("editor.deliveryTime")}>
          <span>{t("editor.deliveryTimeDays")}</span>
          <div><WholeNumber label={t("editor.fastest")} value={String(s.daysMin)} max={60} onChange={v => setService(i, { daysMin: days(v) })}/><span aria-hidden="true">{t("editor.to")}</span><WholeNumber label={t("editor.slowest")} value={String(s.daysMax)} max={60} onChange={v => setService(i, { daysMax: days(v) })}/></div>
        </div>
        <CountryPicker label={t("editor.shipsTo")} codes={s.regions} max={MAX_SERVICE_REGIONS} onChange={regions => setService(i, { regions })}/>
        <button type="button" className="ob-text-link" aria-label={t("editor.removeService", { name: choiceDisplayName(s.name) || t("editor.thisService") })} onClick={() => { ids.remove(i); setShipping({ services: shipping.services.filter((_, n) => n !== i) }); }}>{t("editor.removeServiceAction")}</button>
      </div>)}
      {shipping.services.length < MAX_SERVICES && <button type="button" className="ob-secondary" onClick={() => { ids.add(); setShipping({ services: [...shipping.services, { ...defaultService(), name: unused }] }); }}>{t("editor.addService")}</button>}
    </div>
    <div className="ob-editor-subsection">
      <h3>{t("editor.packageHandling")}</h3>
      <div className="ob-field-grid ob-field-grid-4">
        <Field label={t("editor.weightG")}><WholeNumber value={packageFields.weightG} onChange={weightG => onPackage({ weightG })}/></Field>
        <Field label={t("editor.lengthMm")}><WholeNumber value={packageFields.lengthMm} max={65535} onChange={lengthMm => onPackage({ lengthMm })}/></Field>
        <Field label={t("editor.widthMm")}><WholeNumber value={packageFields.widthMm} max={65535} onChange={widthMm => onPackage({ widthMm })}/></Field>
        <Field label={t("editor.heightMm")}><WholeNumber value={packageFields.heightMm} max={65535} onChange={heightMm => onPackage({ heightMm })}/></Field>
      </div>
      <div className="ob-field-grid">
        <Field label={t("editor.handlingTime")} hint={t("editor.handlingTimeHint")}><WholeNumber value={packageFields.handlingDays} max={30} onChange={handlingDays => onPackage({ handlingDays })}/></Field>
        <Field label={t("editor.freeShippingOverIn", { currency })} hint={t("editor.freeShippingOverHint")}><input inputMode="decimal" value={packageFields.freeOver} onChange={e => onPackage({ freeOver: e.target.value })}/></Field>
      </div>
    </div>
    <div className="ob-editor-subsection">
      <h3>{t("editor.localPickup")}</h3>
      <Field label={t("editor.pickupArea")} hint={t("editor.pickupAreaHint")}><input value={shipping.pickup ?? ""} maxLength={40} onChange={e => setShipping({ pickup: e.target.value || null })}/></Field>
    </div>
  </>;
}

/// The returns terms this listing signs in place of the store's policy.
export function ReturnsFields({ returns, onReturns }: { returns: ReturnsDraft; onReturns: (patch: Partial<ReturnsDraft>) => void }) {
  return <div className="ob-field-grid">
    <Field label={t("editor.returns")}><select value={returns.kind} onChange={e => onReturns({ kind: e.target.value as ReturnsDraft["kind"] })}><option value="store">{t("editor.returnsStore")}</option><option value="none">{t("editor.returnsNone")}</option><option value="days">{t("editor.returnsDays")}</option></select></Field>
    {returns.kind === "days" && <>
      <Field label={t("editor.returnWindow")} hint={t("editor.returnWindowHint")}><WholeNumber value={returns.days} min={1} max={365} onChange={days => onReturns({ days })}/></Field>
      <label className="ob-default-address"><input type="checkbox" checked={returns.sellerPays} onChange={e => onReturns({ sellerPays: e.target.checked })}/>{t("editor.youPayReturn")}</label>
    </>}
  </div>;
}

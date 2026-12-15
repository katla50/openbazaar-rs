import { useEffect, useState, type FormEvent } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import { caseCountsText, fetchOwnModerator, languagesOf, saveOwnModerator, shortKey, type OwnModerator } from "../moderators";
import { isLocked } from "../walletLock";
import { useModeratorStyles } from "./ModeratorSummary";
import { CopyPaymentValue } from "./NodePayments";

type Fields = { name: string; description: string; terms: string; languages: string; feeSats: string };
const fieldsOf = (own: OwnModerator): Fields => ({ name: own.name, description: own.description, terms: own.terms, languages: own.languages.join(", "), feeSats: String(own.feeSats) });

/** The moderator's own identity: the key stores list, and the signed profile buyers and sellers read. */
export function ModeratorProfile({ unlocked, onUnlock }: { unlocked: boolean; onUnlock: () => void }) {
  useModeratorStyles();
  const [own, setOwn] = useState<OwnModerator | null>(null);
  const [fields, setFields] = useState<Fields | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // The identity is made at the first unlock, so the profile is read again when the lock changes.
  useEffect(() => { let active = true; fetchOwnModerator().then(next => { if (!active) return; setOwn(next); setFields(current => current ?? fieldsOf(next)); setError(""); }, e => { if (active) setError(e instanceof Error ? e.message : t("moderatorProfile.loadFailed")); }); return () => { active = false; }; }, [unlocked]);
  const set = (key: keyof Fields) => (value: string) => { setNotice(""); setFields(f => f && { ...f, [key]: value }); };
  const fee = Number(fields?.feeSats);
  const feeError = own && fields && (!fields.feeSats || !Number.isSafeInteger(fee) || (fee !== 0 && fee < own.minFeeSats)) ? t("moderatorProfile.feeError", { min: formatNumber(own.minFeeSats) }) : "";
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !fields || feeError || !fields.name.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await saveOwnModerator({ name: fields.name.trim(), description: fields.description.trim(), terms: fields.terms.trim(), languages: languagesOf(fields.languages), feeSats: fee });
      setOwn(next);
      setFields(fieldsOf(next));
      setNotice(t("moderatorProfile.saved"));
    } catch (err) {
      if (isLocked(err)) onUnlock();
      setError(isLocked(err) ? t("moderatorProfile.walletLocked") : err instanceof Error && err.message ? err.message : t("moderatorProfile.saveFailed"));
    } finally {
      setBusy(false);
    }
  }
  if (!own || !fields) return <section className="ob-moderator-profile" aria-label={t("moderatorProfile.ariaLabel")}>{error ? <p className="ob-form-error" role="alert">{error}</p> : <p role="status">{t("moderatorProfile.loading")}</p>}</section>;
  return <section className="ob-moderator-profile" aria-label={t("moderatorProfile.ariaLabel")}>
    <div className="ob-moderator-identity">
      <h2>{t("moderatorProfile.identityTitle")}</h2>
      {own.id ? <><p>{t("moderatorProfile.identityNote")}</p><CopyPaymentValue label={t("moderatorProfile.keyLabel")} value={own.id}/>{own.address ? <CopyPaymentValue label={t("moderatorProfile.addressLabel")} value={own.address}/> : <p className="ob-moderator-inline-note">{t("moderatorProfile.noAddress")}</p>}<p className={`ob-moderator-published ${own.published ? "is-on" : ""}`} role="status">{own.published ? `${own.rulings ? t("moderatorProfile.publishedRulings", { count: own.rulings, stores: t("moderatorProfile.storeCount", { count: own.stores }) }) : t("moderatorProfile.noRulings")} ${caseCountsText(own.cases)}`.trim() : t("moderatorProfile.notPublished")}</p></> : <p>{t("moderatorProfile.keyCreatedNote")} <button type="button" className="ob-text-link" onClick={onUnlock}>{t("walletLock.unlockWallet")}</button></p>}
      <dl className="ob-moderator-tiers">
        <div><dt>{t("moderatorProfile.whileLockedTitle")}</dt><dd>{t("moderatorProfile.whileLockedBody")}</dd></div>
        <div><dt>{t("moderatorProfile.unlockedTitle")}</dt><dd>{t("moderatorProfile.unlockedBody")}</dd></div>
      </dl>
      {own.builtIn && <p className="ob-moderator-inline-note">{t("moderatorProfile.builtInNote", { name: own.builtIn.name, key: shortKey(own.builtIn.id) })}</p>}
    </div>
    {own.id && <form className="ob-moderator-profile-form" onSubmit={e => void save(e)}>
      <h2>{t("moderatorProfile.profileTitle")}</h2>
      <div className="ob-field-grid">
        <label className="ob-field"><span>{t("moderatorProfile.displayName")}</span><input value={fields.name} maxLength={64} required placeholder={t("moderatorProfile.displayNamePlaceholder")} onChange={e => set("name")(e.target.value)}/></label>
        <label className="ob-field"><span>{t("moderatorProfile.filingFee")}</span><input value={fields.feeSats} inputMode="numeric" required aria-describedby="ob-moderator-fee-hint" onChange={e => set("feeSats")(e.target.value.replace(/\D/g, ""))}/></label>
        <label className="ob-field ob-field-wide"><span>{t("moderatorProfile.shortDescription")}</span><input value={fields.description} maxLength={280} placeholder={t("moderatorProfile.descriptionPlaceholder")} onChange={e => set("description")(e.target.value)}/></label>
        <label className="ob-field"><span>{t("moderatorProfile.languages")}</span><input value={fields.languages} maxLength={120} placeholder={t("moderatorProfile.languagesPlaceholder")} onChange={e => set("languages")(e.target.value)}/></label>
        <label className="ob-field ob-field-wide"><span>{t("moderatorProfile.terms")}</span><textarea value={fields.terms} maxLength={2000} placeholder={t("moderatorProfile.termsPlaceholder")} onChange={e => set("terms")(e.target.value)}/></label>
      </div>
      <p className="ob-field-hint" id="ob-moderator-fee-hint">{t("moderatorProfile.feeHint")}</p>
      {own.feeWarning && <p className="ob-moderator-inline-note" role="note">{own.feeWarning}</p>}
      {feeError && <p className="ob-form-error" role="alert">{feeError}</p>}
      {error && <p className="ob-form-error" role="alert">{error}</p>}
      {notice && <p className="ob-inline-notice" role="status">{notice}</p>}
      {!unlocked && <p className="ob-moderator-inline-note">{t("moderatorProfile.lockedNote")} <button type="button" className="ob-text-link" onClick={onUnlock}>{t("moderatorProfile.unlockAction")}</button>{t("moderatorProfile.unlockSuffix")}</p>}
      <div className="ob-form-actions"><button className="ob-primary" disabled={busy || !unlocked || !!feeError || !fields.name.trim()}>{busy ? t("moderatorProfile.signing") : own.published ? t("moderatorProfile.signPublishChanges") : t("moderatorProfile.signPublish")}</button></div>
    </form>}
  </section>;
}

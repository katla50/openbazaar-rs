import { useEffect, useState, type FormEvent } from "react";
import { t } from "../i18n";
import { acceptModerator, fetchModerators, removeModerator, type KnownModerator } from "../moderators";
import { ModeratorSummary, useModeratorStyles } from "./ModeratorSummary";
import { useLockedAction } from "./SellerKit";

/** The moderators this store accepts. The list is signed into the store record, so every change needs the wallet. */
export function StoreModerators({ escrow, ownListings }: { escrow: boolean; ownListings: boolean }) {
  useModeratorStyles();
  const [list, setList] = useState<KnownModerator[] | null>(null);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { run, dialog } = useLockedAction(setError);
  useEffect(() => { if (!escrow) return; let active = true; fetchModerators().then(next => { if (active) setList(next); }, e => { if (active) setError(e instanceof Error ? e.message : t("storeModerators.loadFailed")); }); return () => { active = false; }; }, [escrow]);
  async function change(key: string, task: () => Promise<KnownModerator[]>, done: string) {
    if (busy) return;
    setBusy(key);
    setError("");
    setNotice("");
    await run(async () => { setList(await task()); setNotice(done); if (key === "add") setAddress(""); });
    setBusy("");
  }
  const add = (e: FormEvent) => { e.preventDefault(); if (address.trim()) void change("add", () => acceptModerator({ address: address.trim() }), t("storeModerators.added")); };
  const accepted = list?.filter(moderator => moderator.accepted) ?? [];
  const others = list?.filter(moderator => !moderator.accepted) ?? [];
  return <section className="ob-store-section ob-store-moderators" aria-labelledby="ob-store-moderators-title">
    <h2 id="ob-store-moderators-title">{t("storeModerators.title")}</h2>
    {!escrow ? <p className="ob-field-hint">{t("storeModerators.mainnetOnly")}</p> : <>
      <p className="ob-field-hint">{t("storeModerators.description")}</p>
      {!ownListings && <p className="ob-field-hint">{t("storeModerators.ownListingsNote")}</p>}
      {!list ? !error && <p role="status">{t("storeModerators.loading")}</p> : <>
        {accepted.length ? <ul className="ob-moderator-list" aria-label={t("storeModerators.acceptedList")}>{accepted.map(moderator => <li key={moderator.id}><ModeratorSummary moderator={moderator}/><button type="button" className="ob-text-link" disabled={!!busy} aria-label={t("storeModerators.removeAria", { name: moderator.name || t("storeModerators.moderatorFallback") })} onClick={() => void change(moderator.id, () => removeModerator(moderator.id), t("storeModerators.removed"))}>{busy === moderator.id ? t("storeModerators.removing") : t("bag.remove")}</button></li>)}</ul> : <p className="ob-moderator-none" role="status">{t("storeModerators.none")}</p>}
        {others.length > 0 && <><h3>{t("storeModerators.othersTitle")}</h3><ul className="ob-moderator-list" aria-label={t("storeModerators.knownList")}>{others.map(moderator => <li key={moderator.id}><ModeratorSummary moderator={moderator}/><button type="button" className="ob-secondary" disabled={!!busy} aria-label={t("storeModerators.acceptAria", { name: moderator.name || t("storeModerators.moderatorFallback") })} onClick={() => void change(moderator.id, () => acceptModerator({ id: moderator.id }), t("storeModerators.accepted"))}>{busy === moderator.id ? t("storeModerators.signing") : t("storeModerators.accept")}</button></li>)}</ul></>}
      </>}
      <form className="ob-moderator-add" onSubmit={add}>
        <label className="ob-field"><span>{t("storeModerators.addByAddress")}</span><input value={address} maxLength={96} placeholder={t("storeModerators.addressPlaceholder")} autoComplete="off" spellCheck={false} onChange={e => setAddress(e.target.value)}/></label>
        <button className="ob-secondary" disabled={!!busy || !address.trim()}>{busy === "add" ? t("storeModerators.checking") : t("storeModerators.add")}</button>
      </form>
      <p className="ob-field-hint">{t("storeModerators.addHint")}</p>
      {error && <p className="ob-form-error" role="alert">{error}</p>}
      {notice && <p className="ob-inline-notice" role="status">{notice}</p>}
    </>}
    {dialog}
  </section>;
}

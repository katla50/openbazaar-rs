import { useState, type FormEvent } from "react";
import { t } from "../i18n";
import { displayNameError, setVacation, storeImageChange, updateProfile, type ProfileChanges, type SellerProfile, type StoreImageField } from "../seller";
import { DirectoryListing } from "./DirectoryListing";
import { PageHeading } from "./PageHeading";
import { ImageUpload, MediaImage, useLockedAction } from "./SellerKit";
import { StoreModerators } from "./StoreModerators";
import { StorePayments } from "./StorePayments";

type Fields = Required<Omit<ProfileChanges, "shipsTo">> & { shipsTo: string };

function fieldsOf(profile: SellerProfile): Fields {
  return {
    name: profile.name,
    region: profile.region,
    tagline: profile.tagline,
    about: profile.about,
    avatar: profile.avatar,
    banner: profile.banner,
    shippingPolicy: profile.shippingPolicy,
    returnsPolicy: profile.returnsPolicy,
    processingTime: profile.processingTime,
    shipsTo: profile.shipsTo.join(", "),
  };
}

function TextField({ label, value, onChange, max, wide = false, multiline = false, placeholder }: { label: string; value: string; onChange: (value: string) => void; max: number; wide?: boolean; multiline?: boolean; placeholder?: string }) {
  return <label className={`ob-field ${wide ? "ob-field-wide" : ""}`}>
    <span>{label}</span>
    {multiline ? <textarea value={value} maxLength={max} placeholder={placeholder} onChange={e => onChange(e.target.value)}/> : <input value={value} maxLength={max} placeholder={placeholder} onChange={e => onChange(e.target.value)}/>}
  </label>;
}

/** The storefront editor: what buyers see, signed by the node when saved. */
export function StoreSetup({ profile, onSaved, onViewStore }: { profile: SellerProfile; onSaved: (profile: SellerProfile, message: string, viewStore?: boolean) => void; onViewStore: () => void }) {
  const [fields, setFields] = useState(() => fieldsOf(profile));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { run, dialog } = useLockedAction(setError);
  const set = <K extends keyof Fields>(key: K) => (value: Fields[K]) => setFields(f => ({ ...f, [key]: value }));
  const first = !profile.setUp;
  const nameError = displayNameError(fields.name);
  async function keepImage(field: StoreImageField, hash: string | null) {
    set(field)(hash);
    if (!profile.setUp) return;
    await run(async () => {
      const next = await updateProfile(storeImageChange(field, hash));
      onSaved(next, t("storeSetup.saved"), false);
    });
  }
  async function pause(away: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    await run(async () => {
      const next = await setVacation(away);
      onSaved(next, next.away ? t("storeSetup.paused") : t("storeSetup.resumed"));
    });
    setBusy(false);
  }
  async function view() {
    if (profile.setUp && (fields.avatar !== profile.avatar || fields.banner !== profile.banner)) {
      setBusy(true);
      setError("");
      await run(async () => {
        const next = await updateProfile({ avatar: fields.avatar, banner: fields.banner });
        setFields(fieldsOf(next));
        onSaved(next, t("storeSetup.saved"));
      });
      setBusy(false);
      return;
    }
    onViewStore();
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (nameError) return;
    setBusy(true);
    setError("");
    const shipsTo = fields.shipsTo.split(/[\s,]+/).map(code => code.trim().toUpperCase()).filter(Boolean);
    await run(async () => {
      const next = await updateProfile({ ...fields, shipsTo });
      setFields(fieldsOf(next));
      onSaved(next, first ? t("storeSetup.opened") : t("storeSetup.saved"));
    });
    setBusy(false);
  }
  return <section className="ob-store-setup">
    <PageHeading title={first ? "storeSetup.setupTitle" : "nav.storeSettings"} description="storeSetup.description" action={profile.setUp ? <button className="ob-secondary" onClick={() => void view()}>{t("storeSetup.viewStore")}</button> : undefined}/>
    <form className="ob-store-form" onSubmit={e => void save(e)}>
      <div className="ob-store-images">
        <div className="ob-store-banner-edit">
          {fields.banner ? <MediaImage hash={fields.banner} alt={t("storeSetup.bannerAlt")} className="ob-store-banner-img"/> : <span className="ob-store-banner-empty">{t("storeSetup.noBanner")}</span>}
          <div className="ob-store-image-actions">
            <ImageUpload label={fields.banner ? t("storeSetup.changeBanner") : t("storeSetup.addBanner")} onUploaded={hash => keepImage("banner", hash)}/>
            {fields.banner && <button type="button" className="ob-text-link" onClick={() => void keepImage("banner", null)}>{t("bag.remove")}</button>}
          </div>
        </div>
        <div className="ob-store-avatar-edit">
          <span className="ob-store-avatar">{fields.avatar ? <MediaImage hash={fields.avatar} alt={t("storeSetup.avatarAlt")}/> : (fields.name.charAt(0) || "?")}</span>
          <ImageUpload label={fields.avatar ? t("storeSetup.changeAvatar") : t("storeSetup.addAvatar")} onUploaded={hash => keepImage("avatar", hash)}/>
          {fields.avatar && <button type="button" className="ob-text-link" onClick={() => void keepImage("avatar", null)}>{t("bag.remove")}</button>}
        </div>
      </div>
      <fieldset className="ob-store-section">
        <legend>{t("storeSetup.identity")}</legend>
        <div className="ob-field-grid">
          <TextField label={t("storeSetup.displayName")} value={fields.name} onChange={set("name")} max={64} placeholder={t("storeSetup.displayNamePlaceholder")}/>
        </div>
        <p className="ob-field-hint">{t("storeSetup.displayNameHint")}</p>
        <p className="ob-saved-name" role="status">{t("storeSetup.savedName", { name: profile.name })}</p>
        {nameError && <p className="ob-form-error" role="alert">{nameError}</p>}
      </fieldset>
      <fieldset className="ob-store-section">
        <legend>{t("storeSetup.aboutStore")}</legend>
        <div className="ob-field-grid">
          <TextField label={t("storeSetup.basedIn")} value={fields.region} onChange={set("region")} max={40} placeholder={t("storeSetup.regionPlaceholder")}/>
          <TextField label={t("storeSetup.tagline")} value={fields.tagline} onChange={set("tagline")} max={120} wide placeholder={t("storeSetup.taglinePlaceholder")}/>
          <TextField label={t("storeSetup.aboutLabel")} value={fields.about} onChange={set("about")} max={2000} wide multiline/>
        </div>
      </fieldset>
      <fieldset className="ob-store-section">
        <legend>{t("storeSetup.shippingReturns")}</legend>
        <div className="ob-field-grid">
          <TextField label={t("storeSetup.shipsTo")} value={fields.shipsTo} onChange={set("shipsTo")} max={400} placeholder={t("storeSetup.shipsToPlaceholder")}/>
          <TextField label={t("storeSetup.processingTime")} value={fields.processingTime} onChange={set("processingTime")} max={120} placeholder={t("storeSetup.processingPlaceholder")}/>
          <TextField label={t("storeSetup.shippingPolicy")} value={fields.shippingPolicy} onChange={set("shippingPolicy")} max={500} multiline placeholder={t("storeSetup.shippingPolicyPlaceholder")}/>
          <TextField label={t("storeSetup.returnsPolicy")} value={fields.returnsPolicy} onChange={set("returnsPolicy")} max={500} multiline placeholder={t("storeSetup.returnsPolicyPlaceholder")}/>
        </div>
      </fieldset>
      <StorePayments profile={profile} onChanged={(next, message) => onSaved(next, message, false)} />
      {profile.setUp ? <fieldset className="ob-store-section">
        <legend>{t("storeSetup.vacation")}</legend>
        <p className="ob-field-hint">{t("storeSetup.vacationHint")}</p>
        <button type="button" className="ob-secondary" disabled={busy} onClick={() => void pause(!profile.away)}>{profile.away ? t("storeSetup.endVacation") : t("storeSetup.pauseStore")}</button>
      </fieldset> : null}
      {error && <p className="ob-form-error" role="alert">{error}</p>}
      <div className="ob-form-actions">
        <button className="ob-primary" disabled={busy || nameError !== null}>{busy ? t("storeSetup.signing") : first ? t("storeSetup.openStore") : t("storeSetup.saveStore")}</button>
      </div>
    </form>
    {profile.setUp && <StoreModerators escrow={profile.network === "testnet4"} ownListings={profile.escrowAvailable}/>}
    {profile.setUp && <DirectoryListing/>}
    {dialog}
  </section>;
}

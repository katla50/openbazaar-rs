import { useState, type ReactNode } from "react";
import { t } from "../i18n";
import type { ListingHeader } from "../catalog";
import { CONTENT_TAGS, toggleHidden, type AdultMode, type SafetySettings, type SensitiveMode } from "../safety/filter";

export function SafetySettingsPanel({ settings, onChange, labelSources }: { settings: SafetySettings; onChange: (settings: SafetySettings) => void; labelSources?: ReactNode }) {
  const [draft, setDraft] = useState("");
  const hiddenCount = settings.hiddenStores.length + settings.hiddenListings.length;
  const addKeywords = (raw: string) => {
    const existing = new Set(settings.blockedKeywords.map(w => w.toLowerCase()));
    const added: string[] = [];
    for (const part of raw.split(",")) {
      const word = part.trim();
      if (!word || existing.has(word.toLowerCase())) continue;
      existing.add(word.toLowerCase());
      added.push(word);
    }
    setDraft("");
    if (added.length > 0) onChange({ ...settings, blockedKeywords: [...settings.blockedKeywords, ...added] });
  };
  const removeKeyword = (word: string) => {
    onChange({ ...settings, blockedKeywords: settings.blockedKeywords.filter(w => w !== word) });
  };
  return <section className="ob-settings-page" aria-labelledby="ob-safety-title">
    <header className="ob-settings-heading"><div className="ob-settings-eyebrow">{t("safety.eyebrow")}</div><h1 id="ob-safety-title">{t("safety.title")}</h1><p>{t("safety.description")}</p></header>
    <div className="ob-filter-privacy"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><span>{t("safety.privacy")}</span></div>
    <section className={`ob-settings-card ob-safe-mode ${settings.safeMode ? "is-enabled" : ""}`} aria-labelledby="ob-safe-mode-title">
      <div><div className="ob-setting-title"><h2 id="ob-safe-mode-title">{t("safety.safeMode")}</h2><span className="ob-setting-state">{settings.safeMode ? t("safety.on") : t("safety.off")}</span></div><p id="ob-safe-mode-help">{t("safety.safeModeHelp")}</p></div>
      <label className="ob-setting-switch"><input type="checkbox" role="switch" aria-label={t("safety.safeMode")} aria-describedby="ob-safe-mode-help" checked={settings.safeMode} onChange={e => onChange({ ...settings, safeMode: e.target.checked })}/><span aria-hidden="true"/></label>
    </section>
    {!settings.safeMode && <p className="ob-settings-notice" role="status">{t("safety.pausedNotice")}</p>}
    <div className="ob-settings-grid">
      <section className="ob-settings-card" aria-labelledby="ob-ratings-title"><header className="ob-settings-card-heading"><h2 id="ob-ratings-title">{t("safety.ratingsTitle")}</h2><p>{t("safety.ratingsDescription")}</p></header>
        <div className="ob-setting-row"><label htmlFor="ob-sensitive"><strong>{t("safety.sensitive")}</strong><span>{t("safety.sensitiveHelp")}</span></label><select id="ob-sensitive" aria-label={t("safety.sensitiveAria")} value={settings.sensitive} disabled={!settings.safeMode} onChange={e => onChange({ ...settings, sensitive: e.target.value as SensitiveMode })}><option value="hide">{t("safety.hide")}</option><option value="cover">{t("safety.cover")}</option><option value="show">{t("safety.show")}</option></select></div>
        <div className="ob-setting-row"><label htmlFor="ob-adult"><strong>{t("safety.adult")}</strong><span>{t("safety.adultHelp")}</span></label><select id="ob-adult" aria-label={t("safety.adultAria")} value={settings.adult} disabled={!settings.safeMode} onChange={e => onChange({ ...settings, adult: e.target.value as AdultMode })}><option value="hide">{t("safety.hide")}</option><option value="show">{t("safety.show")}</option></select></div>
        <p className="ob-settings-footnote">{t("safety.ratingsFootnote")}</p>
      </section>
      <section className="ob-settings-card" aria-labelledby="ob-tags-title"><header className="ob-settings-card-heading"><h2 id="ob-tags-title">{t("safety.tagsTitle")}</h2><p>{t("safety.tagsDescription")}</p></header>
        <div className="ob-tag-controls">{CONTENT_TAGS.map(tag => <label key={tag} className="ob-tag-setting"><span>{t(`safety.tag.${tag}`)}</span><span className="ob-setting-switch"><input type="checkbox" role="switch" aria-label={t("safety.hideTag", { tag: t(`safety.tag.${tag}`) })} checked={settings.tags[tag] === "hide"} disabled={!settings.safeMode} onChange={e => onChange({ ...settings, tags: { ...settings.tags, [tag]: e.target.checked ? "hide" : "show" } })}/><span aria-hidden="true"/></span></label>)}</div>
      </section>
    </div>
    <section className="ob-settings-card ob-keyword-card" aria-labelledby="ob-keywords-title">
      <div>
        <h2 id="ob-keywords-title">{t("safety.blockedWords")}</h2>
        <p>{t("safety.blockedWordsHelp")}</p>
      </div>
      <div className="ob-keyword-input">
        <div className="ob-keyword-row">
          <input
            id="ob-blocked-words"
            type="text"
            aria-label={t("safety.blockedWords")}
            value={draft}
            placeholder={t("safety.addWordPlaceholder")}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addKeywords(draft);
              }
            }}
          />
          <button type="button" className="ob-secondary ob-keyword-add" onClick={() => addKeywords(draft)} disabled={!draft.trim()}>{t("safety.add")}</button>
        </div>
        {settings.blockedKeywords.length > 0 && (
          <>
            <ul className="ob-keyword-chips" aria-label={t("safety.blockedListAria")}>
              {settings.blockedKeywords.map(word => (
                <li key={word} className="ob-keyword-chip">
                  <span>{word}</span>
                  <button type="button" className="ob-keyword-chip-remove" onClick={() => removeKeyword(word)} aria-label={t("safety.removeWord", { word })}>×</button>
                </li>
              ))}
            </ul>
            <span className="ob-settings-footnote">{t("safety.blockedCount", { count: settings.blockedKeywords.length })}</span>
          </>
        )}
      </div>
    </section>
    <details className="ob-settings-card ob-settings-disclosure"><summary><span><strong>{t("safety.hiddenTitle")}</strong><span>{t("safety.hiddenDescription")}</span></span><span className="ob-settings-count">{hiddenCount}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div className="ob-settings-disclosure-body"><p>{t("safety.hiddenNote")}</p>
      {hiddenCount === 0 ? <div className="ob-settings-empty">{t("safety.noHidden")}</div> : <ul className="ob-hidden-list">{settings.hiddenStores.map(item => <li key={item.id}><div><strong>{item.label}</strong><span>{t("safety.seller")}</span></div><button className="ob-secondary" onClick={() => onChange({ ...settings, hiddenStores: toggleHidden(settings.hiddenStores, item) })} aria-label={t("safety.unhideSeller", { label: item.label })}>{t("safety.unhide")}</button></li>)}{settings.hiddenListings.map(item => <li key={item.id}><div><strong>{item.label}</strong><span>{t("safety.listing")}</span></div><button className="ob-secondary" onClick={() => onChange({ ...settings, hiddenListings: toggleHidden(settings.hiddenListings, item) })} aria-label={t("safety.unhideListing", { label: item.label })}>{t("safety.unhide")}</button></li>)}</ul>}
    </div></details>
    {labelSources && <details className="ob-settings-card ob-settings-disclosure"><summary><span><strong>{t("safety.labelSources")}</strong><span>{t("safety.labelSourcesDescription")}</span></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div className="ob-settings-disclosure-body">{labelSources}</div></details>}
  </section>;
}

export function HideActions({ listing, settings, onChange }: { listing: ListingHeader; settings: SafetySettings; onChange: (settings: SafetySettings) => void }) {
  return <div className="ob-hide-actions">
    <button className="ob-text-link" onClick={() => onChange({ ...settings, hiddenListings: toggleHidden(settings.hiddenListings, { id: listing.hash, label: listing.title }) })}>{t("safety.hideThisListing")}</button>
    <button className="ob-text-link" onClick={() => onChange({ ...settings, hiddenStores: toggleHidden(settings.hiddenStores, { id: listing.storeId, label: listing.seller }) })}>{t("safety.hideThisSeller")}</button>
  </div>;
}

export function SafetyInterstitial({ reason, onShow, onBack, backLabel = t("safety.backToProducts") }: { reason: string; onShow: () => void; onBack: () => void; backLabel?: string }) {
  return <div className="ob-empty" role="alert">
    <h2>{t("safety.interstitialTitle")}</h2>
    <p>{t("safety.interstitialReason", { reason })}</p>
    <div className="ob-empty-actions"><button className="ob-secondary" onClick={onShow}>{t("safety.showListing")}</button><button className="ob-primary" onClick={onBack}>{backLabel}</button></div>
  </div>;
}

export function CoveredCard({ reason, onShow }: { reason: string; onShow: () => void }) {
  return <article className="ob-product-card ob-covered-card">
    <p>{t("safety.covered", { reason })}</p>
    <button className="ob-secondary" onClick={onShow}>{t("safety.show")}</button>
  </article>;
}

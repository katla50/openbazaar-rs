import { useState } from "react";
import { t } from "../i18n";
import { setLabelers, type LabelerState } from "../catalog";

/** Follow or unfollow labelers by key. The node fetches and verifies their sets; this device decides what to do with the labels. */
export function LabelersPanel({ state, onState }: { state: LabelerState | null; onState: (state: LabelerState) => void }) {
  const [key, setKey] = useState("");
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const followed = state?.labelers ?? [];

  async function save(next: { key: string; url?: string | null }[]) {
    if (busy || !state) return;
    setBusy(true);
    setStatus(t("labelers.saving"));
    try {
      onState(await setLabelers(next));
      setStatus("");
      setKey("");
      setUrl("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : t("labelers.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const current = followed.map(l => ({ key: l.key, url: l.url }));
  const follow = (next: { key: string; url?: string | null }) => void save([...current.filter(l => l.key !== next.key), next]);
  const unfollow = (target: string) => void save(current.filter(l => l.key !== target));

  return <section className="ob-labelers-panel" aria-label={t("safety.labelSources")}>
    <p>{t("labelers.description")}</p>
    {state === null ? <p className="ob-settings-notice" role="status">{t("labelers.readFailed")}</p> : null}
    {followed.length === 0 ? <div className="ob-settings-empty">{t("labelers.none")}</div> : <ul className="ob-labeler-list">
      {followed.map(l => <li key={l.key}><div><strong>{l.name ?? t("labelers.unknown")}</strong><code title={l.key}>{l.key}</code>{l.url && <span>{l.url}</span>}{l.sequence !== null && <span>{t("labelers.labelSet", { sequence: l.sequence })}</span>}{l.error && <p className="ob-form-error">{l.error}</p>}</div><button className="ob-secondary" disabled={busy} onClick={() => unfollow(l.key)}>{t("labelers.unfollow")}</button></li>)}
    </ul>}
    {state?.samples.filter(s => !followed.some(l => l.key === s.key)).map(s => <div key={s.key} className="ob-labeler-sample"><div><span className="ob-settings-footnote">{t("labelers.sampleSource")}</span><strong>{s.name}</strong><code title={s.key}>{s.key.slice(0, 16)}…</code></div><button className="ob-secondary" disabled={busy} onClick={() => follow({ key: s.key })}>{t("labelers.followName", { name: s.name })}</button></div>)}
    <form className="ob-labeler-form" onSubmit={e => { e.preventDefault(); if (/^[a-f0-9]{64}$/i.test(key)) follow({ key, url: url || null }); }}>
      <h3>{t("labelers.addTitle")}</h3><div className="ob-labeler-form-grid">
        <label className="ob-field"><span>{t("labelers.key")}</span><input value={key} onChange={e => setKey(e.target.value.trim())} placeholder={t("labelers.keyPlaceholder")} pattern="[a-fA-F0-9]{64}" required spellCheck={false} autoCapitalize="none"/></label>
        <label className="ob-field"><span>{t("labelers.sourceAddress")} <small>{t("labelers.optional")}</small></span><input value={url} onChange={e => setUrl(e.target.value.trim())} placeholder={t("labelers.urlPlaceholder")} type="url"/><small>{t("labelers.urlHint")}</small></label>
      </div><button className="ob-primary" disabled={!/^[a-f0-9]{64}$/i.test(key) || busy || !state}>{t("labelers.followSource")}</button>
    </form>
    {status ? <p className="ob-settings-footnote" role="status">{status}</p> : null}
  </section>;
}

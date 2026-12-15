import { useState, type FormEvent } from "react";
import { t } from "../i18n";
import { followStore } from "../follows";
import { followAddress, followOutcome, refusal, storeAddress } from "../storeAddress";
import { Dialog } from "./WalletLock";

const STORE_KEY = /^[0-9a-f]{64}$/i;

/** Follow a store by its 64-hex key or its node's address. `onFollowed` says what happened; the dialog closes after it. */
export function FollowStoreDialog({ onClose, onFollowed }: { onClose: () => void; onFollowed: (message: string) => void }) {
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const text = pasted.trim();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !text) return;
    const url = STORE_KEY.test(text) ? null : storeAddress(text);
    if (!STORE_KEY.test(text) && !url) return setError(t("followStoreDialog.notAStore"));
    setBusy(true);
    setError("");
    try {
      if (url) {
        const outcome = followOutcome(await followAddress(url), url);
        if (!outcome.ok) return setError(outcome.message);
        onFollowed(outcome.message);
      } else {
        await followStore(text.toLowerCase());
        onFollowed(t("followStoreDialog.saved"));
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? refusal(e.message) : t("followAddress.failed"));
    } finally {
      setBusy(false);
    }
  }
  return <Dialog label={t("followStoreDialog.title")} className="ob-directory-dialog" onCancel={busy ? () => undefined : onClose}>
    <form className="ob-directory-follow-form" onSubmit={event => void submit(event)}>
      <header>
        <h2>{t("followStoreDialog.title")}</h2>
        <p>{t("followStoreDialog.intro")}</p>
      </header>
      <label className="ob-field">
        <span>{t("followStoreDialog.keyOrAddress")}</span>
        <input data-dialog-autofocus aria-label={t("followStoreDialog.keyOrAddress")} value={pasted} spellCheck={false} autoCapitalize="off" autoComplete="off" placeholder="64 hex characters, or http://….onion" onChange={event => { setPasted(event.target.value); setError(""); }}/>
      </label>
      {busy && <p className="ob-page-intro" role="status">{t("followAddress.reaching")}</p>}
      {error && <p className="ob-form-error" role="alert">{error}</p>}
      <div className="ob-form-actions">
        <button type="button" className="ob-secondary" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
        <button type="submit" className="ob-primary" disabled={busy || !text}>{busy ? t("followAddress.following") : t("followAddress.followStore")}</button>
      </div>
    </form>
  </Dialog>;
}

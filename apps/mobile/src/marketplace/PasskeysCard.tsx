import { useEffect, useState } from "react";
import { t } from "../i18n";
import { createPasskey, fetchPasskeys, passkeysSupported, removePasskey, type Passkey, type PasskeyInfo } from "../homeNode/passkey";

const failed = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const when = (secs: number) => (secs ? new Date(secs * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : t("passkeys.unknownDate"));

/** The passkeys that sign a browser in on the node's web address. Renders nothing on an onion or a node without a web address. */
export function PasskeysCard() {
  const [info, setInfo] = useState<PasskeyInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const supported = passkeysSupported();
  useEffect(() => {
    if (supported) void fetchPasskeys().then(setInfo, () => setInfo(null));
  }, [supported]);
  if (!supported || !info?.enabled) return null;

  async function act(work: () => Promise<PasskeyInfo>, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setInfo(await work());
    } catch (err) {
      // Closing the device's passkey sheet is not an error worth showing.
      if (!(err instanceof DOMException && err.name === "NotAllowedError")) setError(failed(err, fallback));
    } finally {
      setBusy(false);
    }
  }
  async function remove(passkey: Passkey) {
    if (!window.confirm(t("passkeys.removeConfirm"))) return;
    await act(() => removePasskey(passkey.id), t("passkeys.removeFailed"));
    // This browser may have been one of them.
    void fetchPasskeys().catch(() => location.reload());
  }

  return <div className="ob-settings-card">
    <div className="ob-settings-card-heading">
      <h2>{t("passkeys.title")}</h2>
      <p>{t("passkeys.description")}</p>
    </div>
    {info.passkeys.length === 0
      ? <div className="ob-settings-empty">{t("passkeys.empty")}</div>
      : <ul className="ob-labeler-list ob-device-list">{info.passkeys.map(passkey => <li key={passkey.id}>
          <div>
            <strong>{passkey.name}</strong>
            <span>{t("passkeys.created", { when: when(passkey.addedAt) })}</span>
          </div>
          <button className="ob-secondary" disabled={busy} onClick={() => void remove(passkey)}>{t("passkeys.remove")}</button>
        </li>)}</ul>}
    <div className="ob-form-actions ob-device-actions">
      <button className="ob-primary" disabled={busy} onClick={() => void act(createPasskey, t("passkeys.createFailed"))}>{busy ? t("passkeys.waitingForDevice") : t("passkeys.create")}</button>
    </div>
    {error && <p className="ob-form-error" role="alert">{error}</p>}
  </div>;
}

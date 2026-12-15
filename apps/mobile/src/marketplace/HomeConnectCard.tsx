import { useEffect, useState, type FormEvent } from "react";
import { t } from "../i18n";
import { fetchHomeLink, forgetHome, shortAddress, startHomePairing, waitHomePairing, type HomeLink, type HomePairing } from "../homeNode/api";
import { nodeTarget, switchTarget } from "../homeNode/transport";
import { Sas } from "./HomePairingParts";

const failed = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const when = (secs: number) => (secs ? new Date(secs * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : t("homeConnect.never"));

/** Connect this app to a home node: words or link, compare the emoji, approve on the node. */
export function HomeConnectCard() {
  const [link, setLink] = useState<HomeLink | null>(null);
  const [waiting, setWaiting] = useState<HomePairing | null>(null);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState(() => t("homeConnect.defaultName"));
  const [busy, setBusy] = useState(false);
  const target = nodeTarget();
  useEffect(() => { void fetchHomeLink().then(setLink, e => setError(failed(e, t("homeConnect.appUnreachable")))); }, []);

  useEffect(() => {
    if (!waiting) return;
    let active = true;
    void (async () => {
      while (active) {
        try {
          const answer = await waitHomePairing(waiting.requestId);
          if (!active) return;
          if (answer.state === "pending") continue;
          if (answer.state === "approved") {
            setLink(answer.link);
            setCode("");
          } else {
            setError(answer.state === "rejected" ? t("homeConnect.rejected") : t("homeConnect.expired"));
          }
        } catch (err) {
          if (active) setError(failed(err, t("homeConnect.stoppedAnswering")));
        }
        if (active) setWaiting(null);
        return;
      }
    })();
    return () => { active = false; };
  }, [waiting]);

  async function connect(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setWaiting(await startHomePairing(code, name));
    } catch (err) {
      setError(failed(err, t("homeConnect.unreachable")));
    } finally {
      setBusy(false);
    }
  }

  async function forget() {
    if (busy || !window.confirm(t("homeConnect.forgetConfirm"))) return;
    setBusy(true);
    try {
      setLink(await forgetHome());
      if (target === "home") switchTarget("local");
    } catch (err) {
      setError(failed(err, t("homeConnect.forgetFailed")));
    } finally {
      setBusy(false);
    }
  }

  return <div className="ob-settings-card">
    <div className="ob-settings-card-heading">
      <h2>{t("homeConnect.title")}</h2>
      <p>{t("homeConnect.description")}</p>
    </div>
    {link?.paired ? <div className="ob-home-link">
      <div className="ob-home-link-row">
        <span className={`ob-status-dot ${target === "home" ? "" : "is-loading"}`} aria-hidden="true"/>
        <div>
          <strong>{target === "home" ? t("homeConnect.managingHome") : t("homeConnect.homePaired")}</strong>
          <span>{link.onion && <><code title={link.onion}>{shortAddress(link.onion)}</code> · </>}{t("homeConnect.pairedMeta", { name: link.name, when: when(link.pairedAt) })}</span>
        </div>
      </div>
      <div className="ob-form-actions">
        {target === "home"
          ? <button className="ob-secondary" onClick={() => switchTarget("local")}>{t("homeConnect.useThisComputer")}</button>
          : <button className="ob-primary" onClick={() => switchTarget("home")}>{t("homeConnect.manageHome")}</button>}
        <button className="ob-secondary" disabled={busy} onClick={() => void forget()}>{t("homeConnect.forgetHome")}</button>
      </div>
    </div> : waiting ? <div className="ob-home-connect" role="status">
      <Sas sas={waiting.sas} names={waiting.sasNames}/>
      <p>{t("homeConnect.compareBody")}</p>
      <p className="ob-settings-footnote">{t("homeConnect.waiting")}</p>
      <div className="ob-form-actions"><button className="ob-secondary" onClick={() => setWaiting(null)}>{t("common.cancel")}</button></div>
    </div> : <form className="ob-home-connect" onSubmit={e => void connect(e)}>
      <label className="ob-field ob-field-wide"><span>{t("homeConnect.pairingCode")}</span>
        <input value={code} onChange={e => setCode(e.target.value)} placeholder={t("homeConnect.codePlaceholder")} autoComplete="off" autoCapitalize="none" spellCheck={false} required/>
        <small>{t("homeConnect.codeHelpBefore")} <code>ob-node pair</code>{t("homeConnect.codeHelpAfter")}</small>
      </label>
      <label className="ob-field"><span>{t("homeConnect.nameDevice")}</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={40} required/>
      </label>
      <div className="ob-form-actions">
        <button className="ob-primary" disabled={busy || !code.trim()}>{busy ? t("homeConnect.connectingPrivately") : t("homeConnect.connect")}</button>
      </div>
      {busy && <p className="ob-settings-footnote" role="status">{t("homeConnect.torNote")}</p>}
    </form>}
    {error && <p className="ob-form-error" role="alert">{error}</p>}
  </div>;
}

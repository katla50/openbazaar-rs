import { useCallback, useEffect, useState } from "react";
import { t } from "../i18n";
import {
  createBrowserCredential,
  createPairingCode,
  decidePending,
  fetchDevices,
  fetchPairing,
  fetchPending,
  fetchRemoteStatus,
  revokeDevice,
  type BrowserCredential,
  type PairingCode,
  type PairingOnion,
  type PendingDevice,
  type RemoteDevice,
  type RemoteStatus,
} from "../homeNode/api";
import { torWarning } from "../homeNode/torHealth";
import { nodeTarget, servedByHomeNode, signOut } from "../homeNode/transport";
import { BrowserCredentialOffer, PairingOffer, Sas } from "./HomePairingParts";
import { CopyPaymentValue } from "./NodePayments";
import { Dialog } from "./WalletLock";

const failed = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const when = (secs: number) => (secs ? new Date(secs * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : t("homeDevices.never"));
const platformLabel = (platform: string) => {
  if (platform === "ios") return "iPhone";
  if (platform === "android") return "Android";
  if (platform === "desktop") return t("homeDevices.platform.desktop");
  if (platform === "browser") return t("homeDevices.platform.browser");
  return platform;
};
const VIA_KEYS: Record<string, string> = { tor: "homeDevices.via.tor", lan: "homeDevices.via.lan", local: "homeDevices.via.local", web: "homeDevices.via.web" };
const viaLabel = (via: string) => (VIA_KEYS[via] ? t(VIA_KEYS[via]) : via);

/** The devices of the node in use: waiting approvals, the list, pairing, removal. */
export function HomeDevicesCard({ presentation = "default" }: { presentation?: "default" | "desk" }) {
  const served = servedByHomeNode();
  const remoteTarget = served || nodeTarget() === "home";
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [devices, setDevices] = useState<RemoteDevice[] | null>(null);
  const [pending, setPending] = useState<PendingDevice[]>([]);
  const [offer, setOffer] = useState<{ code: PairingCode; expires: number; onion: PairingOnion; since: number } | null>(null);
  const [credential, setCredential] = useState<BrowserCredential | null>(null);
  // The name being typed for a new Tor Browser, or null while that form is closed.
  const [naming, setNaming] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const [nextStatus, nextDevices, nextPending] = await Promise.all([fetchRemoteStatus(), fetchDevices(), fetchPending()]);
      setStatus(nextStatus);
      setDevices(nextDevices);
      setPending(nextPending);
      setError("");
    } catch (err) {
      setError(failed(err, t("homeDevices.readFailed")));
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!offer) return;
    const poll = () => void fetchPairing().then(({ pending, codes }) => {
      setPending(pending);
      const now = codes.find(code => code.codeId === offer.code.codeId);
      if (!now || now.onion === offer.onion) return;
      // The node starts the code's ten minutes when it stops holding the code for its onion.
      const expires = offer.onion === "publishing" ? Date.now() + now.expiresInSecs * 1000 : offer.expires;
      setOffer(shown => (shown === offer ? { ...offer, onion: now.onion, expires } : shown));
    }, () => undefined);
    const timer = setInterval(poll, offer.onion === "publishing" ? 2000 : 4000);
    return () => clearInterval(timer);
  }, [offer]);

  async function act(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(failed(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  const pairAnother = () => act(async () => {
    const code = await createPairingCode();
    setCredential(null);
    setOffer({ code, expires: Date.now() + code.expiresInSecs * 1000, onion: code.onion, since: Date.now() });
  }, t("homeDevices.pairFailed"));

  const browser = (name: string) => act(async () => {
    setOffer(null);
    setCredential(await createBrowserCredential(name));
    setNaming(null);
    await refresh();
  }, t("homeDevices.credentialFailed"));

  const decide = (request: PendingDevice, approve: boolean) => act(async () => {
    await decidePending(request.requestId, approve);
    if (approve) setOffer(null);
    await refresh();
  }, t("homeDevices.answerFailed"));

  const remove = (device: RemoteDevice) => act(async () => {
    const others = devices?.filter(d => d.pairedBy === device.id).length ?? 0;
    const lead = device.thisDevice ? t("homeDevices.removeThisDevice") : t("homeDevices.removeDevice", { name: device.name });
    if (!window.confirm(others ? t("homeDevices.removeWithPaired", { lead }) : lead)) return;
    const rotate = !device.thisDevice && window.confirm(t("homeDevices.rotateOnion"));
    setDevices(await revokeDevice(device.id, rotate));
    if (device.thisDevice && served) {
      signOut();
      location.reload();
    }
  }, t("homeDevices.removeFailed"));

  const nameOf = (id: string | null) => (!id ? t("homeDevices.nameNodeItself") : id.startsWith("passkey:") ? t("homeDevices.namePasskey") : devices?.find(d => d.id === id)?.name ?? t("homeDevices.nameRemovedDevice"));
  const setupFlow = <>
    {naming !== null && <form className="ob-pairing-offer" aria-label={t("homeDevices.setupTor")} onSubmit={e => { e.preventDefault(); void browser(naming.trim()); }}>
      <div>
        <h3>{t("homeDevices.setupTor")}</h3>
        <label className="ob-field"><span>{t("homeDevices.nameBrowser")}</span>
          <input value={naming} onChange={e => setNaming(e.target.value)} autoComplete="off" autoFocus/>
        </label>
        <div className="ob-form-actions">
          <button type="submit" className="ob-primary" disabled={busy || !naming.trim()}>{t("homeDevices.createKeys")}</button>
          <button type="button" className="ob-secondary" disabled={busy} onClick={() => setNaming(null)}>{t("common.cancel")}</button>
        </div>
      </div>
    </form>}
    {offer && <PairingOffer code={offer.code} expires={offer.expires} onion={offer.onion} since={offer.since} onDone={() => { setOffer(null); void refresh(); }}/>}
    {credential && <BrowserCredentialOffer credential={credential} onDone={() => setCredential(null)}/>}
  </>;
  // On the desk the pairing code is in a modal dialog, which covers the card: show the requests in it.
  const requests = pending.map(request => <div key={request.requestId} className="ob-pairing-offer" role="group" aria-label={t("homeDevices.wantsPairAria", { name: request.name })}>
    <div>
      <h3>{t("homeDevices.wantsPair", { name: request.name, platform: platformLabel(request.platform) })}</h3>
      <Sas sas={request.sas} names={request.sasNames}/>
      <p>{t("homeDevices.approveHint")}</p>
      <div className="ob-form-actions">
        <button className="ob-primary" disabled={busy} onClick={() => void decide(request, true)}>{t("homeDevices.approve")}</button>
        <button className="ob-secondary" disabled={busy} onClick={() => void decide(request, false)}>{t("homeDevices.reject")}</button>
      </div>
    </div>
  </div>);
  const torTrouble = torWarning(status?.tor ?? null, when);
  return <div className={`ob-settings-card ${presentation === "desk" ? "ob-moderator-devices" : ""}`}>
    <div className="ob-settings-card-heading">
      <h2>{presentation === "desk" ? t("homeDevices.pairedDevices") : remoteTarget ? t("homeDevices.devicesHome") : t("homeDevices.devicesThis")}</h2>
      <p>{t("homeDevices.description")}</p>
    </div>
    {status && !status.enabled && <p className="ob-settings-notice">{t("homeDevices.remoteOffPrefix")} <code>ob-node serve --remote --lan</code>{t("homeDevices.remoteOffSuffix")}</p>}
    {status?.moving && <p className="ob-settings-notice">{t("homeDevices.moving")}</p>}
    {torTrouble && <p className="ob-settings-notice" role="status">{torTrouble}</p>}
    {status?.onion && <CopyPaymentValue label={t("homeDevices.onionAddress")} value={`http://${status.onion}/`}/>}
    {!(presentation === "desk" && offer) && requests}
    {devices === null ? null : devices.length === 0
      ? <div className="ob-settings-empty">{t("homeDevices.noDevices")}</div>
      : <ul className="ob-labeler-list ob-device-list">{devices.map(device => <li key={device.id}>
          <div>
            <strong>{device.name}{device.thisDevice && <span className="ob-device-tag">{t("homeDevices.thisDevice")}</span>}</strong>
            <span>{t("homeDevices.deviceMeta", { platform: platformLabel(device.platform), paired: when(device.pairedAt), by: nameOf(device.pairedBy), seen: when(device.lastSeen), via: device.lastVia ? ` ${viaLabel(device.lastVia)}` : "", push: device.push ? t("homeDevices.pushOn") : t("homeDevices.pushOff") })}</span>
            <code>{device.id}</code>
          </div>
          <button className="ob-secondary" disabled={busy} onClick={() => void remove(device)}>{t("homeDevices.remove")}</button>
        </li>)}</ul>}
    {status?.enabled && <div className="ob-form-actions ob-device-actions">
      <button className="ob-primary" disabled={busy} onClick={() => void pairAnother()}>{t("homeDevices.pairNewDevice")}</button>
      {status.webShop && <button className="ob-secondary" disabled={busy} onClick={() => setNaming("Tor Browser")}>{t("homeDevices.setupTor")}</button>}
      <button className="ob-secondary" disabled={busy} onClick={() => void refresh()}>{t("homeDevices.refresh")}</button>
    </div>}
    {presentation === "desk" ? (naming !== null || offer || credential) && <Dialog className="ob-moderator-dialog" label={credential ? t("homeDevices.browserKeysDialog") : offer ? t("homeDevices.pairNewDevice") : t("homeDevices.setupTor")} onCancel={() => { if (!busy) { setNaming(null); setOffer(null); setCredential(null); } }}>
      {setupFlow}
      {offer && requests}
      {error && <p className="ob-form-error" role="alert">{error}</p>}
    </Dialog> : setupFlow}
    {error && <p className="ob-form-error" role="alert">{error}</p>}
  </div>;
}

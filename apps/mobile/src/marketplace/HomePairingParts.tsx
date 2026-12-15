import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { t } from "../i18n";
import type { BrowserCredential, PairingCode, PairingOnion } from "../homeNode/api";
import { CopyPaymentValue } from "./NodePayments";

/** The four emoji both screens show while a device pairs. */
export function Sas({ sas, names }: { sas: string[]; names: string[] }) {
  return <ol className="ob-sas" aria-label={t("homePairing.checkEmoji", { names: names.join(", ") })}>
    {sas.map((emoji, i) => <li key={i}><span aria-hidden="true">{emoji}</span><small>{names[i]}</small></li>)}
  </ol>;
}

function useCountdown(expires: number): number {
  const [left, setLeft] = useState(() => Math.max(0, Math.round((expires - Date.now()) / 1000)));
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(0, Math.round((expires - Date.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [expires]);
  return left;
}

const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

function useElapsed(since: number): number {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSecs(Math.max(0, Math.floor((Date.now() - since) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return secs;
}

/**
 * A new code, once a phone can reach it. Over Tor a code is reached at an onion address made for it, which takes a while to
 * appear: until the node has reached that address itself (`onion` is "publishing") the QR and words are held back, unless the
 * link also works on the node's local network. "slow": the node gave up waiting, and the code is shown with a warning.
 */
export function PairingOffer({ code, expires, onion, since, onDone }: { code: PairingCode; expires: number; onion: PairingOnion; since: number; onDone: () => void }) {
  const [qr, setQr] = useState("");
  const left = useCountdown(expires);
  const waited = useElapsed(since);
  useEffect(() => {
    let active = true;
    void QRCode.toString(code.link, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#063853", light: "#ffffff" } }).then(svg => { if (active) setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); }, () => undefined);
    return () => { active = false; };
  }, [code.link]);
  if (onion === "publishing" && !code.lan) return <div className="ob-pairing-offer" role="group" aria-label={t("homePairing.newCodeAria")}>
    <div>
      <h3>{t("homePairing.publishingTitle", { clock: clock(waited) })}</h3>
      <p role="status">{t("homePairing.publishingBody")}</p>
      <button className="ob-text-link" onClick={onDone}>{t("common.cancel")}</button>
    </div>
  </div>;
  return <div className="ob-pairing-offer" role="group" aria-label={t("homePairing.newCodeAria")}>
    {qr && <img src={qr} width={208} height={208} alt={t("homePairing.qrAlt")}/>}
    <div>
      <h3>{left > 0 ? t("homePairing.pairWithin", { clock: clock(left) }) : t("homePairing.expired")}</h3>
      {onion === "slow" && <p role="note">{t("homePairing.slowNote")}</p>}
      {onion === "publishing" && <p role="note">{t("homePairing.publishingNote", { clock: clock(waited) })}</p>}
      <p>{t("homePairing.instructions")}</p>
      <ol className="ob-pair-words">{code.words.map((word, i) => <li key={i}>{word}</li>)}</ol>
      <CopyPaymentValue label={t("homePairing.pairingLink")} value={code.link}/>
      <button className="ob-text-link" onClick={onDone}>{t("common.done")}</button>
    </div>
  </div>;
}

export function BrowserCredentialOffer({ credential, onDone }: { credential: BrowserCredential; onDone: () => void }) {
  return <div className="ob-pairing-offer" role="group" aria-label={t("homePairing.torCredentialAria")}>
    <div>
      <h3>{t("homePairing.setupTor")}</h3>
      <p>{t("homePairing.torBody")}</p>
      {credential.onion && <CopyPaymentValue label={t("walletLock.address")} value={`http://${credential.onion}/`}/>}
      <CopyPaymentValue label={t("homePairing.onionKey")} value={credential.discoverySecret}/>
      <CopyPaymentValue label={t("homePairing.accessKey")} value={credential.accessKey}/>
      <button className="ob-text-link" onClick={onDone}>{t("common.done")}</button>
    </div>
  </div>;
}

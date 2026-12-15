import { useRef, useState } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import { servedByHomeNode, signOut } from "../homeNode/transport";
import { canDecide, caseFeeText, denyDispute, disputeState, fetchDisputes, ruleDispute, type Dispute, type Party } from "../moderator";
import { CaseRefunds } from "./CaseRefunds";
import { DisputeShipment } from "./DisputeShipment";
import { useNodeResource } from "../useNodeResource";
import { isLocked, lockWallet } from "../walletLock";
import { HomeDevicesCard } from "./HomeDevicesCard";
import { ModeratorProfile } from "./ModeratorProfile";
import { CopyPaymentValue } from "./NodePayments";
import { PasskeysCard } from "./PasskeysCard";
import { Dialog, useLockState, WalletLockPanel } from "./WalletLock";

const failed = (e: unknown, fallback: string) => e instanceof Error && e.message ? e.message : fallback;
const partyName = (party: Party) => t(party === "vendor" ? "moderatorDesk.party.seller" : "moderatorDesk.party.buyer");
type Case = { id: string; letters: Dispute[]; resolved: boolean };
function casesOf(disputes: Dispute[]): Case[] {
  const groups = new Map<string, Dispute[]>();
  for (const letter of disputes) groups.set(letter.id, [...(groups.get(letter.id) ?? []), letter]);
  return [...groups].map(([id, letters]) => ({ id, letters, resolved: letters.some(letter => letter.ruled || letter.fee?.recused) || letters.every(letter => letter.denied) }));
}
const shortId = (id: string) => `${id.slice(0, 8)}…${id.slice(-6)}`;

/** A case workspace. Wallet administration and device access are secondary views. */
export function ModeratorDesk({ onShop }: { onShop: () => void }) {
  const lock = useLockState();
  const [section, setSection] = useState<"disputes" | "profile" | "access">("disputes");
  const resource = useNodeResource(fetchDisputes, 15000, section === "disputes");
  const [filter, setFilter] = useState("open");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [security, setSecurity] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [locking, setLocking] = useState(false);
  const [proposal, setProposal] = useState<Dispute | null>(null);
  const [action, setAction] = useState<"rule" | "deny">("rule");
  const [ruling, setRuling] = useState(false);
  const submitting = useRef(false);
  const [dark, setDark] = useState(() => document.documentElement.dataset.obTheme === "dark");
  const cases = casesOf(resource.data ?? []);
  const visible = cases.filter(item => filter === "all" || (filter === "resolved" ? item.resolved : !item.resolved));
  const selected = visible.find(item => item.id === selectedId) ?? visible[0];
  const openCount = cases.filter(item => !item.resolved).length;
  const unlocked = lock.data?.state === "unlocked" && !lock.error;
  const proposed = proposal && resource.data?.find(letter => letter.id === proposal.id && letter.favors === proposal.favors);
  const canRule = !!proposed && disputeState(proposed, resource.data ?? []) === "open" && canDecide(proposed) && unlocked && !resource.error && !resource.loading;

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try { await Promise.all([resource.refresh(), lock.refresh()]); }
    finally { setRefreshing(false); }
  }
  async function lockNow() {
    if (locking) return;
    setLocking(true);
    setError("");
    try { lock.update(await lockWallet()); }
    catch (err) { setError(failed(err, t("moderatorDesk.lockFailed"))); }
    finally { setLocking(false); }
  }
  async function confirmRuling() {
    if (!proposal || !canRule || submitting.current) return;
    submitting.current = true;
    setRuling(true);
    setError("");
    try {
      await (action === "deny" ? denyDispute : ruleDispute)(proposal);
      setProposal(null);
    } catch (err) {
      if (isLocked(err)) await lock.refresh();
      setError(isLocked(err) ? t("moderatorDesk.walletLockedAction") : failed(err, action === "deny" ? t("moderatorDesk.denyNotSent") : t("moderatorDesk.rulingNotSent")));
    } finally {
      await resource.refresh();
      submitting.current = false;
      setRuling(false);
    }
  }
  function appearance() {
    const next = !dark;
    document.documentElement.dataset.obTheme = next ? "dark" : "light";
    try { localStorage.setItem("ob-theme", next ? "dark" : "light"); } catch { /* Appearance can still change for this session. */ }
    setDark(next);
  }

  const workspaceActions = <><button className="ob-secondary" onClick={onShop}>{t("moderatorDesk.openMarketplace")}</button>{servedByHomeNode() && <button className="ob-text-link" onClick={() => { signOut(); location.reload(); }}>{t("moderatorDesk.signOut")}</button>}<button className="ob-moderator-theme" role="switch" aria-label={t("moderatorDesk.darkMode")} aria-checked={dark} onClick={appearance}>{dark ? t("moderatorDesk.lightMode") : t("moderatorDesk.darkMode")}</button></>;
  return <main className="ob-desk ob-moderator-workspace" id="ob-content">
    <div className="ob-moderator-inner">
      <header className="ob-moderator-topbar">
        <div className="ob-moderator-brand"><img src={dark ? "brand/ob-market-logo-256.png" : "brand/ob-market-logo-light.png"} width={34} height={34} alt=""/><strong>OpenBazaar<span>{t("moderatorDesk.workspace")}</span></strong></div>
        <div className="ob-moderator-top-actions is-desktop">{workspaceActions}</div>
        <details className="ob-moderator-mobile-menu"><summary>{t("moderatorDesk.menu")}</summary><div>{workspaceActions}<button className="ob-secondary" onClick={() => setSecurity(true)}>{t("moderatorDesk.walletSecurity")}</button></div></details>
      </header>
      <header className="ob-moderator-heading"><div><h1>{t("moderatorDesk.title")}</h1><p>{t("moderatorDesk.description")}</p></div><button className="ob-secondary" onClick={() => setSecurity(true)}>{t("moderatorDesk.walletSecurity")}</button></header>
      <div className="ob-moderator-status">
        <div><span className={`ob-status-dot ${unlocked ? "" : "is-loading"}`} aria-hidden="true"/><strong>{lock.error ? t("moderatorDesk.walletStatusUnavailable") : !lock.data ? t("moderatorDesk.checkingWallet") : unlocked ? t("moderatorDesk.readyToSign") : lock.data.state === "setup" ? t("moderatorDesk.walletSetupRequired") : t("moderatorDesk.walletLocked")}</strong><span>{unlocked ? t("moderatorDesk.signKeyNote") : t("moderatorDesk.reviewWhileLocked")}</span></div>
        {unlocked ? <button className="ob-text-link" disabled={locking} onClick={() => void lockNow()}>{locking ? t("moderatorDesk.locking") : t("moderatorDesk.lockWallet")}</button> : <button className="ob-text-link" onClick={() => setSecurity(true)}>{lock.data?.state === "setup" ? t("moderatorDesk.setUpWallet") : t("moderatorDesk.unlockWallet")}</button>}
      </div>
      {lock.data && !lock.data.backupConfirmed && <p className="ob-moderator-backup">{t("moderatorDesk.backupNotConfirmed")} <button className="ob-text-link" onClick={() => setSecurity(true)}>{t("moderatorDesk.reviewBackup")}</button></p>}
      {lock.error && <p className="ob-form-error" role="alert">{lock.error}</p>}
      {error && !proposal && <p className="ob-form-error" role="alert">{error}</p>}
      <nav className="ob-moderator-nav" aria-label={t("moderatorDesk.sectionsAria")}>
        <button aria-current={section === "disputes" ? "page" : undefined} onClick={() => setSection("disputes")}>{t("moderatorDesk.disputes")}{resource.data && <span>{t("moderatorDesk.openCount", { count: openCount })}</span>}</button>
        <button aria-current={section === "profile" ? "page" : undefined} onClick={() => setSection("profile")}>{t("moderatorDesk.profile")}</button>
        <button aria-current={section === "access" ? "page" : undefined} onClick={() => setSection("access")}>{t("moderatorDesk.accessDevices")}</button>
      </nav>
      {section === "access" ? <section className="ob-moderator-access" aria-label={t("moderatorDesk.accessAria")}><PasskeysCard/><HomeDevicesCard presentation="desk"/></section> : section === "profile" ? <ModeratorProfile unlocked={unlocked} onUnlock={() => setSecurity(true)}/> : <section className="ob-moderator-disputes" aria-label={t("moderatorDesk.disputeWorkspace")}>
        <header className="ob-case-toolbar"><div role="group" aria-label={t("moderatorDesk.filterCases")}>{["open", "resolved", "all"].map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === "open" ? t("moderatorDesk.open") : value === "resolved" ? t("moderatorDesk.resolved") : t("moderatorDesk.allCases")}{resource.data && <span>{value === "open" ? openCount : value === "resolved" ? cases.length - openCount : cases.length}</span>}</button>)}</div><button className="ob-secondary" disabled={refreshing || resource.loading} onClick={() => void refresh()}>{refreshing ? t("moderatorDesk.refreshing") : t("moderatorDesk.refreshDisputes")}</button></header>
        {resource.error && <p className="ob-form-error" role="alert">{resource.error} {t("moderatorDesk.staleWarning")}</p>}
        {resource.loading && !resource.data ? <p className="ob-case-empty" role="status">{t("moderatorDesk.loadingDisputes")}</p> : !resource.data || (resource.error && resource.data.length === 0) ? <div className="ob-case-empty"><h2>{t("moderatorDesk.unavailableTitle")}</h2><p>{t("moderatorDesk.unavailableText")}</p></div> : !visible.length ? <div className="ob-case-empty"><span className="ob-case-empty-mark" aria-hidden="true">—</span><h2>{filter === "open" ? t("moderatorDesk.noOpen") : t("moderatorDesk.noCasesView")}</h2><p>{cases.length ? t("moderatorDesk.otherCasesHint") : t("moderatorDesk.disputesAppear")}</p></div> : <div className={`ob-case-workspace ${visible.length > 1 ? "has-multiple" : ""}`}>
          <aside className="ob-case-queue" aria-label={t("moderatorDesk.caseQueue")}><p>{t("moderatorDesk.caseCount", { count: visible.length })}</p><ul>{visible.map(item => <li key={item.id}><button aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)}><strong>{t("moderatorDesk.caseTitle", { id: shortId(item.id) })}</strong><span>{t("moderatorDesk.letterCount", { count: item.letters.length })} · {item.resolved ? t("moderatorDesk.resolved") : t("moderatorDesk.awaitingReview")}</span><small>{item.letters.map(letter => partyName(letter.favors)).join(" · ")}</small></button></li>)}</ul></aside>
          {selected && <article className="ob-case-detail" aria-labelledby="ob-case-title"><header><div><span className="ob-case-eyebrow">{t("moderatorDesk.escrowDispute")}{selected.letters[0].builtIn ? ` · ${t("moderatorDesk.builtInModerator")}` : ""}</span><h2 id="ob-case-title">{t("moderatorDesk.caseTitle", { id: shortId(selected.id) })}</h2></div><span className={`ob-case-state ${selected.resolved ? "is-resolved" : ""}`}>{selected.resolved ? t("moderatorDesk.resolved") : t("moderatorDesk.awaitingReview")}</span></header>
            <p className="ob-case-verification">{t("moderatorDesk.verification")}</p>
            <details className="ob-case-identifiers"><summary>{t("moderatorDesk.references")}</summary><CopyPaymentValue label={t("moderatorDesk.escrowId")} value={selected.id}/>{[...new Set(selected.letters.map(letter => letter.outpoint))].map(outpoint => <CopyPaymentValue key={outpoint} label={t("moderatorDesk.fundingOutpoint")} value={outpoint}/>)}</details>
            <div className="ob-case-letters">{selected.letters.map(letter => {
              const state = disputeState(letter, resource.data ?? []);
              return <section className="ob-case-letter" key={`${letter.id}-${letter.favors}`} aria-label={t("moderatorDesk.statementAria", { party: partyName(letter.favors) })}><header><h3>{letter.favors === "buyer" ? t("moderatorDesk.buyerRefund") : t("moderatorDesk.sellerPayment")}</h3><span>{t("moderatorDesk.receivedBlock", { height: formatNumber(letter.receivedHeight) })}</span></header><p className="ob-case-memo">{letter.memo || t("moderatorDesk.noStatement")}</p>{letter.fee && <p className={`ob-case-fee ${letter.fee.overdue ? "is-overdue" : ""}`}>{caseFeeText(letter.fee)}</p>}
                <footer>{state === "open" && !canDecide(letter) ? <strong className="ob-case-outcome">{t("moderatorDesk.waitingFee", { party: partyName(letter.favors) })}</strong> : state === "open" ? <><button className="ob-secondary" disabled={!unlocked || !!resource.error || ruling} onClick={() => { setError(""); setAction("rule"); setProposal(letter); }}>{t("moderatorDesk.reviewRulingFor", { party: partyName(letter.favors) })}</button>{letter.fee && <button className="ob-text-link" disabled={!unlocked || !!resource.error || ruling} onClick={() => { setError(""); setAction("deny"); setProposal(letter); }}>{t("moderatorDesk.denyLetter")}</button>}</> : <strong className="ob-case-outcome">{state === "granted" ? t("moderatorDesk.ruledFor", { party: partyName(letter.favors) }) : state === "denied" ? t("moderatorDesk.deniedFinal") : state === "recused" ? t("moderatorDesk.recused") : t("moderatorDesk.closedByOther")}</strong>}</footer>
              </section>;
            })}</div>
            <CaseRefunds letters={selected.letters} all={resource.data ?? []} unlocked={unlocked && !resource.error} onDone={() => void resource.refresh()}/>
            <DisputeShipment key={selected.id} id={selected.id} tracking={selected.letters.map(letter => letter.tracking).find(Boolean) ?? null} onLooked={() => resource.refresh()}/>
            {!unlocked && !selected.resolved && <p className="ob-moderator-inline-note">{t("moderatorDesk.unlockBeforeRuling")}</p>}
            {!selected.resolved && <p className="ob-case-final-note">{t("moderatorDesk.finalNote")}</p>}
          </article>}
        </div>}
        <p className="ob-moderator-poll-note">{t("moderatorDesk.pollNote")}</p>
      </section>}
      {security && <Dialog label={t("moderatorDesk.walletSecurity")} className="ob-moderator-dialog" onCancel={() => setSecurity(false)}><h2>{t("moderatorDesk.walletSecurity")}</h2><WalletLockPanel lock={lock} purpose="moderator"/><div className="ob-form-actions"><button className="ob-secondary" onClick={() => setSecurity(false)}>{t("common.done")}</button></div></Dialog>}
      {proposal && action === "deny" && <Dialog label={t("moderatorDesk.confirmDenial")} className="ob-moderator-dialog" onCancel={() => { if (!ruling) setProposal(null); }}><h2>{t("moderatorDesk.denyTitle")}</h2><p>{t("moderatorDesk.denyQuestion", { party: partyName(proposal.favors), id: shortId(proposal.id) })}</p><p>{t("moderatorDesk.denyBody")}</p><p className="ob-moderator-inline-note">{t("moderatorDesk.signDenialNote")}</p>{!canRule && <p className="ob-form-error" role="alert">{!unlocked ? t("moderatorDesk.denialNeedsUnlock") : t("moderatorDesk.caseChanged")}</p>}{error && <p className="ob-form-error" role="alert">{error}</p>}<div className="ob-form-actions"><button className="ob-secondary" disabled={ruling} onClick={() => setProposal(null)}>{t("common.cancel")}</button><button className="ob-primary" disabled={ruling || !canRule} onClick={() => void confirmRuling()}>{ruling ? t("moderatorDesk.signingDenial") : t("moderatorDesk.confirmDenial")}</button></div></Dialog>}
      {proposal && action === "rule" && <Dialog label={t("moderatorDesk.confirmFinalRuling")} className="ob-moderator-dialog" onCancel={() => { if (!ruling) setProposal(null); }}><h2>{t("moderatorDesk.confirmFinalRuling")}</h2><p>{t("moderatorDesk.ruleQuestion", { party: partyName(proposal.favors), id: shortId(proposal.id) })}</p><p>{proposal.favors === "buyer" ? t("moderatorDesk.ruleBuyerBody") : t("moderatorDesk.ruleSellerBody")} {t("moderatorDesk.ruleFinalSuffix")}</p><p className="ob-moderator-inline-note">{t("moderatorDesk.signRulingNote")}</p>{!canRule && <p className="ob-form-error" role="alert">{!unlocked ? t("moderatorDesk.rulingNeedsUnlock") : t("moderatorDesk.caseChanged")}</p>}{error && <p className="ob-form-error" role="alert">{error}</p>}<div className="ob-form-actions"><button className="ob-secondary" disabled={ruling} onClick={() => setProposal(null)}>{t("common.cancel")}</button><button className="ob-primary" disabled={ruling || !canRule} onClick={() => void confirmRuling()}>{ruling ? t("moderatorDesk.signingRuling") : t("moderatorDesk.confirmRulingFor", { party: partyName(proposal.favors) })}</button></div></Dialog>}
    </div>
  </main>;
}

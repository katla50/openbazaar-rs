import { useState, type FormEvent } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import { canRecuse, quoteOwedRefund, quoteRecusal, recuseDispute, refundOwed, type Dispute, type OwedPayment, type Party, type RefundQuote } from "../moderator";
import { Dialog, FormError, Passphrase, useSubmit } from "./WalletLock";

const partyName = (party: Party) => t(party === "vendor" ? "moderatorDesk.party.seller" : "moderatorDesk.party.buyer");

type Pending = { quote: RefundQuote; title: string; note: string; confirm: (quote: string, passphrase: string) => Promise<unknown> };

/** Paying a filing fee back from this node's wallet: a recusal before any decision, or a payment the case does not keep. */
export function CaseRefunds({ letters, all, unlocked, onDone }: { letters: Dispute[]; all: Dispute[]; unlocked: boolean; onDone: () => void }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const { busy, error, run } = useSubmit();
  const paid = letters.find(letter => canRecuse(letter, all));
  const withFee = letters.find(letter => letter.fee);
  const owed = withFee?.fee?.owed ?? [];
  if (!paid && owed.length === 0) return null;
  const recuse = (letter: Dispute) => void run(async () => setPending({
    quote: await quoteRecusal(letter),
    title: t("caseRefunds.recuseTitle"),
    note: t("caseRefunds.recuseNote"),
    confirm: (quote, passphrase) => recuseDispute(letter, quote, passphrase),
  }), t("caseRefunds.quoteFailed"));
  const sendBack = (letter: Dispute, item: OwedPayment) => void run(async () => setPending({
    quote: await quoteOwedRefund(letter, item.payment),
    title: t("caseRefunds.sendBackTitle"),
    note: t("caseRefunds.sendBackNote"),
    confirm: (quote, passphrase) => refundOwed(letter, quote, passphrase),
  }), t("caseRefunds.quoteFailed"));
  return <section className="ob-case-refunds" aria-label={t("caseRefunds.ariaLabel")}>
    {paid && <>
      <p className="ob-page-intro">{t("caseRefunds.recuseIntro", { party: partyName(paid.fee?.paidBy ?? paid.favors) })}</p>
      <button className="ob-text-link" disabled={!unlocked || busy} onClick={() => recuse(paid)}>{busy && !pending ? t("caseRefunds.checking") : t("caseRefunds.recuseAction")}</button>
    </>}
    {withFee && owed.map(item => <p className="ob-page-intro" key={item.payment}>
      {t("caseRefunds.owedNote", { amount: formatNumber(item.amountSats), party: partyName(item.filer) })}{" "}
      <button className="ob-text-link" disabled={!unlocked || busy} onClick={() => sendBack(withFee, item)}>{t("caseRefunds.sendBack")}</button>
    </p>)}
    <FormError message={pending ? "" : error}/>
    {pending && <RefundDialog pending={pending} onCancel={() => setPending(null)} onDone={() => { setPending(null); onDone(); }}/>}
  </section>;
}

function RefundDialog({ pending, onCancel, onDone }: { pending: Pending; onCancel: () => void; onDone: () => void }) {
  const [passphrase, setPassphrase] = useState("");
  const { busy, error, run } = useSubmit();
  const { quote } = pending;
  return <Dialog label={pending.title} className="ob-moderator-dialog" onCancel={onCancel}>
    <form className="ob-spend-confirm" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => { await pending.confirm(quote.quote, passphrase); onDone(); }, t("caseRefunds.paybackFailed")); }}>
      <h2>{pending.title}</h2>
      <dl className="ob-spend-terms">
        <dt>{t("caseRefunds.payBack")}</dt><dd><strong>{formatNumber(quote.amountSats)} sats</strong> {t("caseRefunds.toParty", { party: partyName(quote.filer) })}</dd>
        {quote.address && <><dt>{t("walletLock.address")}</dt><dd>{quote.address}</dd></>}
        <dt>{t("walletLock.networkFee")}</dt><dd>{t("caseRefunds.feeLine", { fee: formatNumber(quote.feeSats), cap: formatNumber(quote.feeCapSats) })}</dd>
        <dt>{t("caseRefunds.total")}</dt><dd>{t("caseRefunds.totalLine", { total: formatNumber(quote.totalSats) })}</dd>
      </dl>
      <p className="ob-page-intro">{pending.note} {t("caseRefunds.expiryNote", { seconds: quote.expiresInSecs })}</p>
      <Passphrase label={t("walletLock.passphraseLabel")} value={passphrase} onChange={setPassphrase} autoFocus/>
      <FormError message={error}/>
      <div className="ob-form-actions">
        <button className="ob-secondary" type="button" onClick={onCancel}>{t("common.cancel")}</button>
        <button className="ob-primary" disabled={busy || !passphrase}>{busy ? t("caseRefunds.payingBack") : t("caseRefunds.confirmRefund")}</button>
      </div>
    </form>
  </Dialog>;
}

import { useState, type FormEvent } from "react";
import { t } from "../i18n";
import type { Follow } from "../seller";
import { fetchAddressFollows, followAddress, followOutcome, followProblem, NOT_AN_ADDRESS, refusal, storeAddress, unfollowAddress } from "../storeAddress";
import { useNodeResource } from "../useNodeResource";

function state(follow: Follow): string {
  if (follow.error) return followProblem(follow.error);
  return follow.storeId ? t("followAddress.listings", { count: follow.listings }) : t("followAddress.waitingNode");
}

/** Stores followed at their node's address: no directory, the seller hands the address over. */
export function FollowAddress({ onChanged }: { onChanged: (message: string) => void }) {
  const resource = useNodeResource(fetchAddressFollows, 15000);
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !pasted.trim()) return;
    const url = storeAddress(pasted);
    if (!url) return setError(NOT_AN_ADDRESS);
    setBusy(true);
    setError("");
    try {
      const follows = await followAddress(url);
      resource.update(follows);
      setPasted("");
      const outcome = followOutcome(follows, url);
      if (outcome.ok) onChanged(outcome.message);
      else setError(outcome.message);
    } catch (e) {
      setError(e instanceof Error ? refusal(e.message) : t("followAddress.failed"));
    } finally {
      setBusy(false);
    }
  }
  async function remove(url: string) {
    setBusy(true);
    setError("");
    try {
      resource.update(await unfollowAddress(url));
      onChanged(t("followAddress.stoppedFollowing"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("followAddress.failed"));
    } finally {
      setBusy(false);
    }
  }
  const follows = resource.data ?? [];
  return <section className="ob-settings-card ob-follow-address" aria-labelledby="ob-follow-address-title">
    <div className="ob-settings-card-heading"><h2 id="ob-follow-address-title">{t("followAddress.title")}</h2><p>{t("followAddress.intro")}</p></div>
    <form className="ob-follow-form" onSubmit={e => void submit(e)}>
      <label className="ob-field"><span>{t("directBrowse.storeAddress")}</span><input aria-label={t("directBrowse.storeAddress")} value={pasted} spellCheck={false} autoCapitalize="off" placeholder="http://….onion" onChange={e => setPasted(e.target.value)}/></label>
      <button className="ob-primary" disabled={busy || !pasted.trim()}>{busy ? t("followAddress.following") : t("followAddress.followStore")}</button>
    </form>
    {busy && <p className="ob-page-intro" role="status">{t("followAddress.reaching")}</p>}
    {(error || resource.error) && <p className="ob-form-error" role="alert">{error || resource.error}</p>}
    {follows.length > 0 && <ul className="ob-follow-list">{follows.map(follow => <li key={follow.url}>
      <span><strong>{follow.name ?? t("followAddress.notReached")}</strong><small>{follow.url}</small><small>{state(follow)}</small></span>
      <button className="ob-text-link" disabled={busy} onClick={() => void remove(follow.url)}>{t("followAddress.remove")}</button>
    </li>)}</ul>}
  </section>;
}

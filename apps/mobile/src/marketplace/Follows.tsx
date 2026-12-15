import { useState, type FormEvent } from "react";
import { t } from "../i18n";
import { fetchDirectory, followStore, unfollowStore, type DirectoryStore } from "../follows";
import { useNodeResource } from "../useNodeResource";
import { FollowAddress } from "./FollowAddress";

/** Stores this node already has, by name. One is added by a pasted key, or by its address ([FollowAddress]). */
export function Follows({ onChanged, onOpen }: { onChanged: (message: string) => void; onOpen?: (storeId: string) => void }) {
  const resource = useNodeResource(fetchDirectory, 15000);
  const [storeId, setStoreId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = storeId.trim();
  const ready = /^[0-9a-fA-F]{64}$/.test(key);
  async function change(task: () => Promise<DirectoryStore[]>, message: string) {
    setBusy(true);
    setError("");
    try {
      resource.update(await task());
      onChanged(message);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : t("follows.changeFailed"));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !ready) return;
    const saved = await change(
      () => followStore(key),
      t("follows.keySaved"),
    );
    if (saved) setStoreId("");
  }
  const stores = resource.data ?? [];
  const admitted = stores.filter(store => store.admitted);
  const rest = stores.filter(store => !store.admitted);
  const rows = (list: DirectoryStore[]) => <ul className="ob-follow-list">{list.map(store => <li key={store.storeId}>
    <span><strong>{store.name ?? t("follows.waitingForRecord")}</strong><small>{t("store.listingCount", { count: store.listings })}</small></span>
    <div className="ob-follow-actions">{onOpen ? <button className="ob-text-link" onClick={() => onOpen(store.storeId)}>{t("follows.browse")}</button> : null}{store.added ? <button className="ob-text-link" disabled={busy} onClick={() => void change(() => unfollowStore(store.storeId), t("follows.stopped"))}>{t("bag.remove")}</button> : null}</div>
  </li>)}</ul>;
  return <div className="ob-settings-page">
    <header className="ob-settings-heading"><h1>{t("follows.title")}</h1><p>{t("follows.description")}</p></header>
    <form className="ob-follow-form" onSubmit={e => void submit(e)}>
      <label className="ob-field"><span>{t("follows.storeKey")}</span><input aria-label={t("follows.storeKey")} value={storeId} spellCheck={false} autoCapitalize="off" placeholder={t("follows.storeKeyPlaceholder")} onChange={e => setStoreId(e.target.value)}/></label>
      <button className="ob-primary" disabled={busy || !ready}>{busy ? t("follows.adding") : t("follows.addStore")}</button>
    </form>
    {(error || resource.error) && <p className="ob-form-error" role="alert">{error || resource.error}</p>}
    {resource.loading && !resource.data ? <p role="status">{t("directory.loading")}</p> : !stores.length ? <p className="ob-page-intro">{t("follows.none")}</p> : <>
      {admitted.length > 0 && <section><h2 className="ob-admitted-heading">{t("follows.admitted")}</h2>{rows(admitted)}</section>}
      {rest.length > 0 && rows(rest)}
    </>}
    <FollowAddress onChanged={onChanged}/>
  </div>;
}

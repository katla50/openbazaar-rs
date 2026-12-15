import { useState } from "react";
import { t } from "../i18n";
import { fetchDirectory, followNotice, followStore, unfollowStore, type DirectoryStore } from "../follows";
import { useNodeResource } from "../useNodeResource";
import { Icon } from "./Marketplace";

/** The node's directory list, when a page already holds it for many buttons. */
export type SharedDirectory = { stores: DirectoryStore[] | null; onUpdate: (stores: DirectoryStore[]) => void };

/**
 * Follow or unfollow one store. It is drawn only for a store the node's
 * directory holds: the node says whether such a store is followed, and
 * following is what keeps it once the directory stops naming it.
 */
export function FollowButton({ storeId, onChanged, shared }: { storeId: string; onChanged: (message: string) => void; shared?: SharedDirectory }) {
  const own = useNodeResource(fetchDirectory, 0, !shared);
  const directory = shared ? { data: shared.stores, update: shared.onUpdate } : own;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const store = directory.data?.find(item => item.storeId === storeId);
  // Unfollowing a store the directory does not name takes it off the list. The name is kept so that can be undone here.
  const listed = store ? store.name || t("followButton.thisStore") : "";
  if (listed && listed !== name) setName(listed);
  if (!name) return null;
  const following = store?.added === true;
  async function toggle() {
    setBusy(true);
    setError("");
    try {
      const stores = await (following ? unfollowStore(storeId) : followStore(storeId));
      directory.update(stores);
      onChanged(followNotice(stores, storeId, name));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("followAddress.failed"));
    } finally {
      setBusy(false);
    }
  }
  return <div className="ob-follow">
    <button type="button" className="ob-secondary" aria-pressed={following} aria-label={following ? t("followButton.followingAria", { name }) : t("followButton.followAria", { name })} aria-busy={busy} disabled={busy} onClick={() => void toggle()}>
      {busy ? t("followButton.saving") : following ? <><Icon name="check" size={16}/>{t("followButton.following")}<span className="ob-follow-undo">{t("followButton.unfollow")}</span></> : t("followButton.follow")}
    </button>
    {error && <p className="ob-form-error" role="alert">{error}</p>}
  </div>;
}

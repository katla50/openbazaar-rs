import { useEffect, useState } from "react";
import { t } from "../i18n";
import { fetchStoreModerators, type KnownModerator } from "../moderators";
import { ModeratorSummary, useModeratorStyles } from "./ModeratorSummary";

/** The moderators one store accepts, for the buyer to pick from. `value` is the chosen key. */
export function ModeratorChoice({ storeId, seller, value, onChange }: { storeId: string; seller: string; value: string; onChange: (id: string) => void }) {
  useModeratorStyles();
  const [list, setList] = useState<KnownModerator[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { let active = true; fetchStoreModerators(storeId).then(next => { if (!active) return; setList(next); if (next.length && !next.some(moderator => moderator.id === value)) onChange(next[0].id); }, e => { if (active) setError(e instanceof Error ? e.message : t("moderatorChoice.loadFailed")); }); return () => { active = false; }; }, [storeId]);
  if (error) return <p className="ob-form-error" role="alert">{error}</p>;
  if (!list) return <p className="ob-moderator-choice-note" role="status">{t("moderatorChoice.loading", { seller })}</p>;
  if (!list.length) return <p className="ob-form-error" role="alert">{t("moderatorChoice.noVerified", { seller })}</p>;
  return <fieldset className="ob-moderator-choice">
    <legend>{t("moderatorChoice.legend", { seller })}</legend>
    <p className="ob-moderator-choice-note">{t("moderatorChoice.note", { seller })}</p>
    {list.map(moderator => <label key={moderator.id} className={`ob-moderator-option ${moderator.id === value ? "is-selected" : ""}`}><input type="radio" name={`moderator-${seller}`} checked={moderator.id === value} onChange={() => onChange(moderator.id)}/><ModeratorSummary moderator={moderator}/></label>)}
  </fieldset>;
}

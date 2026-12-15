import { useContext, useEffect, useState } from "react";
import { t } from "../i18n";
import { setRole, type Role, type SellerProfile } from "../seller";
import { ModeratorDeskLink } from "./HomeNodeGate";
import { usePairedNode } from "./NodePayments";
import { PairingDialog } from "./PairingDialog";
import { WalletLockPanel } from "./WalletLock";

/**
 * First run: protect the wallet, then choose to shop or to sell. Shown until
 * the node has a role; a buyer can open a store later from Settings.
 */
export function Onboarding({ onChosen }: { onChosen: (profile: SellerProfile) => void }) {
  const { lock } = usePairedNode();
  const openDesk = useContext(ModeratorDeskLink);
  const [busy, setBusy] = useState<Role | null>(null);
  const [error, setError] = useState("");
  const setup = lock.data?.state === "setup";
  // Stay on step 1 until the backup phrase is written down: the node leaves
  // `setup` as soon as the wallet exists, before the phrase has been shown.
  const [settingUp, setSettingUp] = useState(false);
  useEffect(() => { if (setup) setSettingUp(true); }, [setup]);
  async function choose(role: Role) {
    if (busy) return;
    setBusy(role);
    setError("");
    try {
      onChosen(await setRole(role));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("onboarding.saveFailed"));
      setBusy(null);
    }
  }
  return <main className="ob-onboarding" id="ob-content">
    <div className="ob-onboarding-inner">
      <header className="ob-onboarding-brand"><img src="brand/ob-market-logo-256.png" alt="" width={48} height={48}/><span>OpenBazaar</span>{openDesk && <button className="ob-text-link" onClick={openDesk}>{t("nav.moderatorDesk")}</button>}</header>
      <p className="ob-onboarding-step">{t("onboarding.step", { step: setup || settingUp || !lock.data ? 1 : 2 })}</p>
      {setup || settingUp || !lock.data ? <WalletLockPanel lock={lock} onBackupDone={() => setSettingUp(false)}/> : <section className="ob-role-choice" aria-labelledby="ob-role-title">
        <h1 id="ob-role-title">{t("onboarding.title")}</h1>
        <p>{t("onboarding.description")}</p>
        <div className="ob-role-options">
          <button className="ob-role-option" disabled={!!busy} onClick={() => void choose("buyer")}>
            <span className="ob-role-art is-shop" aria-hidden="true"/>
            <strong>{t("onboarding.shop")}</strong>
            <span>{t("onboarding.shopBody")}</span>
            <em>{busy === "buyer" ? t("onboarding.saving") : t("onboarding.startShopping")}</em>
          </button>
          <button className="ob-role-option is-sell" disabled={!!busy} onClick={() => void choose("seller")}>
            <span className="ob-role-art is-sell" aria-hidden="true"/>
            <strong>{t("onboarding.sell")}</strong>
            <span>{t("onboarding.sellBody")}</span>
            <em>{busy === "seller" ? t("onboarding.saving") : t("onboarding.setUpStore")}</em>
          </button>
        </div>
        {error && <p className="ob-form-error" role="alert">{error}</p>}
      </section>}
    </div>
    <PairingDialog/>
  </main>;
}

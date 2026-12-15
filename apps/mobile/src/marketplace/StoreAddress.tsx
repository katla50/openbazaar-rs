import { t } from "../i18n";
import { fetchOwnAddress } from "../storeAddress";
import { useNodeResource } from "../useNodeResource";
import { CopyPaymentValue } from "./NodePayments";

/** The address a seller hands to a buyer, and the one that only works on this computer. */
export function StoreAddress() {
  const resource = useNodeResource(fetchOwnAddress, 15000, true, address => !!address.onion);
  const address = resource.data;
  if (!address) return resource.error ? <p className="ob-form-error" role="alert">{resource.error}</p> : <p className="ob-meta" role="status">{t("storeAddress.loading")}</p>;
  return <>
    {address.onion ? <>
      <CopyPaymentValue label={t("storeAddress.title")} value={address.onion}/>
      <p className="ob-meta">{t("storeAddress.help")}</p>
    </> : <>
      <h3>{t("storeAddress.title")}</h3>
      <p className="ob-meta">{address.onTor ? t("storeAddress.starting") : t("storeAddress.noTor")}</p>
    </>}
    {address.local && <>
      <CopyPaymentValue label={t("storeAddress.localLabel")} value={address.local}/>
      <p className="ob-meta">{t("storeAddress.localHelp")}</p>
    </>}
  </>;
}

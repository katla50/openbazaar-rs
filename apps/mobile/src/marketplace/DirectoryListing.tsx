import { t } from "../i18n";
import { formatNumber } from "../format";
import { directoryFeeChanges, directoryFeeStatus, directoryHeadRefusal, epochWords, fetchDirectoryFee } from "../directoryFee";
import { useNodeResource } from "../useNodeResource";
import { CopyAddress } from "./CopyAddress";

/** Where this store's directory fee is paid. The address names this store, so a payment from anywhere lists it. */
export function DirectoryListing() {
  const resource = useNodeResource(fetchDirectoryFee, 15000);
  const fee = resource.data;
  const refusal = fee?.available ? directoryHeadRefusal(fee) : null;
  return <section className="ob-store-section" aria-labelledby="ob-directory-listing-title">
    <h2 id="ob-directory-listing-title">{t("directoryListing.title")}</h2>
    {!fee ? resource.error ? <p className="ob-form-error" role="alert">{resource.error}</p> : <p role="status">{t("directoryListing.loading")}</p>
      : !fee.available ? <p className="ob-field-hint">{fee.reason}</p>
      : <>
        <p className="ob-field-hint">{t("directoryListing.feeNote", { sats: formatNumber(fee.sats), period: epochWords(fee.epochBlocks) })}</p>
        <CopyAddress value={fee.address} label={t("directoryListing.copyFeeAddress")}/>
        <p role="status">{directoryFeeStatus(fee)}</p>
        {directoryFeeChanges(fee).map(change => <p className="ob-field-hint" key={change}>{change}</p>)}
        {refusal && <p className="ob-form-error" role="alert">{refusal}</p>}
      </>}
  </section>;
}

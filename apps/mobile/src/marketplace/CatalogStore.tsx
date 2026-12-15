import { useEffect, useMemo, useState } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import { countryListName, placeDisplayName } from "../countries";
import type { CurrencyCode, ListingHeader, RateTable } from "../catalog";
import { listPage } from "../listPage";
import type { StoreSummary } from "../records";
import { isDemoStoreId } from "../demoStores";
import type { Verdict } from "../safety/filter";
import { storefrontImages } from "../stores";
import { Empty, Icon, ProductCard } from "./Marketplace";
import { CoveredCard } from "./Safety";
import { MediaImage } from "./SellerKit";
import { FollowButton } from "./FollowButton";

/** A store this node already holds: its signed record and the catalog listings for that key. */
export function CatalogStore({ storeId, followable, onFollowChanged, store, listings, rates, currency, revealed, onReveal, verdictOf, onOpen, onStore, backLabel = t("store.backToProducts"), onBack }: {
  storeId: string;
  /** False for this node's own store. */
  followable: boolean;
  onFollowChanged: (message: string) => void;
  store: StoreSummary | null;
  listings: ListingHeader[];
  rates: RateTable;
  currency: CurrencyCode;
  revealed: readonly string[];
  onReveal: (hash: string) => void;
  verdictOf: (listing: ListingHeader) => Verdict;
  onOpen: (listing: ListingHeader) => void;
  onStore: (storeId: string) => void;
  backLabel?: string;
  onBack: () => void;
}) {
  const details = store?.record.details ?? null;
  const images = storefrontImages({ avatar: store?.avatar, details });
  const name = store?.name || listings[0]?.seller || t("store.fallbackName");
  const region = placeDisplayName(store?.region ?? "");
  const tagline = store?.tagline ?? "";
  const about = details?.about ?? "";
  const policies = [[t("store.policyProcessing"), details?.processingTime ?? ""], [t("store.policyShipping"), details?.shippingPolicy ?? ""], [t("store.policyReturns"), details?.returnsPolicy ?? ""]].filter(([, text]) => text);
  const meta = [region, details?.shipsTo.length ? t("store.shipsTo", { places: countryListName(details.shipsTo) }) : "", t("store.listingCount", { count: listings.length })].filter(Boolean).join(" · ");
  const ordered = useMemo(
    () => [...listings].sort((a, b) => b.listedOn - a.listedOn || a.title.localeCompare(b.title)),
    [listings],
  );
  const [pageNum, setPageNum] = useState(0);
  const [pageSize, setPageSize] = useState(24);
  const paged = useMemo(() => listPage(ordered, pageNum, pageSize), [ordered, pageNum, pageSize]);
  useEffect(() => { setPageNum(0); }, [storeId, pageSize, listings]);

  function changePage(next: number) {
    setPageNum(next);
  }

  function pagination(bottom = false) {
    return <nav className="ob-order-pagination" aria-label={t(bottom ? "store.paginationBottom" : "store.pagination")}>
      <button type="button" aria-label={t("common.firstPage")} disabled={paged.page === 0} onClick={() => changePage(0)}>«</button>
      <button type="button" disabled={paged.page === 0} onClick={() => changePage(paged.page - 1)}>{t("common.previous")}</button>
      <span>{t("common.pageOf", { page: paged.page + 1, pages: formatNumber(paged.pages) })}</span>
      <button type="button" disabled={paged.page + 1 >= paged.pages} onClick={() => changePage(paged.page + 1)}>{t("common.next")}</button>
      <button type="button" aria-label={t("common.lastPage")} disabled={paged.page + 1 >= paged.pages} onClick={() => changePage(paged.pages - 1)}>»</button>
    </nav>;
  }

  return <section className="ob-storefront" aria-labelledby="ob-store-page-name">
    <button className="ob-back" onClick={onBack}><Icon name="arrow" size={16}/>{backLabel}</button>
    <div className="ob-storefront-banner">{images.banner && <MediaImage hash={images.banner} alt="" className="ob-store-banner-img"/>}</div>
    <header className="ob-storefront-head">
      <span className="ob-store-avatar is-large">{images.avatar ? <MediaImage hash={images.avatar} alt={t("store.avatarAlt", { name })}/> : name.charAt(0)}</span>
      <div>
        <div className="ob-storefront-title">
          <h1 id="ob-store-page-name">{name}</h1>
          {isDemoStoreId(storeId) && <span className="ob-demo-pill">{t("common.demo")}</span>}
        </div>
        {tagline && <p className="ob-storefront-tagline">{tagline}</p>}
        <p className="ob-meta">{meta}</p>
      </div>
      {followable && <FollowButton storeId={storeId} onChanged={onFollowChanged}/>}
    </header>
    <div className="ob-storefront-body">
      <div>
        {ordered.length ? <>
          <div className="ob-order-list-meta">
            <p role="status" aria-live="polite">
              {ordered.length > pageSize
                ? t("store.listingsRange", { from: formatNumber(paged.start + 1), to: formatNumber(Math.min(paged.start + pageSize, ordered.length)), total: formatNumber(ordered.length) })
                : t("store.listingCount", { count: ordered.length })}
            </p>
            <label className="ob-sort">{t("common.perPage")} <select aria-label={t("store.listingsPerPage")} value={pageSize} onChange={e => setPageSize(Number(e.target.value))}><option value={24}>24</option><option value={48}>48</option></select></label>
            {ordered.length > pageSize ? pagination() : null}
          </div>
          <div className="ob-product-grid">{paged.items.map(listing => {
            const verdict = verdictOf(listing);
            return verdict.action === "cover" && !revealed.includes(listing.hash)
              ? <CoveredCard key={listing.hash} reason={verdict.reason} onShow={() => onReveal(listing.hash)}/>
              : <ProductCard key={listing.hash} listing={listing} rates={rates} currency={currency} saved={false} onOpen={() => onOpen(listing)} onStore={() => onStore(listing.storeId)}/>;
          })}</div>
          {ordered.length > pageSize ? <div className="ob-order-pagination-footer">{pagination(true)}</div> : null}
        </> : <Empty icon="bag" title={t("catalog.noListingsTitle")} text={t("catalog.noListingsText")}/>}
      </div>
      {(about || policies.length > 0) && <aside className="ob-storefront-about">
        {about && <><h2>{t("store.about")}</h2><p>{about}</p></>}
        {policies.map(([title, text]) => <div key={title}><h3>{title}</h3><p>{text}</p></div>)}
      </aside>}
    </div>
  </section>;
}

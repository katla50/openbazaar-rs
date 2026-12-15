import { t } from "../i18n";
import { countryListName, placeDisplayName } from "../countries";
import type { CurrencyCode, ListingHeader, RateTable } from "../catalog";
import type { SellerProfile } from "../seller";
import { storefrontImages } from "../stores";
import { Empty, ProductCard } from "./Marketplace";
import { MediaImage } from "./SellerKit";
import { RailMark } from "./RailMark";
import { StoreReviewsPanel } from "./Reviews";
import { StoreAddress } from "./StoreAddress";

/** The seller's store as buyers see it: the signed storefront and its listings. */
export function OwnStore({ profile, listings, rates, currency, onOpen, onEdit, onAddListing }: { profile: SellerProfile; listings: ListingHeader[]; rates: RateTable; currency: CurrencyCode; onOpen: (listing: ListingHeader) => void; onEdit: () => void; onAddListing: () => void }) {
  const own = listings.filter(listing => listing.storeId === profile.storeKey);
  const policies = [[t("store.policyProcessing"), profile.processingTime], [t("store.policyShipping"), profile.shippingPolicy], [t("store.policyReturns"), profile.returnsPolicy]].filter(([, text]) => text);
  const images = storefrontImages(profile);
  return <section className="ob-storefront" aria-labelledby="ob-storefront-name">
    <div className="ob-storefront-banner">{images.banner && <MediaImage hash={images.banner} alt="" className="ob-store-banner-img"/>}</div>
    <header className="ob-storefront-head">
      <span className="ob-store-avatar is-large">{images.avatar ? <MediaImage hash={images.avatar} alt={t("store.avatarAlt", { name: profile.name })}/> : profile.name.charAt(0)}</span>
      <div>
        <h1 id="ob-storefront-name">{profile.name}</h1>
        {profile.tagline && <p className="ob-storefront-tagline">{profile.tagline}</p>}
        <p className="ob-meta">{[placeDisplayName(profile.region), profile.shipsTo.length ? t("store.shipsTo", { places: countryListName(profile.shipsTo) }) : "", t("store.listingCount", { count: own.length })].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="ob-storefront-actions"><button className="ob-secondary" onClick={onEdit}>{t("ownStore.edit")}</button><button className="ob-primary" onClick={onAddListing}>{t("listings.new")}</button></div>
    </header>
    {profile.unpublishedChanges && <p className="ob-form-error" role="status">{t("ownStore.unpublishedChanges")}</p>}
    <div className="ob-storefront-body">
      <div>
        {own.length ? <div className="ob-product-grid">{own.map(listing => <ProductCard key={listing.hash} listing={listing} rates={rates} currency={currency} saved={false} onOpen={() => onOpen(listing)}/>)}</div> : <Empty icon="bag" title={t("ownStore.noListingsTitle")} text={t("ownStore.noListingsText")}/>}
      </div>
      <aside className="ob-storefront-about">
        {profile.about && <><h2>{t("store.about")}</h2><p>{profile.about}</p></>}
        {policies.map(([title, text]) => <div key={title}><h3>{title}</h3><p>{text}</p></div>)}
        <h3>{t("ownStore.accepts")}</h3>
        <p className="ob-rail"><RailMark rail="bitcoin" />{t("ownStore.paidDirect", { rail: profile.network === "testnet4" ? t("ownStore.bitcoinTestnet") : "Bitcoin" })}</p>
        {profile.acceptsXmr && <p className="ob-rail"><RailMark rail="monero" />{t("ownStore.paidDirect", { rail: "Monero" })}</p>}
        {profile.acceptsLightning && <p className="ob-rail"><RailMark rail="lightning" />{t("ownStore.paidDirect", { rail: "Lightning" })}</p>}
        <StoreAddress/>
        <StoreReviewsPanel storeKey={profile.storeKey} own/>
      </aside>
    </div>
  </section>;
}

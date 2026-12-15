import { useMemo, useState } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import { fetchDirectory } from "../follows";
import { fetchStores } from "../stores";
import { DEFAULT_OPTIONS, directoryCategories, filterAndSortStores, filtersActive, type DirectoryRail, type DirectorySort } from "../storeDirectory";
import { useNodeResource } from "../useNodeResource";
import { FollowStoreDialog } from "./FollowStoreDialog";
import { Empty, Icon } from "./Marketplace";
import { categoryDisplayName } from "../listingFields";
import { StoreDirectoryCard } from "./StoreDirectoryCard";

const RAILS: [DirectoryRail, string][] = [["all", t("directory.railAll")], ["btc", "Bitcoin"], ["ln", "Lightning"], ["xmr", "Monero"], ["zec", "Zcash"]];
const SORTS: [DirectorySort, string][] = [["listings", t("directory.sortListings")], ["rating", t("directory.sortRating")], ["name", t("directory.sortName")]];

/** Every store this node knows, to search, filter, follow, and open. */
export function StoreDirectory({ onOpen, onFollowChanged }: { onOpen: (storeId: string) => void; onFollowChanged: (message: string) => void }) {
  const stores = useNodeResource(fetchStores, 15000);
  const directory = useNodeResource(fetchDirectory, 15000);
  const [filters, setFilters] = useState(DEFAULT_OPTIONS);
  const [adding, setAdding] = useState(false);
  const all = useMemo(() => stores.data?.stores ?? [], [stores.data]);
  const followedIds = useMemo(() => new Set((directory.data ?? []).filter(item => item.added).map(item => item.storeId)), [directory.data]);
  const visible = useMemo(() => filterAndSortStores(all, { ...filters, followedIds }), [all, filters, followedIds]);
  const everyone = useMemo(() => filterAndSortStores(all, { ...filters, scope: "all", followedIds }).length, [all, filters, followedIds]);
  const followed = useMemo(() => filterAndSortStores(all, { ...filters, scope: "following", followedIds }).length, [all, filters, followedIds]);
  const categories = useMemo(() => directoryCategories(all), [all]);
  const set = (change: Partial<typeof DEFAULT_OPTIONS>) => setFilters(current => ({ ...current, ...change }));
  const shared = { stores: directory.data, onUpdate: directory.update };
  const refreshed = (message: string) => {
    void directory.refresh();
    void stores.refresh();
    onFollowChanged(message);
  };

  return <section className="ob-directory" aria-labelledby="ob-directory-title">
    <header className="ob-directory-header">
      <div>
        <h1 id="ob-directory-title">{t("directory.title")}<span aria-label={t("directory.storeCount", { count: visible.length })}>{visible.length}</span></h1>
        <p>{t("directory.description")}</p>
      </div>
      <button type="button" className="ob-secondary" onClick={() => setAdding(true)}>{t("directory.followStore")}</button>
    </header>
    <div className="ob-directory-controls">
      <label className="ob-search ob-directory-search">
        <Icon name="search" size={18}/>
        <input aria-label={t("directory.searchAria")} placeholder={t("directory.searchPlaceholder")} value={filters.query} onChange={event => set({ query: event.target.value })}/>
        {filters.query && <button type="button" className="ob-icon-button" aria-label={t("directory.clearSearch")} onClick={() => set({ query: "" })}><Icon name="close" size={16}/></button>}
      </label>
      <div className="ob-directory-segment" role="group" aria-label={t("directory.whichStores")}>
        <button type="button" aria-pressed={filters.scope === "all"} onClick={() => set({ scope: "all" })}>{t("directory.allStores")} <span>{everyone}</span></button>
        <button type="button" aria-pressed={filters.scope === "following"} onClick={() => set({ scope: "following" })}>{t("directory.following")} <span>{followed}</span></button>
      </div>
      <div className="ob-directory-selects">
        <label className="ob-directory-select"><span className="ob-sr-only">{t("directory.category")}</span>
          <select aria-label={t("directory.category")} value={filters.category} onChange={event => set({ category: event.target.value })}>
            <option value="">{t("directory.allCategories")}</option>
            {categories.map(category => <option key={category.name} value={category.name}>{categoryDisplayName(category.name)} ({category.count})</option>)}
          </select>
        </label>
        <label className="ob-directory-select"><span className="ob-sr-only">{t("directory.paymentRail")}</span>
          <select aria-label={t("directory.paymentRail")} value={filters.rail} onChange={event => set({ rail: event.target.value as DirectoryRail })}>
            {RAILS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="ob-directory-select"><span className="ob-sr-only">{t("directory.sort")}</span>
          <select aria-label={t("directory.sort")} value={filters.sort} onChange={event => set({ sort: event.target.value as DirectorySort })}>
            {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {filtersActive(filters) && <button type="button" className="ob-text-link" onClick={() => setFilters(current => ({ ...DEFAULT_OPTIONS, sort: current.sort }))}>{t("directory.clearFilters")}</button>}
      </div>
    </div>
    {stores.error && <p className="ob-form-error" role="alert">{stores.error}</p>}
    {stores.loading && !stores.data ? <p role="status">{t("directory.loading")}</p> : !stores.data ? null : visible.length ? <>
      <p className="ob-directory-status" role="status" aria-live="polite">{visible.length === all.length ? t("directory.storeCount", { count: all.length }) : t("directory.statusFiltered", { visible: formatNumber(visible.length), total: t("directory.storeCount", { count: all.length }) })}</p>
      <div className="ob-directory-grid">{visible.map(store => <StoreDirectoryCard key={store.key} store={store} onOpen={onOpen} onFollowChanged={refreshed} directory={shared}/>)}</div>
    </> : <DirectoryEmpty empty={all.length === 0} following={filters.scope === "following" && filtersActive({ ...filters, scope: "all" }) === false} onClear={() => setFilters(current => ({ ...DEFAULT_OPTIONS, sort: current.sort }))} onAll={() => set({ scope: "all" })} onFollow={() => setAdding(true)}/>}
    {adding && <FollowStoreDialog onClose={() => setAdding(false)} onFollowed={refreshed}/>}
  </section>;
}

function DirectoryEmpty({ empty, following, onClear, onAll, onFollow }: { empty: boolean; following: boolean; onClear: () => void; onAll: () => void; onFollow: () => void }) {
  if (empty) return <Empty icon="store" title={t("directory.emptyTitle")} text={t("directory.emptyText")}><button type="button" className="ob-primary" onClick={onFollow}>{t("directory.followStore")}</button></Empty>;
  if (following) return <Empty icon="heart" title={t("directory.notFollowingTitle")} text={t("directory.notFollowingText")}><button type="button" className="ob-secondary" onClick={onAll}>{t("directory.browseAll")}</button><button type="button" className="ob-primary" onClick={onFollow}>{t("directory.followStore")}</button></Empty>;
  return <Empty icon="search" title={t("directory.noMatchTitle")} text={t("directory.noMatchText")}><button type="button" className="ob-primary" onClick={onClear}>{t("directory.clearFilters")}</button></Empty>;
}

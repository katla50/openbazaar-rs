import { t } from "../i18n";
import { Empty, Icon } from "./Marketplace";

type Props = {
  section: string;
  query: string;
  category: string | null;
  filterCount: number;
  publicMode: boolean;
  onionNote: string | null;
  direct: string | null;
  onResetFilters: () => void;
  onDiscover: () => void;
  onRetry: () => void;
};

/** Empty-catalog state, separating active search/filter misses from an empty market or store. */
export function CatalogEmpty({
  section,
  query,
  category,
  filterCount,
  publicMode,
  onionNote,
  direct,
  onResetFilters,
  onDiscover,
  onRetry,
}: Props) {
  const narrowed = Boolean(query || category || filterCount > 0);
  if (section === "saved" && !narrowed) {
    return <Empty illustration="saved" icon="heart" title={t("catalog.noSavedProductsTitle")} text={t("catalog.noSavedProductsText")}>
      <button className="ob-secondary" onClick={onDiscover}>{t("catalog.showAllProducts")} <Icon name="arrow" size={16}/></button>
    </Empty>;
  }
  if (narrowed) {
    return <Empty icon={section === "saved" ? "heart" : "search"} title={t("catalog.noMatchesTitle")} text={t("catalog.noMatchesText")}>
      <button className="ob-secondary" onClick={onResetFilters}>{t("catalog.showAllProducts")} <Icon name="arrow" size={16}/></button>
    </Empty>;
  }
  if (publicMode && onionNote) {
    return <Empty icon="globe" title={t("catalog.openInTorBrowser")} text={onionNote}/>;
  }
  if (publicMode) {
    return <Empty icon="globe" title={t("catalog.noStoresTitle")} text={t("catalog.noStoresText")}>
      <button className="ob-secondary" onClick={onRetry}>{t("catalog.tryAgain")} <Icon name="arrow" size={16}/></button>
    </Empty>;
  }
  if (direct) {
    return <Empty icon="grid" title={t("catalog.noListingsTitle")} text={t("catalog.noListingsText")}/>;
  }
  return <Empty icon="grid" title={t("catalog.noProductsTitle")} text={t("catalog.noProductsText")}/>;
}

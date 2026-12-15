import { t } from "./i18n/index.ts";

/** The count beside the inventory filters: published listings shown, then saved drafts. */
export function inventoryCount(published: number, shown: number, drafts: number): string {
  const listed = shown === published ? t("inventory.published", { count: published }) : t("inventory.shownOfPublished", { shown, published });
  return drafts ? t("inventory.withDrafts", { listed, count: drafts }) : listed;
}

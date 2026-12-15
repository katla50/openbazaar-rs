import { t } from "../i18n/index.ts";

/**
 * What the phone app is. It pairs with a home node and asks that node to
 * shop, pay, and keep orders. It is not a node, and handing someone the
 * phone does not hand them a shop.
 */
export function remoteRoleNotice(synced: boolean): string {
  if (!synced) {
    return t("native.remoteRole.notSynced");
  }
  return t("native.remoteRole.synced");
}

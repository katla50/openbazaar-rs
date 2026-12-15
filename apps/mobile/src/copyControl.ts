import { t } from "./i18n/index.ts";

/** Clipboard control name from a field label: "Receive address" → "Copy receive address". */
export function copyValueLabel(label: string) {
  return t("copyControl.copy", { label: `${label.charAt(0).toLowerCase()}${label.slice(1)}` })
}

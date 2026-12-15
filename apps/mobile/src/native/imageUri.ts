import { base64 } from "@scure/base";
import { t } from "../i18n/index.ts";

/// A data URI the phone can show. It is not an http address, so it does not
/// depend on the phone's own loopback or on cleartext exceptions.
export function imageDataUri(contentType: string, bytes: Uint8Array): string {
  if (!contentType.startsWith("image/")) throw new Error(t("native.media.notImage"));
  return `data:${contentType};base64,${base64.encode(bytes)}`;
}

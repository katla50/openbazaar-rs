import { t } from "../i18n/index.ts";

/** `tor` in the node's `GET /remote`: how its Tor is doing, in the node's own words. */
export type TorHealth = { state: "starting" | "fine" | "degraded" | "cut off"; reason: string; since: number };

const STATES = ["starting", "fine", "degraded", "cut off"] as const;

/** null for a node that sends no `tor`: an older one, or one without Tor. */
export function parseTorHealth(value: unknown): TorHealth | null {
  if (!value || typeof value !== "object") return null;
  const { state, reason, since } = value as Record<string, unknown>;
  const known = STATES.find(name => name === state);
  if (!known || typeof reason !== "string" || typeof since !== "number") return null;
  return { state: known, reason, since };
}

/** What to tell the owner, or null while Tor is fine or still starting. `when` words a time in unix seconds. */
export function torWarning(health: TorHealth | null, when: (secs: number) => string): string | null {
  if (health?.state === "cut off") return t("homeNode.torCutOff", { when: when(health.since), reason: health.reason });
  if (health?.state === "degraded") return t("homeNode.torDegraded", { when: when(health.since), reason: health.reason });
  return null;
}

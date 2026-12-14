import { t } from "./i18n/index.ts";

export type PairingKind = "loopback" | "code";

export function pairingKind(onThisComputer: boolean): PairingKind {
  return onThisComputer ? "loopback" : "code";
}

export function pairingDialog(kind: PairingKind): { title: string; body: string; action: string } {
  if (kind === "loopback") {
    return {
      title: t("pairing.continueTitle"),
      body: t("pairing.continueBody"),
      action: t("pairing.continueAction"),
    };
  }
  return {
    title: t("pairing.dialogTitle"),
    body: t("pairing.dialogBody"),
    action: t("pairing.dialogAction"),
  };
}

export function pairingBanner(kind: PairingKind): { text: string; action: string } {
  if (kind === "loopback") {
    return {
      text: t("pairing.bannerLoopback"),
      action: t("pairing.continueAction"),
    };
  }
  return {
    text: t("pairing.bannerCode"),
    action: t("pairing.codeAction"),
  };
}

export function pairingOrdersText(kind: PairingKind): string {
  return kind === "loopback"
    ? t("pairing.ordersLoopback")
    : t("pairing.ordersCode");
}

export function pairingWalletPrompt(kind: PairingKind): { text: string; action: string } {
  return kind === "loopback"
    ? { text: t("pairing.walletLoopback"), action: t("pairing.continueAction") }
    : { text: t("pairing.walletCode"), action: t("pairing.codeAction") };
}

export function browsersCardCopy(): {
  pageTitle: string;
  pageIntro: string;
  cardTitle: string;
  cardIntro: string;
  action: string;
  shown: string;
} {
  return {
    pageTitle: t("browsers.pageTitle"),
    pageIntro: t("browsers.pageIntro"),
    cardTitle: t("browsers.cardTitle"),
    cardIntro: t("browsers.cardIntro"),
    action: t("browsers.action"),
    shown: t("browsers.shown"),
  };
}

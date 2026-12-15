/** The coupon body `POST /coupons` signs, or the reason the record would refuse it. */
import { t } from "./i18n/index.ts";
import { toMinor } from "./pricing.ts";

export type CouponForm = {
  code: string;
  kind: "percent" | "fixed";
  amount: string;
  currency: string;
  minSubtotal: string;
  startsOn: string;
  endsOn: string;
  maxUses: string;
  listings: string[];
};

export type CouponBody = {
  code: string;
  percentBps?: number;
  fixed?: number;
  currency: string;
  minSubtotal: number;
  startsOn: number;
  endsOn: number;
  maxUses: number;
  listings: string[];
};


/** Translate merchant-facing percentages and currency amounts to the node's integer units. */
export function couponEditorDraft(form: CouponForm): CouponBody | string {
  const currency = form.currency.trim().toUpperCase();
  const amount = toMinor(form.amount, form.kind === "percent" ? "USD" : currency);
  const minimum = form.minSubtotal.trim() ? toMinor(form.minSubtotal, currency) : 0;
  if (amount == null || !Number.isSafeInteger(amount)) return form.kind === "percent" ? t("couponDraft.percentInvalid") : t("couponDraft.amountInvalid");
  if (minimum == null || !Number.isSafeInteger(minimum)) return t("couponDraft.minimumInvalid");
  return couponDraft({ ...form, amount: String(amount), minSubtotal: String(minimum) });
}

function dayNumber(text: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return year * 10_000 + month * 100 + day;
}

function whole(text: string, empty: number, label: string): number | string {
  const value = text.trim();
  if (!value) return empty;
  if (!/^\d+$/.test(value)) return t("couponDraft.wholeNumber", { label });
  return Number(value);
}

export function couponDraft(form: CouponForm): CouponBody | string {
  const code = form.code.trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) return t("couponDraft.codeInvalid");
  const currency = form.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return t("couponDraft.currencyInvalid");
  const amount = whole(form.amount, NaN, form.kind === "percent" ? t("couponDraft.discount") : t("couponDraft.amount"));
  if (typeof amount === "string") return amount;
  if (!Number.isInteger(amount)) return form.kind === "percent" ? t("couponDraft.percentRange") : t("couponDraft.fixedRange");
  if (form.kind === "percent" && (amount < 1 || amount > 10_000)) return t("couponDraft.percentRange");
  if (form.kind === "fixed" && amount < 1) return t("couponDraft.fixedRange");
  const minSubtotal = whole(form.minSubtotal, 0, t("couponDraft.minimum"));
  if (typeof minSubtotal === "string") return minSubtotal;
  const maxUses = whole(form.maxUses, 0, t("couponDraft.useLimit"));
  if (typeof maxUses === "string") return maxUses;
  const startsOn = dayNumber(form.startsOn);
  const endsOn = dayNumber(form.endsOn);
  if (startsOn == null || endsOn == null) return t("couponDraft.dateInvalid");
  if (startsOn > endsOn) return t("couponDraft.endBeforeStart");
  return {
    code,
    ...(form.kind === "percent" ? { percentBps: amount } : { fixed: amount }),
    currency,
    minSubtotal,
    startsOn,
    endsOn,
    maxUses,
    listings: form.listings,
  };
}

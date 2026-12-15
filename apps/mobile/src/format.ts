// Display formatting for money and counts, and the parsing of typed prices.
// The payment layer always works in sats; this file only formats what the
// seller and buyer read on screen.

import { getLocale } from "./i18n/index.ts";

/** Fiat currencies the node prices and the shop can display. */
export const CURRENCY_CODES = ["USD", "EUR", "GBP", "JPY", "NOK"] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

/** Order shown in the display-currency picker. */
export const DISPLAY_CURRENCIES: readonly CurrencyCode[] = ["NOK", "USD", "EUR", "GBP", "JPY"];
export const DEFAULT_DISPLAY_CURRENCY: CurrencyCode = "NOK";

export function isCurrencyCode(value: string | null): value is CurrencyCode {
  return value !== null && (CURRENCY_CODES as readonly string[]).includes(value);
}

/** The Intl locale matching the app language. */
export function numberLocale(): string {
  return getLocale() === "nb" ? "nb-NO" : "en-US";
}

// Keep spaces plain so text matches and tests stay simple; Intl uses a
// non-breaking space for thousands in nb-NO.
function plain(text: string): string {
  return text.replace(/[\u00a0\u202f]/g, " ");
}

/** A number in the app's locale: "12 345" and "1 234,50" in nb, "12,345" in en. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return plain(new Intl.NumberFormat(numberLocale(), options).format(value));
}

export function currencyDecimals(currency: string): number {
  return currency === "JPY" ? 0 : 2;
}

/**
 * A fiat amount in the app's locale. Norwegian kroner use the "kr" prefix
 * and comma decimals ("kr 1 234,50"); other currencies keep Intl's symbol.
 */
export function formatCurrency(amount: number, currency: string): string {
  const digits = currencyDecimals(currency);
  if (currency === "NOK" && getLocale() === "nb") {
    return `kr ${plain(new Intl.NumberFormat("nb-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount))}`;
  }
  return plain(
    new Intl.NumberFormat(numberLocale(), {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount),
  );
}

/** Decimal places of a currency, as Intl resolves them (used for "< smallest unit"). */
export function resolvedCurrencyDigits(currency: string): number {
  try {
    return new Intl.NumberFormat(numberLocale(), { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** A typed major-unit amount ("12,50" or "12.50") as integer minor units, or null. */
export function parseMinorAmount(text: string, digits: number): number | null {
  const trimmed = text.trim().replace(/[\s\u00a0\u202f]/g, "");
  if (!trimmed) return null;
  let whole: string;
  let fraction = "";
  if (digits === 0) {
    if (!/^\d+$/.test(trimmed.replace(/,/g, ""))) return null;
    whole = trimmed.replace(/,/g, "");
  } else {
    const lastDot = trimmed.lastIndexOf(".");
    const lastComma = trimmed.lastIndexOf(",");
    const last = Math.max(lastDot, lastComma);
    if (last < 0) {
      if (!/^\d+$/.test(trimmed)) return null;
      whole = trimmed;
    } else {
      const separator = trimmed[last];
      const after = trimmed.slice(last + 1);
      if (after.length > 0 && after.length <= digits && !/[.,]/.test(after)) {
        const before = trimmed.slice(0, last).replace(/[.,]/g, "");
        if (!/^\d+$/.test(before)) return null;
        whole = before;
        fraction = after;
      } else if (separator === ",") {
        // A comma outside the decimal places is a grouping separator ("1,200").
        const stripped = trimmed.replace(/,/g, "");
        if (/[.]/.test(stripped) || !/^\d+$/.test(stripped)) return null;
        whole = stripped;
      } else {
        return null;
      }
    }
  }
  const value = Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, "0") || 0);
  return Number.isSafeInteger(value) ? value : null;
}

/** Integer minor units back to the text shown in an input field. */
export function formatMinorInput(amount: number, digits: number): string {
  if (digits === 0) return String(amount);
  const text = `${Math.floor(amount / 10 ** digits)}.${String(amount % 10 ** digits).padStart(digits, "0")}`;
  return getLocale() === "nb" ? text.replace(".", ",") : text;
}

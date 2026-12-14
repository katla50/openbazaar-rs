/**
 * Minimal i18n layer: no dependencies, no build step.
 *
 * - `en.json` holds the source strings, flat semantic keys.
 * - `nb.json` holds the same keys in Norwegian bokmål; English is the
 *   fallback for any key not yet translated.
 * - Keys are semantic (`"cart.coupon.placeholder"`), never the English
 *   text itself. Sentences are whole; interpolation uses `{{name}}`.
 *
 * Translation conventions live in TERMS.md next to these files.
 */
import en from "./en.json" with { type: "json" };
import nb from "./nb.json" with { type: "json" };

const catalogs: Record<string, Record<string, string>> = { en, nb };

let locale = "nb";

/** The language currently in effect. */
export function getLocale(): string {
  return locale;
}

/** Switch language. Falls back to English for missing keys. */
export function setLocale(next: string): void {
  locale = Object.hasOwn(catalogs, next) ? next : "en";
}

/**
 * Translate a key. Missing keys fall back to English, then to the key
 * itself, so an untranslated string never blanks the UI.
 */
export function t(key: string, params?: Record<string, string | number>): string {
  const table = catalogs[locale] ?? en;
  let text = Object.hasOwn(table, key) ? table[key] : (en as Record<string, string>)[key];
  if (text === undefined) return key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{{${name}}}`, String(value));
    }
  }
  return text;
}
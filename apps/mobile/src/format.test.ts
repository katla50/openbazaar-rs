import assert from "node:assert/strict";
import { test } from "node:test";

import { setLocale } from "./i18n/index.ts";
import {
  CURRENCY_CODES,
  DEFAULT_DISPLAY_CURRENCY,
  DISPLAY_CURRENCIES,
  formatCurrency,
  formatMinorInput,
  formatNumber,
  parseMinorAmount,
} from "./format.ts";
import { formatFiat, fiatView, parseWalletRates } from "./walletFiat.ts";
import { formatPrice, fromMinorUnits, toMinorUnits } from "./seller.ts";

setLocale("nb");

const NOW = 1_800_000_000_000;
const nokRate = { currencies: { NOK: 1_000_000 }, asOf: NOW, fixed: false };

test("NOK is the default display currency and can be chosen beside the existing ones", () => {
  assert.equal(DEFAULT_DISPLAY_CURRENCY, "NOK");
  assert.equal(DISPLAY_CURRENCIES[0], "NOK");
  assert.deepEqual([...CURRENCY_CODES].sort(), ["EUR", "GBP", "JPY", "NOK", "USD"]);
});

test("numbers use Norwegian grouping and decimal comma", () => {
  assert.equal(formatNumber(12345), "12 345");
  assert.equal(formatNumber(1234.5), "1 234,5");
  assert.equal(formatNumber(1234.567, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), "1 234,57");
});

test("kroner are written kr before the amount with Norwegian decimals", () => {
  assert.equal(formatCurrency(149.5, "NOK"), "kr 149,50");
  assert.equal(formatCurrency(1234.5, "NOK"), "kr 1 234,50");
  assert.equal(formatCurrency(0, "NOK"), "kr 0,00");
  assert.equal(formatFiat(0.001, "NOK"), "< kr 0,01");
  assert.equal(formatFiat(0.01, "NOK"), "kr 0,01");
  assert.deepEqual(fiatView({ coins: 0.0001, rate: nokRate, currency: "NOK", testCoins: false, now: NOW }), {
    estimate: "Ca kr 100,00",
    note: null,
  });
});

test("wallet rates accept NOK from the node", () => {
  assert.deepEqual(parseWalletRates({ currencies: { USD: 100_000, NOK: 1_120_000 } }, NOW).btc, {
    currencies: { USD: 100_000, NOK: 1_120_000 },
    asOf: null,
    fixed: false,
  });
});

test("typed prices accept comma decimals and spaces, and display with a comma", () => {
  assert.equal(toMinorUnits("12,50", "NOK"), 1250);
  assert.equal(toMinorUnits("12,5", "NOK"), 1250);
  assert.equal(toMinorUnits("1 234,50", "NOK"), 123450);
  assert.equal(toMinorUnits("1.234,50", "NOK"), 123450);
  assert.equal(toMinorUnits("1,234.50", "NOK"), 123450);
  assert.equal(toMinorUnits("1,200", "JPY"), 1200);
  assert.equal(toMinorUnits("1.234", "NOK"), null);
  assert.equal(parseMinorAmount("12,50", 2), 1250);
  assert.equal(parseMinorAmount("500", 0), 500);
  assert.equal(fromMinorUnits(1250, "NOK"), "12,50");
  assert.equal(formatMinorInput(123450, 2), "1234,50");
  assert.equal(formatPrice(14950, "NOK"), "kr 149,50");
  assert.equal(formatPrice(25000, "SAT"), "25 000 sats");
});

test("English keeps the original formatting for the source locale", () => {
  setLocale("en");
  try {
    assert.equal(formatNumber(12345), "12,345");
    assert.equal(formatCurrency(1234.5, "USD"), "$1,234.50");
    assert.equal(formatCurrency(1495, "NOK"), "NOK 1,495.00");
    assert.equal(fromMinorUnits(1250, "NOK"), "12.50");
    assert.equal(toMinorUnits("12.50", "NOK"), 1250);
  } finally {
    setLocale("nb");
  }
});

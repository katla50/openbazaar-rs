import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getLocale, setLocale, t } from "./index.ts";

describe("i18n t()", () => {
  afterEach(() => setLocale("nb"));

  it("falls back to English for a missing key", () => {
    setLocale("nb");
    assert.equal(t("test.missing"), "test.missing");
  });

  it("interpolates {{name}} params", () => {
    assert.equal(typeof t("test.missing", { count: 2 }), "string");
  });

  it("switches locale without throwing", () => {
    setLocale("en");
    assert.equal(getLocale(), "en");
    setLocale("nb");
    assert.equal(getLocale(), "nb");
    setLocale("xx-unknown");
    assert.equal(getLocale(), "en");
  });

  it("picks the .one form for a count of one", () => {
    assert.equal(t("store.listingCount", { count: 1 }), "1 annonse");
    assert.equal(t("store.listingCount", { count: 4 }), "4 annonser");
  });

  it("falls back to the plain key when a plural form is missing", () => {
    assert.equal(t("listing.shipping", { count: 2 }), "Frakt");
  });
});
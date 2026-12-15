import assert from "node:assert/strict";
import { test } from "node:test";

import { setLocale } from "./i18n/index.ts";
import { COUNTRIES, countriesByDisplayName, countryListName, countryName, countryOf, placeDisplayName } from "./countries.ts";
import { SERVICE_NAMES, choiceDisplayName } from "./listingFields.ts";

setLocale("nb");

test("country codes stay ISO codes in stored records while their names follow the app language", () => {
  assert.equal(countryOf("US")?.name, "United States");
  assert.equal(countryOf("United States")?.code, "US");
  assert.equal(countryName("US"), "USA");
  assert.equal(countryName("GB"), "Storbritannia");
  assert.equal(countryName("NO"), "Norge");
  assert.equal(placeDisplayName("United States"), "USA");
  assert.equal(placeDisplayName("US"), "USA");
  assert.equal(placeDisplayName("Norway"), "Norge");
  assert.equal(placeDisplayName("Portland, OR"), "Portland, OR");
  assert.equal(countryListName(["US", "NO"]), "USA, Norge");
});

test("the country picker is ordered by the displayed Norwegian names", () => {
  const ordered = countriesByDisplayName();
  assert.equal(ordered.length, COUNTRIES.length);
  const names = ordered.map(country => countryName(country.code));
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "nb")));
});

test("shipping service suggestions display in Norwegian while stored names stay English", () => {
  assert.equal(choiceDisplayName("Economy"), "Økonomi");
  assert.equal(choiceDisplayName("Expedited"), "Ekspress");
  assert.equal(choiceDisplayName("Tracked"), "Sporet");
  assert.equal(choiceDisplayName("Local delivery"), "Lokal levering");
  assert.equal(choiceDisplayName("Posten"), "Posten");
  assert.deepEqual(SERVICE_NAMES.slice(0, 3), ["Standard", "Economy", "Expedited"]);
});

test("English keeps its country and service labels", () => {
  setLocale("en");
  try {
    assert.equal(countryName("US"), "United States");
    assert.equal(countryName("NO"), "Norway");
    assert.equal(placeDisplayName("US"), "United States");
    assert.equal(choiceDisplayName("Economy"), "Economy");
    assert.equal(choiceDisplayName("Local delivery"), "Local delivery");
  } finally {
    setLocale("nb");
  }
});

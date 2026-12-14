import assert from "node:assert/strict";
import { test } from "node:test";

import { orderStatusText } from "./orderStatus.ts";
import { setLocale } from "./i18n/index.ts";

test("a stored status is shown in the current language", () => {
  setLocale("en");
  assert.equal(orderStatusText("Awaiting payment"), "Awaiting payment");
  assert.equal(orderStatusText("Declined by the seller"), "Declined by the seller");
  setLocale("nb");
  assert.equal(orderStatusText("Awaiting payment"), "Venter på betaling");
  assert.equal(orderStatusText("Shipped"), "Sendt");
  setLocale("en");
});

test("a status the node added later is shown as it came", () => {
  assert.equal(orderStatusText("Awaiting something new"), "Awaiting something new");
});

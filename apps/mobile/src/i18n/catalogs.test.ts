import assert from "node:assert/strict";
import { describe, it } from "node:test";
import en from "./en.json" with { type: "json" };
import nb from "./nb.json" with { type: "json" };

describe("i18n catalogs", () => {
  it("holds the same keys in en and nb", () => {
    assert.deepEqual(Object.keys(nb).sort(), Object.keys(en).sort());
  });

  it("keeps interpolation names aligned between the two", () => {
    const names = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]).sort();
    for (const [key, text] of Object.entries(en as Record<string, string>)) {
      const other = (nb as Record<string, string>)[key];
      if (other === undefined) continue;
      assert.deepEqual(names(other), names(text), key);
    }
  });
});

import { describe, expect, it } from "vitest";
import type { Source } from "./sources";
import { rowCategory, sourceFor, toSweepRows } from "./sweep";

const src = (id: string, url: string, category: string): Source =>
  ({ id, name: id, url, category, app: "property" }) as unknown as Source;

const bid4 = [
  src("home", "https://www.bid4assets.com", "tax-deed"),
  src("county-list", "https://www.bid4assets.com/sheriffsales", "sheriff-sale"),
  src("philly", "https://www.bid4assets.com/philadelphia", "sheriff-sale"),
];

describe("which source a found row belongs to", () => {
  it("never names a sibling page: a Cleveland auction is the site's, not Philadelphia's", () => {
    expect(sourceFor("https://www.bid4assets.com/auction/1310254", bid4)?.id).toBe("home");
    expect(sourceFor("https://www.bid4assets.com/philadelphia/sale/9", bid4)?.id).toBe("philly");
    expect(sourceFor("https://www.bid4assets.com/sheriffsales", bid4)?.id).toBe("county-list");
  });

  it("does not confuse a path that only starts with the same letters", () => {
    expect(sourceFor("https://www.bid4assets.com/philadelphia-tax/1", bid4)?.id).toBe("home");
  });

  it("returns nothing when no source on the site covers the link", () => {
    expect(sourceFor("https://x.com/a", [src("a", "https://x.com/only-this", "tax-deed")])?.id).toBe("a");
    expect(sourceFor("https://x.com/a", [src("a", "https://x.com/b", "x"), src("c", "https://x.com/d", "x")])).toBeNull();
    expect(sourceFor("https://x.com/a", [])).toBeNull();
  });

  it("the sweep names Bid4Assets rows by the right source", () => {
    const rows = toSweepRows(
      [{ title: "NOTICE OF SALE: Cuyahoga County, Ohio - Live Tax Deed Sale, 132 Deeds", url: "https://www.bid4assets.com/auction/1310254", description: "" }],
      bid4,
    );
    expect(rows[0].sourceId).toBe("home");
  });
});

describe("the strategy a found row is about", () => {
  it("reads the row's own words before the source's filing", () => {
    expect(rowCategory({ title: "Cuyahoga County Live Tax Deed Sale", snippet: "" }, "sheriff-sale")).toBe("tax-deed");
    expect(rowCategory({ title: "Philadelphia Sheriff Sale #12", snippet: "" }, "tax-deed")).toBe("sheriff-sale");
    expect(rowCategory({ title: "0.20 acres in Cleveland OH", snippet: "" }, "tax-deed")).toBe("tax-deed");
    expect(rowCategory({ title: "0.20 acres", snippet: "" }, null)).toBeNull();
  });
});

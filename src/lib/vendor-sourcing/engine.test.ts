import { describe, expect, it } from "vitest";
import { sourcingWebsites } from "./websites";
import {
  EMPTY_DOC,
  comparison,
  cottonShare,
  landedCost,
  logPurchase,
  logSample,
  advanceSample,
  margin,
  matchVendor,
  money,
  normalizeDoc,
  parseMoney,
  purchaseLanded,
  quality,
  rank,
  rateProduct,
  reliability,
  removeVendor,
  saveProduct,
  saveVendor,
  suggestRetail,
  summary,
  toggleCompare,
  valueScores,
  verdictLine,
  type SourcingDoc,
} from "./engine";
import { TOOLS, applyTool, deskBrief, deskRow, findProduct, findVendor, negotiationScript, offlineRead, systemNote } from "./agent";

/** A desk with two suppliers and three products, built the way the chat builds one. */
function desk(): SourcingDoc {
  let doc: SourcingDoc = { ...EMPTY_DOC, costing: { freight: "sea", dutyPct: 16, feesPct: 3, perOrderCents: 12_000, qty: 100 } };

  const hongtu = saveVendor(doc, { name: "Dongguan Hongtu Apparel", market: "alibaba", maker: "factory", url: "https://hongtu-apparel.en.alibaba.com", yearsActive: 9, tradeAssurance: true, responseRate: 94, reviewScore: 4.8, reviewCount: 212 });
  doc = hongtu.doc;
  const ruixin = saveVendor(doc, { name: "Shantou Ruixin Knitwear", market: "1688", maker: "trading", yearsActive: 1, responseRate: 48 });
  doc = ruixin.doc;

  doc = saveProduct(doc, { vendorId: hongtu.vendor.id, name: "400gsm boxy hoodie", category: "hoodies", url: "https://hongtu-apparel.en.alibaba.com/product/400gsm-boxy-hoodie.html", unitCents: 840, moq: 50, gsm: 400, fabric: "100% cotton french terry", shipCents: 210, retailCents: 2999 }).doc;
  doc = saveProduct(doc, { vendorId: ruixin.vendor.id, name: "280gsm poly hoodie", category: "hoodies", unitCents: 595, moq: 300, gsm: 280, fabric: "100% poly fleece", shipCents: 160, retailCents: 2999 }).doc;
  doc = saveProduct(doc, { vendorId: hongtu.vendor.id, name: "Heavy matching set", category: "matching-sets", unitCents: 1420, moq: 100, gsm: 450, fabric: "80/20 cotton-poly", shipCents: 320 }).doc;
  return doc;
}

describe("money", () => {
  it("prints cents as dollars and reads them back", () => {
    expect(money(912)).toBe("$9.12");
    expect(money(undefined)).toBe("—");
    expect(parseMoney("$8.40")).toBe(840);
    expect(parseMoney(8.4)).toBe(840);
    expect(parseMoney("not money")).toBeNull();
  });
});

describe("cottonShare", () => {
  it("reads what the vendor actually wrote", () => {
    expect(cottonShare("100% cotton french terry")).toBe(1);
    expect(cottonShare("100% poly fleece")).toBe(0);
    expect(cottonShare("80/20 cotton-poly fleece")).toBeCloseTo(0.8, 2);
    expect(cottonShare("20/80 poly-cotton")).toBeCloseTo(0.8, 2);
    expect(cottonShare("95/5 cotton-spandex")).toBeCloseTo(0.95, 2);
  });

  it("says nothing rather than guessing when the text says nothing", () => {
    expect(cottonShare("")).toBeNull();
    expect(cottonShare(undefined)).toBeNull();
    expect(cottonShare("soft and warm")).toBeNull();
  });
});

describe("landedCost", () => {
  const doc = desk();
  const hoodie = doc.products[0];

  it("adds freight, duty, fees and the order overhead to the unit price", () => {
    const l = landedCost(hoodie, doc.costing);
    // 840 unit + 210 ship + 134 duty (16%) + 25 fees (3%) + 120 overhead (12000/100)
    expect(l.unitCents).toBe(840);
    expect(l.shipCents).toBe(210);
    expect(l.shipEstimated).toBe(false);
    expect(l.dutyCents).toBe(134);
    expect(l.feesCents).toBe(25);
    expect(l.overheadCents).toBe(120);
    expect(l.landedCents).toBe(1329);
    expect(l.orderCents).toBe(132_900);
  });

  it("lifts the quantity to the MOQ and says when the owner's quantity is under it", () => {
    const tight = landedCost(doc.products[1], { ...doc.costing, qty: 100 });
    expect(tight.qty).toBe(300);
    expect(tight.underMoq).toBe(true);
    expect(landedCost(hoodie, { ...doc.costing, qty: 100 }).underMoq).toBe(false);
  });

  it("estimates freight from weight when the vendor quoted none, and marks it an estimate", () => {
    const noQuote = { ...hoodie, shipCents: undefined, weightKg: 0.8 };
    const sea = landedCost(noQuote, { ...doc.costing, freight: "sea" });
    const air = landedCost(noQuote, { ...doc.costing, freight: "air" });
    expect(sea.shipEstimated).toBe(true);
    expect(sea.shipCents).toBe(72);
    expect(air.shipCents).toBe(360);
    expect(air.landedCents).toBeGreaterThan(sea.landedCents);
  });

  it("spreads the fixed order cost thinner the more you buy", () => {
    const small = landedCost(hoodie, { ...doc.costing, qty: 50 });
    const big = landedCost(hoodie, { ...doc.costing, qty: 1000 });
    expect(small.overheadCents).toBeGreaterThan(big.overheadCents);
    expect(big.landedCents).toBeLessThan(small.landedCents);
  });
});

describe("margin", () => {
  const doc = desk();

  it("works the profit out against the real landed cost", () => {
    const m = margin(doc.products[0], doc.costing);
    expect(m.retailCents).toBe(2999);
    expect(m.landedCents).toBe(1329);
    expect(m.profitCents).toBe(1670);
    expect(m.marginPct).toBe(56);
    expect(m.multiple).toBe(2.3);
  });

  it("falls back to a keystone so a new row still says something true", () => {
    const noRetail = { ...doc.products[0], retailCents: undefined };
    expect(margin(noRetail, doc.costing).marginPct).toBe(67);
    expect(suggestRetail(noRetail, doc.costing)).toBe(3999);
  });
});

describe("quality", () => {
  const doc = desk();

  it("rewards GSM against the category and natural fibre, and names the catch", () => {
    const good = quality(doc.products[0], doc.vendors[0]);
    const thin = quality(doc.products[1], doc.vendors[1]);
    expect(good.score).toBeGreaterThan(thin.score);
    expect(thin.caveats.join(" ")).toMatch(/thin|synthetic/i);
    expect(thin.caveats.join(" ")).toMatch(/trading company/i);
  });

  it("lets the owner's own rating dominate the marketplace stars", () => {
    const rated = rateProduct(doc, doc.products[0].id, { myRating: 2, verdict: "dislike", reorder: false });
    const after = quality(rated.products[0], doc.vendors[0]);
    expect(after.firsthand).toBe(true);
    expect(after.score).toBeLessThan(40);
    expect(after.caveats[0]).toMatch(/would not order it again/i);
  });

  it("says out loud when something has never been tested", () => {
    expect(quality(doc.products[2], doc.vendors[0]).caveats.join(" ")).toMatch(/never tested/i);
  });
});

describe("reliability", () => {
  const doc = desk();

  it("separates a proven factory from a one-year middleman", () => {
    const strong = reliability(doc.vendors[0], doc);
    const weak = reliability(doc.vendors[1], doc);
    expect(strong.score).toBeGreaterThan(weak.score);
    expect(weak.reasons.join(" ")).toMatch(/trading company/i);
    expect(weak.reasons.join(" ")).toMatch(/no trade assurance/i);
  });

  it("counts the owner's own orders above any marketplace signal", () => {
    const before = reliability(doc.vendors[0], doc).score;
    let next = logPurchase(doc, doc.products[0].id, { qty: 100, status: "arrived" }).doc;
    next = rateProduct(next, doc.products[0].id, { myRating: 9, reorder: true });
    const after = reliability(next.vendors[0], next);
    expect(after.score).toBeGreaterThan(before);
    expect(after.proven).toBe(true);
  });

  it("punishes a supplier the owner refused to reorder", () => {
    const before = reliability(doc.vendors[1], doc).score;
    const next = rateProduct(doc, doc.products[1].id, { myRating: 3, reorder: false });
    expect(reliability(next.vendors[1], next).score).toBeLessThan(before);
  });

  it("never leaves the 0-100 range", () => {
    const score = reliability({ ...doc.vendors[0], yearsActive: 99, reviewScore: 5, reviewCount: 9999, responseRate: 100 }, doc).score;
    expect(score).toBeLessThanOrEqual(100);
    expect(score).toBeGreaterThanOrEqual(0);
  });
});

describe("rank", () => {
  const doc = desk();

  it("orders each lane by its own measure", () => {
    const cheap = rank(doc, { lane: "cheapest", category: "hoodies" });
    const best = rank(doc, { lane: "quality", category: "hoodies" });
    expect(cheap[0].product.name).toMatch(/280gsm/);
    expect(best[0].product.name).toMatch(/400gsm/);
  });

  it("stamps the lane winners, and the stamp survives any sort", () => {
    for (const lane of ["cheapest", "quality", "value"] as const) {
      const rows = rank(doc, { lane });
      expect(rows.filter((r) => r.wins.includes("cheapest"))).toHaveLength(1);
      expect(rows.filter((r) => r.wins.includes("quality"))).toHaveLength(1);
      expect(rows.filter((r) => r.wins.includes("value"))).toHaveLength(1);
    }
  });

  it("gives every row every number, whichever lane is on", () => {
    const row = rank(doc, { lane: "cheapest" })[0];
    expect(row.landed.landedCents).toBeGreaterThan(0);
    expect(row.margin.marginPct).toBeTypeOf("number");
    expect(row.quality.score).toBeTypeOf("number");
    expect(row.reliability.score).toBeTypeOf("number");
    expect(row.valueScore).toBeTypeOf("number");
  });

  it("filters by what the owner can actually buy", () => {
    expect(rank(doc, { maxMoq: 50 }).every((r) => r.product.moq <= 50)).toBe(true);
    expect(rank(doc, { minGsm: 400 }).every((r) => (r.product.gsm ?? 0) >= 400)).toBe(true);
    expect(rank(doc, { market: "1688" }).every((r) => r.vendor?.market === "1688")).toBe(true);
    expect(rank(doc, { maxLandedCents: 1000 }).every((r) => r.landed.landedCents <= 1000)).toBe(true);
  });

  it("searches supplier, product and fabric alike", () => {
    expect(rank(doc, { q: "ruixin" })).toHaveLength(1);
    expect(rank(doc, { q: "french terry" })).toHaveLength(1);
    expect(rank(doc, { q: "nothing here" })).toHaveLength(0);
  });
});

describe("valueScores", () => {
  it("scores quality per dollar across the set, not absolutely", () => {
    const out = valueScores([
      { qualityScore: 80, landedCents: 1000 },
      { qualityScore: 40, landedCents: 1000 },
      { qualityScore: 80, landedCents: 2000 },
    ]);
    expect(out[0]).toBeGreaterThan(out[1]);
    expect(out[0]).toBeGreaterThan(out[2]);
    expect(Math.max(...out)).toBeLessThanOrEqual(100);
  });

  it("does not divide by a missing price", () => {
    expect(valueScores([{ qualityScore: 80, landedCents: 0 }])).toEqual([0]);
  });
});

describe("verdictLine", () => {
  it("names the best value and what the cheaper one costs you", () => {
    const line = verdictLine(rank(desk(), { lane: "value", category: "hoodies" }));
    expect(line).toMatch(/Best value|both the cheapest/);
  });

  it("teaches instead of saying nothing when the desk is empty", () => {
    expect(verdictLine([])).toMatch(/Tell the chat/i);
  });

  // Shipped broken once: the caveat is a whole sentence, so folding it in
  // behind a "which" read "than Shantou Ruixin, which 280 gsm is thin for
  // hoodies". The catch gets its own sentence or the line is not English.
  it("gives the cheap one's catch its own sentence, never a 'which' clause", () => {
    const d = desk();
    const rows = rank(d, { lane: "value", category: "hoodies" });
    const cheap = rows.find((r) => r.wins.includes("cheapest"));
    const value = rows.find((r) => r.wins.includes("value"));
    // Asserted, never skipped: a guard that returns early here would turn this
    // into a test that passes without testing anything. The fixture's 280gsm
    // poly hoodie IS the cheapest and IS NOT the best value, and it carries a
    // catch - if that ever stops being true, this fails loudly and gets fixed.
    expect(cheap).toBeDefined();
    expect(value).toBeDefined();
    expect(cheap!.product.id).not.toBe(value!.product.id);
    expect(cheap!.quality.caveats.length).toBeGreaterThan(0);
    const line = verdictLine(rows);
    expect(line).not.toMatch(/, which \d/);
    expect(line).toMatch(/The catch on the cheap one:/);
    expect(line.endsWith(".")).toBe(true);
  });
});

describe("saving", () => {
  it("updates a supplier instead of duplicating them, whatever the spelling", () => {
    let doc = desk();
    const n = doc.vendors.length;
    doc = saveVendor(doc, { name: "dongguan hongtu apparel co., ltd", city: "Dongguan" }).doc;
    expect(doc.vendors).toHaveLength(n);
    expect(doc.vendors.find((v) => v.city === "Dongguan")).toBeTruthy();
  });

  it("matches a supplier through the words that mean nothing", () => {
    const doc = desk();
    expect(matchVendor(doc, "Shantou Ruixin Knitwear Co Ltd")?.id).toBe(doc.vendors[1].id);
    expect(matchVendor(doc, "Someone Else")).toBeNull();
  });

  it("records a price change as history rather than overwriting it", () => {
    let doc = desk();
    const before = doc.products[0];
    doc = saveProduct(doc, { vendorId: before.vendorId, name: before.name, unitCents: 760 }).doc;
    const after = doc.products.find((p) => p.id === before.id)!;
    expect(after.unitCents).toBe(760);
    expect(after.priceHistory).toHaveLength(2);
    expect(after.priceHistory.map((h) => h.unitCents)).toEqual([840, 760]);
  });

  it("refuses a product with no supplier on the desk", () => {
    expect(() => saveProduct(desk(), { vendorId: "nope", name: "x" })).toThrow(/not on the desk/i);
  });
});

describe("samples and purchases", () => {
  it("stamps the date of the step a sample reached", () => {
    let doc = desk();
    const made = logSample(doc, doc.products[0].id, { costCents: 2500 });
    doc = advanceSample(made.doc, made.sample.id, "arrived");
    const sample = doc.samples[0];
    expect(sample.status).toBe("arrived");
    expect(sample.arrivedAt).toBeTruthy();
    expect(sample.shippedAt).toBeUndefined();
  });

  it("works a real order's cost out from what was actually paid", () => {
    const o = { id: "o1", productId: "p", qty: 100, unitCents: 840, freightCents: 21_000, dutyCents: 13_400, feesCents: 2_500, status: "arrived" as const, orderedAt: "" };
    const { perPieceCents, totalCents } = purchaseLanded(o);
    expect(totalCents).toBe(120_900);
    expect(perPieceCents).toBe(1209);
  });
});

describe("compare", () => {
  it("pins up to four and drops the oldest past that", () => {
    let doc = desk();
    for (const p of doc.products) doc = toggleCompare(doc, p.id);
    expect(doc.compare).toHaveLength(3);
    expect(comparison(doc)).toHaveLength(3);
    doc = toggleCompare(doc, doc.products[0].id);
    expect(doc.compare).toHaveLength(2);
  });
});

describe("deleting", () => {
  it("takes a supplier's products, samples, orders and messages with them", () => {
    let doc = desk();
    doc = logSample(doc, doc.products[0].id).doc;
    doc = logPurchase(doc, doc.products[0].id, { qty: 50 }).doc;
    doc = toggleCompare(doc, doc.products[0].id);
    const next = removeVendor(doc, doc.vendors[0].id);
    expect(next.vendors).toHaveLength(1);
    expect(next.products.every((p) => p.vendorId !== doc.vendors[0].id)).toBe(true);
    expect(next.samples).toHaveLength(0);
    expect(next.purchases).toHaveLength(0);
    expect(next.compare).toHaveLength(0);
  });
});

describe("normalizeDoc", () => {
  it("opens an empty, broken or missing doc without throwing", () => {
    for (const raw of [null, undefined, {}, [], "nonsense", { vendors: "no", products: 7 }]) {
      const doc = normalizeDoc(raw);
      expect(doc.vendors).toEqual([]);
      expect(doc.products).toEqual([]);
      expect(doc.costing.freight).toBe("sea");
    }
  });

  it("drops rows whose vendor or product is gone, so nothing orphans", () => {
    const doc = normalizeDoc({
      vendors: [{ id: "v1", name: "Keep", market: "alibaba", maker: "factory" }],
      products: [
        { id: "p1", vendorId: "v1", name: "Keep", unitCents: 100, moq: 1, priceHistory: [] },
        { id: "p2", vendorId: "gone", name: "Drop", unitCents: 100, moq: 1, priceHistory: [] },
      ],
      samples: [{ id: "s1", productId: "p2", status: "requested", requestedAt: "" }],
      compare: ["p1", "p2"],
    });
    expect(doc.products.map((p) => p.id)).toEqual(["p1"]);
    expect(doc.samples).toHaveLength(0);
    expect(doc.compare).toEqual(["p1"]);
  });

  it("repairs a market or category it does not know", () => {
    const doc = normalizeDoc({ vendors: [{ id: "v1", name: "X", market: "etsy", maker: "wizard" }] });
    expect(doc.vendors[0].market).toBe("other");
    expect(doc.vendors[0].maker).toBe("unknown");
  });
});

describe("summary", () => {
  it("counts the desk the way the owner reads it", () => {
    const s = summary(desk());
    expect(s.vendors).toBe(2);
    expect(s.products).toBe(3);
    expect(s.factories).toBe(1);
    expect(s.bestValue).toBeTruthy();
    expect(s.verdict).toBeTypeOf("string");
  });
});

// --- The harness's hands ----------------------------------------------------

describe("the tool list", () => {
  it("gives every tool a name, a description and a schema", () => {
    expect(TOOLS.length).toBeGreaterThanOrEqual(10);
    for (const t of TOOLS) {
      expect(t.name).toMatch(/^[a-z_]+$/);
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.parameters).toHaveProperty("type", "object");
    }
  });

  it("can write every part of the database the owner asked for", () => {
    const names = TOOLS.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(["save_vendor", "save_product", "rate_product", "log_sample", "log_purchase", "log_message", "set_costing", "show", "compare", "remove", "draft_negotiation"]),
    );
  });
});

describe("finding what the owner meant", () => {
  const doc = desk();
  it("matches a supplier or product by id, exact name or a fragment", () => {
    expect(findVendor(doc, doc.vendors[0].id)?.name).toMatch(/Hongtu/);
    expect(findVendor(doc, "hongtu")?.name).toMatch(/Hongtu/);
    expect(findVendor(doc, "nobody")).toBeNull();
    expect(findProduct(doc, "boxy")?.name).toMatch(/400gsm/);
    expect(findProduct(doc, "hoodie", doc.vendors[1].id)?.name).toMatch(/280gsm/);
  });
});

describe("applyTool", () => {
  it("really saves a supplier and says what it did", () => {
    const out = applyTool(desk(), "save_vendor", { name: "Quanzhou Jinjiang Knit", market: "alibaba", maker: "factory", yearsActive: 6 });
    expect(out.doc.vendors).toHaveLength(3);
    expect(out.said).toMatch(/Saved Quanzhou Jinjiang Knit on Alibaba/);
    expect(out.said).toMatch(/reliability \d+\/100/);
  });

  it("saves a product and reports the landed cost and margin from the real numbers", () => {
    const out = applyTool(desk(), "save_product", { vendor: "hongtu", name: "Poncho", category: "ponchos", unitPrice: 9.5, moq: 60, gsm: 300, fabric: "100% cotton" });
    expect(out.doc.products).toHaveLength(4);
    expect(out.said).toMatch(/\$9\.50 a piece, MOQ 60, lands at \$/);
    expect(out.view?.category).toBe("ponchos");
  });

  it("creates the supplier on the spot when the product names one that is new", () => {
    const out = applyTool(desk(), "save_product", { vendor: "Brand New Factory", name: "Jogger", unitPrice: 7 });
    expect(out.doc.vendors.map((v) => v.name)).toContain("Brand New Factory");
    expect(out.doc.products.some((p) => p.name === "Jogger")).toBe(true);
  });

  it("records the owner's verdict and says it now outranks the stars", () => {
    const doc = desk();
    const out = applyTool(doc, "rate_product", { product: "boxy", rating: 9, reorder: true, verdict: "love" });
    expect(out.doc.products.find((p) => p.id === doc.products[0].id)?.myRating).toBe(9);
    expect(out.said).toMatch(/9\/10, would order again/);
  });

  it("re-prices every row when the costing changes", () => {
    const doc = desk();
    const before = landedCost(doc.products[0], doc.costing).landedCents;
    const out = applyTool(doc, "set_costing", { freight: "air", dutyPct: 25, qty: 200 });
    expect(out.doc.costing.freight).toBe("air");
    expect(out.doc.costing.dutyPct).toBe(25);
    expect(landedCost(out.doc.products[0], out.doc.costing).landedCents).toBeGreaterThan(before);
    expect(out.said).toMatch(/air freight, 25% duty/);
  });

  it("changes what the board shows without writing anything", () => {
    const doc = desk();
    const out = applyTool(doc, "show", { lane: "cheapest", category: "hoodies", maxMoq: 100 });
    expect(out.readOnly).toBe(true);
    expect(out.doc).toEqual(doc);
    expect(out.view?.lane).toBe("cheapest");
    expect(out.said).toMatch(/by cheapest/);
  });

  it("pins a comparison and clears it", () => {
    const doc = desk();
    const pinned = applyTool(doc, "compare", { products: ["boxy", "280gsm"] });
    expect(pinned.doc.compare).toHaveLength(2);
    expect(pinned.said).toMatch(/ vs /);
    expect(applyTool(pinned.doc, "compare", { products: [] }).doc.compare).toEqual([]);
  });

  it("says what it could not find instead of failing silently", () => {
    for (const [name, args] of [
      ["rate_product", { product: "ghost" }],
      ["log_sample", { product: "ghost" }],
      ["log_message", { vendor: "ghost", dir: "out", body: "hi" }],
      ["remove", { vendor: "ghost" }],
      ["draft_negotiation", { vendor: "ghost" }],
    ] as const) {
      const out = applyTool(desk(), name, args as Record<string, unknown>);
      expect(out.readOnly).toBe(true);
      expect(out.said).toMatch(/couldn't find|could not find/i);
    }
  });

  it("warns plainly before a delete rather than after it", () => {
    const out = applyTool(desk(), "remove", { vendor: "hongtu" });
    expect(out.said).toMatch(/cannot be undone/i);
    expect(out.doc.vendors).toHaveLength(1);
  });

  it("does not invent a tool it was never given", () => {
    expect(applyTool(desk(), "launch_rocket", {}).said).toMatch(/don't have a tool/i);
  });
});

describe("negotiationScript", () => {
  it("quotes the competing offer by its real number", () => {
    const doc = desk();
    const script = negotiationScript(doc, doc.vendors[0], doc.products[0], "lower price");
    expect(script).toMatch(/\$5\.95 a piece on MOQ 300/);
    expect(script).toMatch(/Dongguan Hongtu Apparel/);
  });

  it("asks for the right thing for each goal", () => {
    const doc = desk();
    expect(negotiationScript(doc, doc.vendors[0], doc.products[0], "lower MOQ")).toMatch(/a lower minimum/);
    expect(negotiationScript(doc, doc.vendors[0], doc.products[0], "free samples")).toMatch(/credited samples/);
    expect(negotiationScript(doc, doc.vendors[0], doc.products[0], "payment terms")).toMatch(/better payment terms/);
  });

  it("asks for the numbers it needs instead of making them up", () => {
    const doc = saveVendor({ ...EMPTY_DOC }, { name: "Bare Supplier" });
    expect(negotiationScript(doc.doc, doc.vendor, null)).toMatch(/Nothing is saved under/);
  });
});

describe("offlineRead", () => {
  const doc = desk();

  it("fills the database with no model at all", () => {
    const add = offlineRead(doc, "add Nanchang Yiyang Garment on 1688");
    expect(add?.name).toBe("save_vendor");
    expect(add?.args.market).toBe("1688");

    const product = offlineRead(doc, "Hangzhou Luoqi Textile, $7.95, moq 200, 450gsm, 100% cotton heavy fleece");
    expect(product?.name).toBe("save_product");
    expect(product?.args.unitPrice).toBe("7.95");
    expect(product?.args.moq).toBe("200");
    expect(product?.args.gsm).toBe("450");
  });

  it("reads a lane, a filter and a rating out of plain words", () => {
    expect(offlineRead(doc, "show me the cheapest hoodies under $10")?.args).toMatchObject({ lane: "cheapest", category: "hoodies", maxLanded: "10" });
    expect(offlineRead(doc, "best value with moq under 50")?.args).toMatchObject({ lane: "value", maxMoq: "50" });
    expect(offlineRead(doc, "rate the boxy hoodie 8, would order again")?.args).toMatchObject({ rating: "8", reorder: true });
  });

  it("stays quiet when it is not sure, so the model takes the turn", () => {
    expect(offlineRead(doc, "what do you think of chinese suppliers in general")).toBeNull();
    expect(offlineRead(doc, "")).toBeNull();
    expect(offlineRead(doc, "hello")).toBeNull();
  });
});

describe("systemNote", () => {
  it("tells the model what is really on the desk, with ids it can use", () => {
    const note = systemNote(desk());
    expect(note).toMatch(/2 suppliers, 3 products/);
    expect(note).toMatch(/Dongguan Hongtu Apparel \(Alibaba, factory, id v-/);
    expect(note).toMatch(/Never invent a supplier/);
    expect(note).toMatch(/sea freight, 16% duty/);
  });

  it("does not break on an empty desk", () => {
    expect(systemNote(EMPTY_DOC)).toMatch(/0 suppliers, 0 products/);
  });
});

describe("the Websites library sees the desk", () => {
  it("offers every supplier and product link it holds, and nothing it does not", () => {
    const d = desk();
    // One supplier deliberately has no link: a link nobody pasted must not
    // become an empty row in the owner's library.
    const withUrl = d.vendors.filter((v) => v.url).length;
    const productsWithUrl = d.products.filter((p) => p.url).length;
    const sites = sourcingWebsites(d);
    expect(sites).toHaveLength(withUrl + productsWithUrl);
    expect(sites.every((s) => s.url && s.kind === "supplier")).toBe(true);
    expect(sites.every((s) => s.label === "Vendor Sourcing")).toBe(true);
    // Ids are stable and unique, so re-reading the desk does not duplicate rows.
    expect(new Set(sites.map((s) => s.id)).size).toBe(sites.length);
  });

  it("says which marketplace a supplier came from, so the row reads on its own", () => {
    const d = desk();
    const v = d.vendors.find((x) => x.url && x.market === "alibaba" && x.maker === "factory");
    expect(v).toBeDefined();
    const row = sourcingWebsites(d).find((s) => s.id === `sourcing-vendor:${v!.id}`);
    expect(row?.note).toBe("Factory-direct on Alibaba");
    expect(row?.about?.category).toBe("Suppliers & wholesale");
  });
});

describe("the clerk keeps the owner's own words", () => {
  it("names a product what the owner called it, not a label built from its category", () => {
    const d = desk();
    const read = offlineRead(d, "Dongguan Hongtu Apparel, 380gsm boxy hoodie, $6.80, moq 120, 80/20 cotton-poly fleece");
    expect(read?.name).toBe("save_product");
    // "Hoodies 380gsm" is what it used to produce: the owner's description
    // thrown away for one the app invented.
    expect(read?.args.name).toBe("380gsm boxy hoodie");
    expect(read?.args.gsm).toBe("380");
    expect(read?.args.moq).toBe("120");
    expect(read?.args.unitPrice).toBe("6.80");
  });

  it("still builds a name when the owner only gave numbers", () => {
    const d = desk();
    const read = offlineRead(d, "Dongguan Hongtu Apparel, hoodies, $5.00, moq 100, 300gsm");
    expect(read?.args.name).toBe("Hoodies 300gsm");
  });
});

describe("what the chat shows after it saves", () => {
  const one = applyTool(normalizeDoc(null), "save_product", { vendor: "Luoqi", name: "Fleece hoodie", category: "hoodies", unitPrice: 7.95, moq: 200, gsm: 450 }).doc;

  it("is the row, with what a piece really lands at", () => {
    const row = deskRow(one, "save_product", { vendor: "Luoqi", name: "Fleece hoodie" });
    expect(row).toMatchObject({ name: "Fleece hoodie", detail: "Luoqi · MOQ 200 · 450gsm", figureNote: "landed" });
    expect(row?.figure).toMatch(/^\$\d/);
    // One product is not "the best" of anything.
    expect(row?.best).toBe(false);
  });

  it("shows no price it was never given", () => {
    const doc = applyTool(one, "save_product", { vendor: "Luoqi", name: "Mystery tee" }).doc;
    expect(deskRow(doc, "save_product", { vendor: "Luoqi", name: "Mystery tee" })?.figure).toBeUndefined();
  });

  it("is a supplier when a supplier was saved, and nothing after a delete", () => {
    expect(deskRow(one, "save_vendor", { name: "Luoqi" })?.name).toBe("Luoqi");
    expect(deskRow(one, "remove", { vendor: "Luoqi" })).toBeNull();
  });

  it("tells the brain what is on the board right now", () => {
    expect(deskBrief(one)).toContain("1. Fleece hoodie");
    expect(deskBrief(normalizeDoc(null))).toContain("The board is empty.");
  });
});

// ---------------------------------------------------------------------------
// The owner pasted an Alibaba link and said "add this vendor". The chat
// answered "ok" and saved nothing. Two separate failures, one test block each.
// ---------------------------------------------------------------------------

describe("a pasted marketplace link", () => {
  const LINK =
    "https://www.alibaba.com/product-detail/Soaring-Raven-Hooded-Blanket-Cape-Cotton_1601988556999.html?spm=a2706.7835515.0.0.73a55e37Nb51Y1";

  it("reads the market and the product name out of the URL itself", () => {
    const read = offlineRead(EMPTY_DOC, `add this vendor ${LINK}`);
    expect(read).not.toBeNull();
    expect(read!.name).toBe("save_product");
    expect(read!.args.market).toBe("alibaba");
    expect(read!.args.name).toBe("Soaring Raven Hooded Blanket Cape Cotton");
    expect(read!.args.url).toContain("alibaba.com/product-detail/");
  });

  it("drops the tracking query so the saved link is the listing", () => {
    const read = offlineRead(EMPTY_DOC, LINK);
    expect(String(read!.args.url)).not.toContain("spm=");
  });

  it("invents no price, no MOQ and no supplier name", () => {
    const read = offlineRead(EMPTY_DOC, `add this vendor ${LINK}`);
    expect(read!.args.unitPrice).toBeUndefined();
    expect(read!.args.moq).toBeUndefined();
    expect(read!.args.gsm).toBeUndefined();
  });

  it("files it under the category the words really say", () => {
    const read = offlineRead(EMPTY_DOC, LINK);
    expect(read!.args.category).toBe("ponchos");
  });

  it("saves a real row, and says what is still missing", () => {
    const read = offlineRead(EMPTY_DOC, `add this vendor ${LINK}`);
    const out = applyTool(EMPTY_DOC, read!.name, read!.args);
    expect(out.doc.products).toHaveLength(1);
    expect(out.doc.products[0].name).toBe("Soaring Raven Hooded Blanket Cape Cotton");
    expect(out.doc.products[0].url).toContain("alibaba.com");
    expect(out.said.toLowerCase()).toMatch(/price|moq/);
  });

  it("reads 1688, AliExpress and Made-in-China links too", () => {
    expect(offlineRead(EMPTY_DOC, "https://detail.1688.com/offer/826381.html")!.args.market).toBe("1688");
    expect(offlineRead(EMPTY_DOC, "https://www.aliexpress.com/item/100500.html")!.args.market).toBe("aliexpress");
    expect(offlineRead(EMPTY_DOC, "https://www.made-in-china.com/showroom/x/product-detail/Fleece-Hoodie.html")!.args.market)
      .toBe("made-in-china");
  });

  it("leaves a sentence that is not a link alone", () => {
    expect(offlineRead(EMPTY_DOC, "what is the cheapest hoodie")?.name).not.toBe("save_product");
  });
});

describe("the model answered in prose and saved nothing", () => {
  it("rescues the write the owner actually asked for", () => {
    // What the live chat did: replied "Ok, I'll add that vendor for you." and
    // called no tool. The sentence still contains a real supplier, so the turn
    // must not end with nothing on the desk.
    const rescue = offlineRead(EMPTY_DOC, "save Hangzhou Luoqi Textile on Alibaba");
    expect(rescue).not.toBeNull();
    expect(rescue!.name).toBe("save_vendor");
  });

  it("does not rescue a sentence that only asks a question", () => {
    const read = offlineRead(EMPTY_DOC, "which of these is the better factory?");
    expect(read === null || read.name === "show").toBe(true);
  });
});

describe("adding a price to a product already on the desk", () => {
  const LINK = "https://www.alibaba.com/product-detail/Soaring-Raven-Hooded-Blanket-Cape-Cotton_1601988556999.html";

  function deskWithTheCape() {
    const read = offlineRead(EMPTY_DOC, `add this vendor ${LINK}`)!;
    return applyTool(EMPTY_DOC, read.name, read.args).doc;
  }

  it("updates that row instead of making a second one", () => {
    const desk = deskWithTheCape();
    const read = offlineRead(desk, "Soaring Raven Hooded Blanket Cape Cotton, $12.40, moq 30, 320gsm")!;
    const out = applyTool(desk, read.name, read.args);
    expect(out.doc.products).toHaveLength(1);
    expect(out.doc.products[0].unitCents).toBe(1240);
    expect(out.doc.products[0].moq).toBe(30);
    expect(out.doc.products[0].gsm).toBe(320);
  });

  it("does not invent a supplier named after the product", () => {
    const desk = deskWithTheCape();
    const read = offlineRead(desk, "Soaring Raven Hooded Blanket Cape Cotton, $12.40, moq 30, 320gsm")!;
    const out = applyTool(desk, read.name, read.args);
    expect(out.doc.vendors).toHaveLength(1);
    expect(out.doc.vendors[0].name).toBe("Unnamed Alibaba supplier");
  });

  it("keeps the link the row was saved with", () => {
    const desk = deskWithTheCape();
    const read = offlineRead(desk, "Soaring Raven Hooded Blanket Cape Cotton, $12.40, moq 30")!;
    const out = applyTool(desk, read.name, read.args);
    expect(out.doc.products[0].url).toContain("alibaba.com/product-detail/");
  });

  it("still opens a new row for a supplier it has never seen", () => {
    const desk = deskWithTheCape();
    const read = offlineRead(desk, "Nanchang Yiyang, 1688, $6.80, moq 100, 340gsm")!;
    const out = applyTool(desk, read.name, read.args);
    expect(out.doc.products).toHaveLength(2);
    expect(out.doc.vendors.map((v) => v.name)).toContain("Nanchang Yiyang");
  });
});

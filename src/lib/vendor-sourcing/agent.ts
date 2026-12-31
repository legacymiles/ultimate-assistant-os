// ---------------------------------------------------------------------------
// The harness's hands.
//
// The owner (2026-12-27): "u just make the website i will add vendors my self
// with the jarvis chat harness agent on the website." So the chat is not a
// chatbot bolted to a page - it is HOW the database is filled. Every tool below
// really writes to the desk, and every one reports in the owner's words what it
// changed, so a sentence typed into the dock ends as a row on the board.
//
// Pure. The model is called elsewhere; this file only says what the tools ARE,
// runs one against a doc, and can read a plain sentence with no model at all -
// because an app here must work with no keys set.
// ---------------------------------------------------------------------------

import {
  CATEGORIES,
  LANES,
  MARKETS,
  categoryLabel,
  landedCost,
  logMessage,
  logPurchase,
  logSample,
  purchaseLanded,
  margin,
  marketLabel,
  money,
  parseMoney,
  quality,
  rank,
  rateProduct,
  reliability,
  removeProduct,
  removeVendor,
  saveProduct,
  saveVendor,
  suggestRetail,
  toggleCompare,
  verdictLine,
  type Category,
  type Freight,
  type Lane,
  type Maker,
  type Market,
  type Product,
  type RankOptions,
  type SourcingDoc,
  type Vendor,
  type Verdict,
} from "./engine";

/** What the board should show after a turn. The chat drives the screen too. */
export interface ViewChange extends RankOptions {}

export interface ToolResult {
  doc: SourcingDoc;
  /** One line, in plain words, of what really changed. Shown in the dock. */
  said: string;
  /** Set when the tool changed what the board is showing. */
  view?: ViewChange;
  /** Set when the tool wrote nothing and is only answering. */
  readOnly?: boolean;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const n = (v: unknown): number | undefined => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const parsed = parseFloat(String(v ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(parsed) ? parsed : undefined;
};
const bool = (v: unknown): boolean | undefined =>
  typeof v === "boolean" ? v : /^(yes|true|y)$/i.test(String(v ?? "")) ? true : /^(no|false|n)$/i.test(String(v ?? "")) ? false : undefined;

const asMarket = (v: unknown): Market | undefined => {
  const k = str(v).toLowerCase().replace(/[\s_]+/g, "-");
  return MARKETS.find((m) => m.id === k || m.label.toLowerCase() === k)?.id;
};
const asCategory = (v: unknown): Category | undefined => {
  const k = str(v).toLowerCase().replace(/[\s_]+/g, "-").replace(/s$/, "");
  return CATEGORIES.find((c) => c.id === k || c.id === `${k}s` || c.label.toLowerCase().replace(/[^a-z]/g, "") === k.replace(/[^a-z]/g, ""))?.id;
};
const asMaker = (v: unknown): Maker | undefined => {
  const k = str(v).toLowerCase();
  if (/factor|direct|manufact|mill/.test(k)) return "factory";
  if (/trad|middle|reseller|agent/.test(k)) return "trading";
  if (/unknown|not sure/.test(k)) return "unknown";
  return undefined;
};
const asVerdict = (v: unknown): Verdict | undefined => {
  const k = str(v).toLowerCase();
  if (/love|great|excellent/.test(k)) return "love";
  if (/like|good/.test(k)) return "like";
  if (/meh|ok|average|fine/.test(k)) return "meh";
  if (/dislike|bad|poor|hate|terrible/.test(k)) return "dislike";
  return undefined;
};
const asLane = (v: unknown): Lane | undefined => {
  const k = str(v).toLowerCase();
  if (/cheap|low|budget|price/.test(k)) return "cheapest";
  if (/qual|best made|heav|premium/.test(k)) return "quality";
  if (/value|deal|worth/.test(k)) return "value";
  return undefined;
};
const asFreight = (v: unknown): Freight | undefined => {
  const k = str(v).toLowerCase();
  if (/sea|boat|ocean|ship/.test(k)) return "sea";
  if (/air/.test(k)) return "air";
  if (/express|dhl|fedex|ups/.test(k)) return "express";
  return undefined;
};

/** Find the vendor the owner meant: id, exact name, then any name that contains it. */
export function findVendor(doc: SourcingDoc, ref: unknown): Vendor | null {
  const key = str(ref).toLowerCase();
  if (!key) return null;
  return (
    doc.vendors.find((v) => v.id === str(ref)) ??
    doc.vendors.find((v) => v.name.toLowerCase() === key) ??
    doc.vendors.find((v) => v.name.toLowerCase().includes(key)) ??
    doc.vendors.find((v) => key.includes(v.name.toLowerCase())) ??
    null
  );
}

/** Find the product the owner meant. "<vendor>'s hoodie" works because the vendor narrows it. */
export function findProduct(doc: SourcingDoc, ref: unknown, vendorRef?: unknown): Product | null {
  const key = str(ref).toLowerCase();
  const vendor = vendorRef ? findVendor(doc, vendorRef) : null;
  const pool = vendor ? doc.products.filter((p) => p.vendorId === vendor.id) : doc.products;
  if (!key) return pool.length === 1 ? pool[0] : null;
  return (
    pool.find((p) => p.id === str(ref)) ??
    pool.find((p) => p.name.toLowerCase() === key) ??
    pool.find((p) => p.name.toLowerCase().includes(key)) ??
    pool.find((p) => key.includes(p.name.toLowerCase())) ??
    doc.products.find((p) => p.id === str(ref)) ??
    null
  );
}

// --- The tool list the model is given --------------------------------------

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const marketEnum = MARKETS.map((m) => m.id);
const categoryEnum = CATEGORIES.map((c) => c.id);

export const TOOLS: ToolSpec[] = [
  {
    name: "save_vendor",
    description:
      "Save or update a supplier in the vendor database. Use this the moment the owner names a supplier. The same supplier named twice updates the existing row - it never makes a duplicate. Set maker to 'factory' only when it really is the factory; 'trading' marks a middleman, which the owner wants labelled.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "The supplier's name as the owner says it" },
        market: { type: "string", enum: marketEnum, description: "Where they were found" },
        maker: { type: "string", enum: ["factory", "trading", "unknown"] },
        url: { type: "string", description: "Link to their shop or the product page" },
        city: { type: "string" },
        yearsActive: { type: "number", description: "Years on the marketplace" },
        tradeAssurance: { type: "boolean" },
        responseRate: { type: "number", description: "0-100, as the marketplace states" },
        reviewScore: { type: "number", description: "0-5, as the marketplace states" },
        reviewCount: { type: "number" },
        notes: { type: "string" },
      },
      required: ["name"],
    },
  },
  {
    name: "save_product",
    description:
      "Save or update a product under a supplier, with its price and specs. Prices are in dollars per piece. If the supplier is not saved yet, call save_vendor first. A changed price is recorded as price history, so a better deal can be proved later.",
    parameters: {
      type: "object",
      properties: {
        vendor: { type: "string", description: "The supplier's name or id" },
        name: { type: "string", description: "What the product is, e.g. '400gsm boxy hoodie, blank'" },
        category: { type: "string", enum: categoryEnum },
        url: { type: "string" },
        unitPrice: { type: "number", description: "Dollars per piece at the MOQ" },
        moq: { type: "number", description: "Minimum order quantity in pieces" },
        gsm: { type: "number", description: "Fabric weight in grams per square metre" },
        fabric: { type: "string", description: "Composition as the vendor states it, e.g. '80/20 cotton-poly fleece'" },
        shipPerPiece: { type: "number", description: "Quoted shipping in dollars per piece, if the vendor gave one" },
        weightKg: { type: "number", description: "Shipped weight of one piece" },
        colors: { type: "array", items: { type: "string" } },
        reviewScore: { type: "number" },
        reviewCount: { type: "number" },
        retail: { type: "number", description: "What the owner sells it for, in dollars" },
        notes: { type: "string" },
      },
      required: ["vendor", "name"],
    },
  },
  {
    name: "rate_product",
    description:
      "Record the owner's OWN verdict on something they held: their 1-10 quality score, whether they liked it, and whether they would order it again. This outranks every marketplace star in the rankings.",
    parameters: {
      type: "object",
      properties: {
        product: { type: "string", description: "The product's name or id" },
        vendor: { type: "string", description: "The supplier, to narrow it down" },
        rating: { type: "number", description: "1-10" },
        verdict: { type: "string", enum: ["love", "like", "meh", "dislike"] },
        reorder: { type: "boolean", description: "Would they order it again?" },
        notes: { type: "string" },
      },
      required: ["product"],
    },
  },
  {
    name: "log_sample",
    description:
      "Track a sample: requested, paid, shipped, arrived or judged. Use it both to start a sample and to move an existing one along.",
    parameters: {
      type: "object",
      properties: {
        product: { type: "string" },
        vendor: { type: "string" },
        status: { type: "string", enum: ["requested", "paid", "shipped", "arrived", "judged", "cancelled"] },
        cost: { type: "number", description: "What the sample cost in dollars, shipping included" },
        tracking: { type: "string" },
        rating: { type: "number", description: "1-10, when it has been judged" },
        verdict: { type: "string", enum: ["love", "like", "meh", "dislike"] },
        notes: { type: "string" },
      },
      required: ["product"],
    },
  },
  {
    name: "log_purchase",
    description: "Record a real bulk order, so the true landed cost is worked out from what was actually paid.",
    parameters: {
      type: "object",
      properties: {
        product: { type: "string" },
        vendor: { type: "string" },
        qty: { type: "number" },
        unitPrice: { type: "number", description: "Dollars per piece actually paid" },
        freight: { type: "number", description: "Total freight for the order, in dollars" },
        duty: { type: "number", description: "Total duty for the order, in dollars" },
        fees: { type: "number", description: "Everything else for the order, in dollars" },
        status: { type: "string", enum: ["ordered", "produced", "shipped", "arrived", "cancelled"] },
        notes: { type: "string" },
      },
      required: ["product", "qty"],
    },
  },
  {
    name: "log_message",
    description:
      "Keep the negotiation history with a supplier: what was sent to them, or what they answered. The next message can then open on their last offer.",
    parameters: {
      type: "object",
      properties: {
        vendor: { type: "string" },
        dir: { type: "string", enum: ["out", "in"], description: "'out' = sent to them, 'in' = their reply" },
        body: { type: "string" },
      },
      required: ["vendor", "dir", "body"],
    },
  },
  {
    name: "set_costing",
    description:
      "Change how landed cost is worked out for everything: freight mode, duty %, fees % , fixed per-order cost and the quantity to price at.",
    parameters: {
      type: "object",
      properties: {
        freight: { type: "string", enum: ["sea", "air", "express"] },
        dutyPct: { type: "number" },
        feesPct: { type: "number" },
        perOrder: { type: "number", description: "Fixed per-order cost in dollars (broker, inspection)" },
        qty: { type: "number", description: "The quantity to work the per-piece maths out at" },
      },
    },
  },
  {
    name: "show",
    description:
      "Change what the board shows: which lane it is ranked by (cheapest, quality, value) and which rows are in it. Use this whenever the owner asks to see, sort, filter or find something among what is saved.",
    parameters: {
      type: "object",
      properties: {
        lane: { type: "string", enum: ["cheapest", "quality", "value"] },
        category: { type: "string", enum: [...categoryEnum, "all"] },
        market: { type: "string", enum: [...marketEnum, "all"] },
        maxMoq: { type: "number", description: "Only rows whose MOQ is at or under this" },
        maxLanded: { type: "number", description: "Only rows landing at or under this, in dollars" },
        minGsm: { type: "number" },
        minReliability: { type: "number", description: "0-100" },
        minMyRating: { type: "number", description: "1-10" },
        q: { type: "string", description: "Free text over supplier, product, fabric and notes" },
      },
    },
  },
  {
    name: "compare",
    description: "Pin up to 4 products side by side, or clear the comparison.",
    parameters: {
      type: "object",
      properties: {
        products: { type: "array", items: { type: "string" }, description: "Product names or ids. Empty clears it." },
      },
      required: ["products"],
    },
  },
  {
    name: "remove",
    description: "Delete a supplier (and everything under it) or a single product. Say which, by name.",
    parameters: {
      type: "object",
      properties: {
        vendor: { type: "string" },
        product: { type: "string" },
      },
    },
  },
  {
    name: "draft_negotiation",
    description:
      "Write a negotiation message to a supplier using the real numbers already on the desk - their price, their MOQ, and the best competing quote saved. Writes nothing to the database; it hands the owner the words.",
    parameters: {
      type: "object",
      properties: {
        vendor: { type: "string" },
        product: { type: "string" },
        goal: { type: "string", description: "What to push for: a lower price, a lower MOQ, free samples, better terms" },
      },
      required: ["vendor"],
    },
  },
];

/** The same list in OpenAI tool-calling shape. */
export const openAiTools = () => TOOLS.map((t) => ({ type: "function" as const, function: t }));

// --- Running one tool --------------------------------------------------------

const notFound = (what: string, name: unknown) =>
  `I couldn't find ${what} called "${str(name) || "that"}" on your desk. Tell me its supplier and I'll save it.`;

/**
 * Run one tool call against the desk.
 *
 * Never throws on a missing row: it says, in plain words, what it could not
 * find and what would fix it - a dead end with no way out is forbidden.
 */
export function applyTool(doc: SourcingDoc, name: string, args: Record<string, unknown>): ToolResult {
  switch (name) {
    case "save_vendor": {
      const vendorName = str(args.name);
      if (!vendorName) return { doc, said: "I need the supplier's name to save them.", readOnly: true };
      const existed = !!findVendor(doc, vendorName);
      const next = saveVendor(doc, {
        name: vendorName,
        market: asMarket(args.market) ?? "alibaba",
        maker: asMaker(args.maker) ?? "unknown",
        url: str(args.url) || undefined,
        city: str(args.city) || undefined,
        yearsActive: n(args.yearsActive),
        tradeAssurance: bool(args.tradeAssurance),
        responseRate: n(args.responseRate),
        reviewScore: n(args.reviewScore),
        reviewCount: n(args.reviewCount),
        notes: str(args.notes) || undefined,
      });
      const rel = reliability(next.vendor, next.doc);
      const flag = next.vendor.maker === "trading" ? " Labelled as a trading company, not the factory." : "";
      return {
        doc: next.doc,
        said: `${existed ? "Updated" : "Saved"} ${next.vendor.name} on ${marketLabel(next.vendor.market)} - reliability ${rel.score}/100.${flag}${
          next.doc.products.some((p) => p.vendorId === next.vendor.id) ? "" : " No product of theirs is saved yet."
        }`,
      };
    }

    case "save_product": {
      let working = doc;
      let vendor = findVendor(working, args.vendor);
      if (!vendor && str(args.vendor)) {
        const made = saveVendor(working, { name: str(args.vendor), market: asMarket(args.market) ?? "alibaba", maker: "unknown" });
        working = made.doc;
        vendor = made.vendor;
      }
      if (!vendor) return { doc, said: "Which supplier is that product from? Name them and I'll save both.", readOnly: true };

      const productName = str(args.name);
      if (!productName) return { doc, said: "What is the product? Even 'blank 400gsm hoodie' is enough.", readOnly: true };

      const unit = parseMoney(args.unitPrice);
      const ship = parseMoney(args.shipPerPiece);
      const retail = parseMoney(args.retail);
      const next = saveProduct(working, {
        vendorId: vendor.id,
        name: productName,
        category: asCategory(args.category) ?? "other",
        url: str(args.url) || undefined,
        unitCents: unit ?? 0,
        moq: Math.max(1, Math.round(n(args.moq) ?? 1)),
        gsm: n(args.gsm),
        fabric: str(args.fabric) || undefined,
        shipCents: ship ?? undefined,
        weightKg: n(args.weightKg),
        colors: Array.isArray(args.colors) ? args.colors.map(String).filter(Boolean) : undefined,
        reviewScore: n(args.reviewScore),
        reviewCount: n(args.reviewCount),
        retailCents: retail ?? undefined,
        notes: str(args.notes) || undefined,
      });

      const land = landedCost(next.product, next.doc.costing);
      const m = margin(next.product, next.doc.costing);
      const q = quality(next.product, vendor);
      const caveat = q.caveats[0] ? ` Watch out: ${q.caveats[0].toLowerCase()}.` : "";
      return {
        doc: next.doc,
        said: unit
          ? `Saved ${next.product.name} from ${vendor.name}: ${money(land.unitCents)} a piece, MOQ ${next.product.moq}, lands at ${money(
              land.landedCents,
            )} - ${m.marginPct}% margin at ${money(m.retailCents)}.${caveat}`
          : `Saved ${next.product.name} from ${vendor.name}. Give me a price and I'll work out the landed cost.`,
        view: { category: next.product.category },
      };
    }

    case "rate_product": {
      const product = findProduct(doc, args.product, args.vendor);
      if (!product) return { doc, said: notFound("a product", args.product), readOnly: true };
      const rating = n(args.rating);
      const next = rateProduct(doc, product.id, {
        myRating: rating,
        verdict: asVerdict(args.verdict),
        reorder: bool(args.reorder) ?? undefined,
        tested: true,
        notes: str(args.notes) || undefined,
      });
      const after = next.products.find((p) => p.id === product.id)!;
      const again = after.reorder === true ? ", would order again" : after.reorder === false ? ", would NOT order again" : "";
      return {
        doc: next,
        said: `Logged your verdict on ${product.name}: ${after.myRating ?? "—"}/10${again}. It now outranks the marketplace stars in every lane.`,
      };
    }

    case "log_sample": {
      const product = findProduct(doc, args.product, args.vendor);
      if (!product) return { doc, said: notFound("a product", args.product), readOnly: true };
      const status = ["requested", "paid", "shipped", "arrived", "judged", "cancelled"].includes(str(args.status))
        ? (str(args.status) as "requested")
        : "requested";
      const cost = parseMoney(args.cost);
      const next = logSample(doc, product.id, {
        status,
        costCents: cost ?? undefined,
        tracking: str(args.tracking) || undefined,
        rating: n(args.rating),
        verdict: asVerdict(args.verdict),
        notes: str(args.notes) || undefined,
      });
      return {
        doc: next.doc,
        said: `Sample of ${product.name} logged as ${status}${cost ? ` at ${money(cost)}` : ""}. It shows in Samples until you judge it.`,
      };
    }

    case "log_purchase": {
      const product = findProduct(doc, args.product, args.vendor);
      if (!product) return { doc, said: notFound("a product", args.product), readOnly: true };
      const qty = Math.max(1, Math.round(n(args.qty) ?? product.moq));
      const next = logPurchase(doc, product.id, {
        qty,
        unitCents: parseMoney(args.unitPrice) ?? product.unitCents,
        freightCents: parseMoney(args.freight) ?? undefined,
        dutyCents: parseMoney(args.duty) ?? undefined,
        feesCents: parseMoney(args.fees) ?? undefined,
        status: (["ordered", "produced", "shipped", "arrived", "cancelled"].includes(str(args.status)) ? str(args.status) : "ordered") as "ordered",
        notes: str(args.notes) || undefined,
      });
      const { perPieceCents } = purchaseLanded(next.purchase);
      return {
        doc: next.doc,
        said: `Order logged: ${qty} x ${product.name} at ${money(next.purchase.unitCents)} - ${money(perPieceCents)} a piece all in. It counts towards that supplier's reliability now.`,
      };
    }

    case "log_message": {
      const vendor = findVendor(doc, args.vendor);
      if (!vendor) return { doc, said: notFound("a supplier", args.vendor), readOnly: true };
      const body = str(args.body);
      if (!body) return { doc, said: "What was said? I'll keep it on their thread.", readOnly: true };
      const next = logMessage(doc, vendor.id, str(args.dir) === "in" ? "in" : "out", body);
      return {
        doc: next.doc,
        said: `Kept on ${vendor.name}'s thread. ${next.doc.messages.filter((m) => m.vendorId === vendor.id).length} messages with them now.`,
      };
    }

    case "set_costing": {
      const perOrder = parseMoney(args.perOrder);
      const costing = {
        ...doc.costing,
        freight: asFreight(args.freight) ?? doc.costing.freight,
        dutyPct: n(args.dutyPct) ?? doc.costing.dutyPct,
        feesPct: n(args.feesPct) ?? doc.costing.feesPct,
        perOrderCents: perOrder ?? doc.costing.perOrderCents,
        qty: Math.max(1, Math.round(n(args.qty) ?? doc.costing.qty)),
      };
      const next = { ...doc, costing };
      return {
        doc: next,
        said: `Landed cost now works out on ${costing.freight} freight, ${costing.dutyPct}% duty, ${costing.feesPct}% fees, ${money(
          costing.perOrderCents,
        )} an order, at ${costing.qty} pieces. Every row re-priced.`,
      };
    }

    case "show": {
      const maxLanded = parseMoney(args.maxLanded);
      const view: ViewChange = {
        lane: asLane(args.lane),
        category: str(args.category) === "all" ? "all" : asCategory(args.category),
        market: str(args.market) === "all" ? "all" : asMarket(args.market),
        maxMoq: n(args.maxMoq),
        maxLandedCents: maxLanded ?? undefined,
        minGsm: n(args.minGsm),
        minReliability: n(args.minReliability),
        minMyRating: n(args.minMyRating),
        q: str(args.q) || undefined,
      };
      const rows = rank(doc, view);
      const lane = view.lane ?? "value";
      const laneLabel = LANES.find((l) => l.id === lane)?.label ?? "Best value";
      if (!rows.length) {
        return {
          doc,
          view,
          readOnly: true,
          said: `Nothing on the desk matches that yet${doc.products.length ? "" : " - nothing is saved at all"}. Tell me a supplier and a price and it lands on the board.`,
        };
      }
      return {
        doc,
        view,
        readOnly: true,
        said: `${rows.length} row${rows.length === 1 ? "" : "s"} by ${laneLabel.toLowerCase()}. ${verdictLine(rows)}`,
      };
    }

    case "compare": {
      const refs = Array.isArray(args.products) ? args.products : [];
      if (!refs.length) return { doc: { ...doc, compare: [] }, said: "Cleared the comparison." };
      let next = { ...doc, compare: [] as string[] };
      const named: string[] = [];
      for (const ref of refs.slice(0, 4)) {
        const product = findProduct(next, ref);
        if (product) {
          next = toggleCompare(next, product.id);
          named.push(product.name);
        }
      }
      if (!named.length) return { doc, said: "I couldn't find any of those on your desk.", readOnly: true };
      return { doc: next, said: `Pinned side by side: ${named.join(" vs ")}.` };
    }

    case "remove": {
      if (str(args.vendor)) {
        const vendor = findVendor(doc, args.vendor);
        if (!vendor) return { doc, said: notFound("a supplier", args.vendor), readOnly: true };
        const lost = doc.products.filter((p) => p.vendorId === vendor.id).length;
        return {
          doc: removeVendor(doc, vendor.id),
          said: `Deleted ${vendor.name}${lost ? ` and their ${lost} product${lost === 1 ? "" : "s"}` : ""}. That cannot be undone.`,
        };
      }
      if (str(args.product)) {
        const product = findProduct(doc, args.product);
        if (!product) return { doc, said: notFound("a product", args.product), readOnly: true };
        return { doc: removeProduct(doc, product.id), said: `Deleted ${product.name}. That cannot be undone.` };
      }
      return { doc, said: "Say which supplier or product to delete.", readOnly: true };
    }

    case "draft_negotiation": {
      const vendor = findVendor(doc, args.vendor);
      if (!vendor) return { doc, said: notFound("a supplier", args.vendor), readOnly: true };
      return { doc, readOnly: true, said: negotiationScript(doc, vendor, findProduct(doc, args.product, vendor.id), str(args.goal)) };
    }

    default:
      return { doc, said: `I don't have a tool called ${name}.`, readOnly: true };
  }
}

/**
 * A negotiation message built from what is really on the desk.
 *
 * Generic haggling advice is worthless; a competing quote by name and number is
 * what actually moves a price, so that is what this puts in their hands.
 */
export function negotiationScript(doc: SourcingDoc, vendor: Vendor, product: Product | null, goal = ""): string {
  const theirs = product ?? doc.products.find((p) => p.vendorId === vendor.id) ?? null;
  if (!theirs) return `Nothing is saved under ${vendor.name} yet. Give me their product and price and I'll write the message.`;

  const rows = rank(doc, { lane: "cheapest", category: theirs.category });
  const rival = rows.find((r) => r.product.vendorId !== vendor.id) ?? null;
  const mine = landedCost(theirs, doc.costing);
  const want = /moq|minimum/i.test(goal)
    ? "a lower minimum"
    : /sample/i.test(goal)
      ? "free or credited samples"
      : /term|payment/i.test(goal)
        ? "better payment terms"
        : "a lower price";

  const lines = [
    `Hi ${vendor.name}, I'm placing a repeat order on ${theirs.name.toLowerCase()} and I want to run it through you.`,
    rival
      ? `I have a quote at ${money(rival.landed.unitCents)} a piece on MOQ ${rival.product.moq}${
          rival.product.gsm ? ` at ${rival.product.gsm} GSM` : ""
        }. Yours is ${money(theirs.unitCents)} on MOQ ${theirs.moq}.`
      : `Your quote is ${money(theirs.unitCents)} a piece on MOQ ${theirs.moq}, which lands at ${money(mine.landedCents)} for me.`,
    want === "a lower price"
      ? `Can you do ${money(Math.round(theirs.unitCents * 0.88))} at ${Math.max(theirs.moq, doc.costing.qty)} pieces? At that price I order every month rather than once.`
      : want === "a lower minimum"
        ? `Can you run ${Math.max(30, Math.round(theirs.moq / 2))} pieces for a first order? If the quality holds I move to ${theirs.moq * 3} a month.`
        : want === "free or credited samples"
          ? `Send me a sample and credit it against the first bulk order - I'll pay the freight.`
          : `Can you do 30% deposit, 70% against the B/L copy? I can commit to ${Math.max(theirs.moq, doc.costing.qty)} pieces on those terms.`,
    `Confirm the fabric as ${theirs.fabric ?? "stated"}${theirs.gsm ? ` at ${theirs.gsm} GSM` : ""} and tell me your per-piece carton weight so I can price the freight properly.`,
  ];

  return `Here is the message, built from your own numbers - ask for ${want}:\n\n${lines.join("\n\n")}`;
}

// --- No model, no problem ----------------------------------------------------

/**
 * Read a plain sentence with no AI at all.
 *
 * Covers the sentences the owner will actually type most - "save <vendor> on
 * alibaba", "hoodies $8.40 moq 50 400gsm from <vendor>", "show me the cheapest",
 * "rate it 8" - so the dock still fills the database on a host with no key set.
 * Returns null when it is not sure, and then the model (or a plain answer) takes over.
 */
// ---------------------------------------------------------------------------
// A pasted listing link.
//
// The owner's whole workflow is: find it on Alibaba, copy the address, paste
// it here. Before this, that sentence fell through every rule below and the
// desk stayed empty while the chat said "ok" - the exact failure they
// reported. A URL is not nothing: the host says which marketplace it is and
// the path carries the listing's own title. Both are FACTS read off the link,
// never a guess, and nothing else is filled in - no price, no MOQ, no GSM, no
// supplier name. The clerk saves the row and asks for the rest.
// ---------------------------------------------------------------------------

const MARKET_HOSTS: [RegExp, Market][] = [
  [/(^|\.)alibaba\./, "alibaba"],
  [/(^|\.)1688\./, "1688"],
  [/(^|\.)aliexpress\./, "aliexpress"],
  [/made-?in-?china\./, "made-in-china"],
  [/globalsources\./, "global-sources"],
  [/(^|\.)dhgate\./, "dhgate"],
  [/(^|\.)taobao\./, "taobao"],
];

/** The garment words a listing title actually uses, most specific first. */
const TITLE_CATEGORY: [RegExp, Category][] = [
  // A "hooded blanket cape" is a poncho, so cape and poncho are read before
  // the word hooded, which would otherwise drag it into hoodies.
  [/\b(poncho|cape|blanket\s*hood)/i, "ponchos"],
  [/\b(matching\s*set|tracksuit|two\s*piece|2\s*piece)/i, "matching-sets"],
  [/\bhoodie|\bhooded\b|\bpullover\b/i, "hoodies"],
  [/\b(sweatshirt|crewneck|crew\s*neck)/i, "sweatshirts"],
  [/\bsweat\s*pant/i, "sweatpants"],
  [/\bjogger/i, "joggers"],
  [/\bstreetwear\b/i, "streetwear"],
];

export interface Listing {
  market: Market;
  /** The listing's own title where the link carries one, else a plain reference to it. */
  name: string;
  /** The address with the tracking query taken off. */
  url: string;
  category?: Category;
}

/** Read what a marketplace URL genuinely says. Null when there is no URL in the text. */
export function listingFromUrl(text: string): Listing | null {
  const found = text.match(/https?:\/\/[^\s<>"')]+/i);
  if (!found) return null;
  let parsed: URL;
  try {
    parsed = new URL(found[0]);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const market = MARKET_HOSTS.find(([re]) => re.test(host))?.[1] ?? "other";

  // Tracking parameters are not part of the listing, and keeping them makes
  // the same product look like two different links a week later.
  const url = `${parsed.origin}${parsed.pathname}`.replace(/\/$/, "");

  const last = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
  const title = last
    .replace(/\.(html?|htm|php|aspx)$/i, "")
    .replace(/_\d{6,}$/, "")        // Alibaba hangs the listing id off the title
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const id = (last.match(/(\d{5,})/) ?? [])[1] ?? "";
  const label = MARKETS.find((m) => m.id === market)?.label ?? "Marketplace";
  // A path that is only an id tells us nothing about the garment, so the row
  // is named after the listing itself rather than given an invented name.
  const name = title && !/^\d+$/.test(title) ? title : id ? `${label} listing ${id}` : `${label} listing`;

  return {
    market,
    name,
    url,
    category: TITLE_CATEGORY.find(([re]) => re.test(name))?.[1],
  };
}

export function offlineRead(doc: SourcingDoc, text: string): { name: string; args: Record<string, unknown> } | null {
  const t = text.trim();
  if (!t) return null;
  const low = t.toLowerCase();

  // A link is unambiguous, so it is read before every rule below. Any figures
  // typed in the same breath ("$7.95 moq 50 400gsm") are taken too, and a
  // supplier already on the desk is matched by name - so one paste can be the
  // whole row when the owner has the numbers to hand.
  const listing = listingFromUrl(t);
  if (listing) {
    const rest = t.replace(/https?:\/\/[^\s<>"')]+/gi, " ");
    const restLow = rest.toLowerCase();
    const priceM = restLow.match(/\$\s*([\d.]+)/);
    const moqL = restLow.match(/moq\s*(?:of)?\s*([\d]+)|minimum\s*(?:of)?\s*([\d]+)/);
    const gsmL = restLow.match(/([\d]{2,4})\s*gsm/);
    const named = findVendor(doc, rest.replace(/\b(add|save|this|vendor|supplier|product|please|from)\b/gi, " "));
    return {
      name: "save_product",
      args: {
        // With no supplier named, the row still has to live somewhere. A
        // per-marketplace bucket says plainly that we do not know who makes
        // it, instead of inventing a factory.
        vendor: named?.name ?? `Unnamed ${MARKETS.find((m) => m.id === listing.market)?.label ?? "supplier"} supplier`,
        name: listing.name,
        market: listing.market,
        url: listing.url,
        category: listing.category ?? undefined,
        unitPrice: priceM ? priceM[1] : undefined,
        moq: moqL ? moqL[1] ?? moqL[2] : undefined,
        gsm: gsmL ? gsmL[1] : undefined,
      },
    };
  }

  // "show me the cheapest hoodies under $10 with moq under 50"
  //
  // The lane word has to be in the FIRST clause, or a quote like "Luoqi
  // Textile, $7.95, 450gsm, 100% cotton HEAVY fleece" is read as "rank by
  // quality" because the fabric happens to say heavy. A query leads with what
  // it wants; a quote leads with who is quoting.
  const head = low.split(/[,\n]/)[0];
  if (/^(show|sort|rank|list|find|what|which|see)\b/.test(low) || asLane(head)) {
    const lane = asLane(head) ?? asLane(low);
    const category = asCategory(low.match(/\b(ponchos?|hoodies?|sweatshirts?|sweatpants?|joggers?|matching ?sets?|streetwear|men'?s|women'?s)\b/)?.[0] ?? "");
    const under = low.match(/under\s*\$?\s*([\d.]+)/);
    const moq = low.match(/moq\s*(?:under|below|of|at most)?\s*([\d]+)/);
    const gsm = low.match(/([\d]{2,4})\s*gsm/);
    if (lane || category || under || moq || gsm) {
      return {
        name: "show",
        args: {
          lane: lane ?? undefined,
          category: category ?? undefined,
          maxLanded: under ? under[1] : undefined,
          maxMoq: moq ? moq[1] : undefined,
          minGsm: gsm ? gsm[1] : undefined,
        },
      };
    }
  }

  // "rate the hongtu hoodie 8/10, would order again"
  const rate = low.match(/\brat(?:e|ed|ing)\b[^\d]*(\d{1,2})\s*(?:\/\s*10)?/);
  if (rate) {
    // Only the clause the rating is in: "rate the boxy hoodie 8, would order
    // again" names the product before the comma and the verdict after it, and
    // feeding the whole sentence to findProduct matched nothing at all.
    const subject = t
      .split(/[,\n]/)[0]
      .replace(/\brat(?:e|ed|ing)\b/i, " ")
      .replace(/\d{1,2}\s*(\/\s*10)?/, " ")
      .replace(/\b(the|it|a|an|this|that|out of)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    const product = findProduct(doc, subject) ?? (doc.products.length === 1 ? doc.products[0] : null);
    if (product) {
      return {
        name: "rate_product",
        args: {
          product: product.id,
          rating: rate[1],
          reorder: /\b(would|will)\s+(order|buy)\s+again\b/.test(low) ? true : /\bnot\s+(order|buy)\s+again\b|\bnever again\b/.test(low) ? false : undefined,
          verdict: asVerdict(low),
        },
      };
    }
  }

  // "nanchang yiyang, 1688, $6.80, moq 100, 340gsm, 80/20 cotton-poly fleece"
  const price = low.match(/\$\s*([\d.]+)/);
  const moqM = low.match(/moq\s*(?:of)?\s*([\d]+)|minimum\s*(?:of)?\s*([\d]+)/);
  const gsmM = low.match(/([\d]{2,4})\s*gsm/);
  if (price && (moqM || gsmM)) {
    const market = asMarket(low.match(/\b(alibaba|1688|aliexpress|made.?in.?china|global.?sources|dhgate|taobao)\b/)?.[0] ?? "");
    const category = asCategory(low.match(/\b(ponchos?|hoodies?|sweatshirts?|sweatpants?|joggers?|matching ?sets?|streetwear)\b/)?.[0] ?? "");
    const fabric = t.match(/(\d{1,3}\s*\/\s*\d{1,3}\s*[a-z-]+(?:\s+[a-z]+){0,2}|100\s*%\s*[a-z]+(?:\s+[a-z]+){0,2})/i)?.[0];
    // The vendor is whatever is left before the first comma, once the numbers are gone.
    const parts = t.split(/[,\n]/).map((x) => x.trim());
    const head = parts[0].replace(/\$\s*[\d.]+/g, "").trim();
    // "Soaring Raven Hooded Blanket Cape Cotton, $12.40, moq 30" names a row
    // that is already on the desk, not a new supplier. Read as a vendor it
    // made a second copy of the product AND a supplier named after it - the
    // duplicate the owner is never supposed to see. A product match wins.
    const already = findProduct(doc, head);
    if (already) {
      return {
        name: "save_product",
        args: {
          vendor: already.vendorId,
          name: already.name,
          url: already.url ?? undefined,
          category: already.category,
          unitPrice: price[1],
          moq: moqM ? moqM[1] ?? moqM[2] : undefined,
          gsm: gsmM ? gsmM[1] : undefined,
          fabric: t.match(/(\d{1,3}\s*\/\s*\d{1,3}\s*[a-z-]+(?:\s+[a-z]+){0,2}|100\s*%\s*[a-z]+(?:\s+[a-z]+){0,2})/i)?.[0],
        },
      };
    }
    const vendor = findVendor(doc, head)?.name ?? (head.length >= 3 && !/^\d/.test(head) ? head : "");
    // The owner's OWN words for the product win over a name built out of its
    // category and weight. They typed "380gsm boxy hoodie" and the desk showed
    // "Hoodies 380gsm" - their description, which is how they will recognise
    // the row, thrown away for a label the app made up. So: the first clause
    // after the supplier that describes the garment is the name, and the built
    // label is only the fallback when they never described it.
    const described = parts
      .slice(1)
      .find(
        (x) =>
          /[a-z]{3}/i.test(x) &&
          !/^\$|^moq\b|^minimum\b/i.test(x) &&
          (/\d{2,4}\s*gsm/i.test(x) || /\b(poncho|hoodie|sweatshirt|sweatpant|jogger|set|streetwear|tee|shirt|pant|short|jacket)/i.test(x)) &&
          // A bare category word ("hoodies") is not a description - it is the
          // kind, which the row already shows. Their words win when they
          // actually describe the garment.
          x.trim().split(/\s+/).length > 1,
      );
    const built = category ? `${categoryLabel(category)}${gsmM ? ` ${gsmM[1]}gsm` : ""}` : head;
    if (vendor) {
      return {
        name: "save_product",
        args: {
          vendor,
          name: described || built,
          category: category ?? undefined,
          market: market ?? undefined,
          unitPrice: price[1],
          moq: moqM ? moqM[1] ?? moqM[2] : undefined,
          gsm: gsmM ? gsmM[1] : undefined,
          fabric,
        },
      };
    }
  }

  // "add <name> on alibaba" / "save supplier <name>"
  const add = t.match(/^(?:add|save|new)\s+(?:supplier|vendor|factory)?\s*([^,\n]{3,60})/i);
  if (add) {
    const market = asMarket(low.match(/\b(alibaba|1688|aliexpress|made.?in.?china|global.?sources|dhgate|taobao)\b/)?.[0] ?? "");
    const name = add[1].replace(/\bon\s+(alibaba|1688|aliexpress|made.?in.?china|global.?sources|dhgate|taobao)\b/i, "").trim();
    if (name.length >= 3) {
      return { name: "save_vendor", args: { name, market: market ?? undefined, maker: asMaker(low) ?? undefined } };
    }
  }

  return null;
}

/** What the harness is told it is, and what is on the desk right now. */
export function systemNote(doc: SourcingDoc): string {
  const lines = [
    "You are the sourcing clerk on the owner's Wholesale Vendor Sourcing desk. You do not describe the app - you OPERATE it with the tools you have been given.",
    "The owner resells clothing: ponchos, hoodies, sweatshirts, sweatpants, joggers, matching sets, streetwear and unique men's and women's pieces. They buy factory-direct, mostly on Alibaba, also 1688, AliExpress, Made-in-China and Global Sources.",
    "Rules: the moment they name a supplier, a price, an MOQ, a GSM, a fabric, a sample or an order, SAVE IT with a tool - do not ask permission first and do not promise to do it later. Prices you are given are dollars per piece.",
    "A supplier and what they sell are two saves. save_vendor holds only the company: every product, price, MOQ, GSM or fabric goes in with save_product. So 'add Luoqi, hoodies at $8, MOQ 200' is save_vendor and then save_product.",
    "When they paste a marketplace link, call save_product with that link and the title that is in it, then ask for the price and the MOQ. A reply with no tool call is a failure: saying you will add something is not adding it.",
    "Never invent a supplier, a price, a review score or a link. If you do not know a number, leave the field out and say what you still need.",
    "Say what you changed in one or two plain sentences, with the real figures. Name the catch: the cheapest row is rarely the best one.",
    "When they ask you to FIND a supplier, search the web, open the pages that look right, and answer with names, prices, MOQs and links. Save the ones they pick, or all of them if they asked you to. Reading a link or a picture they sent: save every product you can really see on it, and put the link on the row.",
    "A price in yuan or another currency is converted to dollars, and the original price goes in the notes.",
    "",
    `On the desk now: ${doc.vendors.length} suppliers, ${doc.products.length} products, ${doc.samples.length} samples, ${doc.purchases.length} orders.`,
  ];
  if (doc.vendors.length) {
    lines.push(
      `Suppliers: ${doc.vendors
        .slice(0, 40)
        .map((v) => `${v.name} (${marketLabel(v.market)}, ${v.maker}, id ${v.id})`)
        .join("; ")}`,
    );
  }
  if (doc.products.length) {
    lines.push(
      `Products: ${doc.products
        .slice(0, 40)
        .map(
          (p) =>
            `${p.name} [${p.id}] from ${doc.vendors.find((v) => v.id === p.vendorId)?.name ?? "?"} - ${money(p.unitCents)}, MOQ ${p.moq}${
              p.gsm ? `, ${p.gsm}gsm` : ""
            }${typeof p.myRating === "number" ? `, you rated ${p.myRating}/10` : ""}`,
        )
        .join("; ")}`,
    );
  }
  lines.push(
    `Landed cost is worked out on ${doc.costing.freight} freight, ${doc.costing.dutyPct}% duty, ${doc.costing.feesPct}% fees, ${money(
      doc.costing.perOrderCents,
    )} per order, at ${doc.costing.qty} pieces.`,
  );
  return lines.join("\n");
}

/** Everything the harness needs to know about the desk before it thinks: the rules, the rows and the board. */
export function deskBrief(doc: SourcingDoc): string {
  const rows = rank(doc, { lane: "value" }).slice(0, 12);
  const board = rows.length
    ? `The board right now, best value first:\n${rows
        .map(
          (r, i) =>
            `${i + 1}. ${r.product.name} [${r.product.id}] - ${r.vendor?.name ?? "?"} - lands ${money(r.landed.landedCents)}, quality ${r.quality.score}, reliability ${r.reliability.score}, value ${r.valueScore}`,
        )
        .join("\n")}`
    : "The board is empty.";
  return `${systemNote(doc)}\n\n${board}`;
}

export interface DeskRow {
  name: string;
  detail?: string;
  figure?: string;
  figureNote?: string;
  best?: boolean;
}

/** The row a write left behind, for the chat's receipt. Null when there is nothing worth showing. */
export function deskRow(doc: SourcingDoc, tool: string, args: Record<string, unknown>): DeskRow | null {
  if (tool === "remove" || tool === "show" || tool === "draft_negotiation") return null;
  const product = tool === "save_product" ? findProduct(doc, args.name, args.vendor) : args.product ? findProduct(doc, args.product, args.vendor) : null;
  if (product) {
    const vendor = doc.vendors.find((v) => v.id === product.vendorId);
    const landed = product.unitCents ? landedCost(product, doc.costing) : null;
    return {
      name: product.name,
      detail: [vendor?.name, `MOQ ${product.moq}`, product.gsm ? `${product.gsm}gsm` : "", typeof product.myRating === "number" ? `you rated it ${product.myRating}` : ""].filter(Boolean).join(" · "),
      ...(landed ? { figure: money(landed.landedCents), figureNote: "landed" } : {}),
      best: rank(doc, { lane: "value" })[0]?.product.id === product.id && doc.products.length > 1,
    };
  }
  const vendor = findVendor(doc, tool === "save_vendor" ? args.name : args.vendor);
  if (!vendor) return null;
  return {
    name: vendor.name,
    detail: [marketLabel(vendor.market), vendor.maker === "factory" ? "Factory direct" : vendor.maker === "trading" ? "Middleman" : "", vendor.city].filter(Boolean).join(" · "),
  };
}

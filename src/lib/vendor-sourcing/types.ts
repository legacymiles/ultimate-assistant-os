// ---------------------------------------------------------------------------
// Wholesale Vendor Sourcing — what the owner's sourcing desk is made of.
//
// The owner (2026-12-27): "u just make the website i will add vendors my self
// with the jarvis chat harness agent on the website." So this is a DATABASE
// first and a search tool second: every field here is something they will say
// to the harness in one sentence, and nothing here is scraped.
//
// Money is in whole cents everywhere it is stored, so a price never drifts by
// a hundredth through a float. The UI converts once, at the edge.
// ---------------------------------------------------------------------------

/** Where a vendor was found. Alibaba is the owner's primary hunting ground. */
export type Market =
  | "alibaba"
  | "1688"
  | "aliexpress"
  | "made-in-china"
  | "global-sources"
  | "dhgate"
  | "taobao"
  | "other";

export const MARKETS: { id: Market; label: string; home: string }[] = [
  { id: "alibaba", label: "Alibaba", home: "https://www.alibaba.com" },
  { id: "1688", label: "1688", home: "https://www.1688.com" },
  { id: "aliexpress", label: "AliExpress", home: "https://www.aliexpress.com" },
  { id: "made-in-china", label: "Made-in-China", home: "https://www.made-in-china.com" },
  { id: "global-sources", label: "Global Sources", home: "https://www.globalsources.com" },
  { id: "dhgate", label: "DHgate", home: "https://www.dhgate.com" },
  { id: "taobao", label: "Taobao", home: "https://www.taobao.com" },
  { id: "other", label: "Other", home: "" },
];

/** What the owner resells. Their list, in their words. */
export type Category =
  | "ponchos"
  | "hoodies"
  | "sweatshirts"
  | "sweatpants"
  | "joggers"
  | "matching-sets"
  | "streetwear"
  | "mens"
  | "womens"
  | "other";

export const CATEGORIES: { id: Category; label: string; gsmTarget: number }[] = [
  { id: "ponchos", label: "Ponchos", gsmTarget: 260 },
  { id: "hoodies", label: "Hoodies", gsmTarget: 400 },
  { id: "sweatshirts", label: "Sweatshirts", gsmTarget: 380 },
  { id: "sweatpants", label: "Sweatpants", gsmTarget: 360 },
  { id: "joggers", label: "Joggers", gsmTarget: 340 },
  { id: "matching-sets", label: "Matching sets", gsmTarget: 340 },
  { id: "streetwear", label: "Streetwear", gsmTarget: 320 },
  { id: "mens", label: "Men's", gsmTarget: 300 },
  { id: "womens", label: "Women's", gsmTarget: 280 },
  { id: "other", label: "Other", gsmTarget: 300 },
];

/** Factory-direct is the whole point, so a middleman is LABELLED, never hidden. */
export type Maker = "factory" | "trading" | "unknown";

export interface Vendor {
  id: string;
  name: string;
  market: Market;
  url?: string;
  contact?: string;
  city?: string;
  /** Years the shop has been on the marketplace, as the marketplace states it. */
  yearsActive?: number;
  maker: Maker;
  tradeAssurance?: boolean;
  /** 0-100, as the marketplace states it. */
  responseRate?: number;
  /** 0-5, as the marketplace states it. */
  reviewScore?: number;
  reviewCount?: number;
  notes?: string;
  addedAt: string;
  updatedAt: string;
}

/** One price point, so "a better deal" can be proved instead of claimed. */
export interface PricePoint {
  at: string;
  /** Cents per piece. */
  unitCents: number;
  /** What quantity that price was for. */
  qty?: number;
  note?: string;
}

export type Verdict = "love" | "like" | "meh" | "dislike";

export interface Product {
  id: string;
  vendorId: string;
  name: string;
  category: Category;
  url?: string;
  /** Cents per piece at the stated MOQ. */
  unitCents: number;
  moq: number;
  gsm?: number;
  fabric?: string;
  /** Quoted shipping in cents per piece, when the vendor gave one. */
  shipCents?: number;
  /** Shipped weight of one piece, used to estimate freight when none is quoted. */
  weightKg?: number;
  colors?: string[];
  /** A picture the owner pasted in. Data URL or a link. */
  photo?: string;
  reviewScore?: number;
  reviewCount?: number;
  /** The owner's OWN 1-10 quality score. Outranks every marketplace number. */
  myRating?: number;
  verdict?: Verdict;
  /** Would they order it again? null = not decided yet. */
  reorder?: boolean | null;
  tested?: boolean;
  /** What the owner sells it for, in cents. */
  retailCents?: number;
  notes?: string;
  priceHistory: PricePoint[];
  addedAt: string;
  updatedAt: string;
}

export type SampleStatus = "requested" | "paid" | "shipped" | "arrived" | "judged" | "cancelled";

export const SAMPLE_LADDER: SampleStatus[] = ["requested", "paid", "shipped", "arrived", "judged"];

export interface Sample {
  id: string;
  productId: string;
  status: SampleStatus;
  /** What the sample cost, in cents, shipping included. */
  costCents?: number;
  tracking?: string;
  requestedAt: string;
  paidAt?: string;
  shippedAt?: string;
  arrivedAt?: string;
  judgedAt?: string;
  rating?: number;
  verdict?: Verdict;
  notes?: string;
}

export type PurchaseStatus = "ordered" | "produced" | "shipped" | "arrived" | "cancelled";

export interface Purchase {
  id: string;
  productId: string;
  qty: number;
  /** Cents per piece actually paid. */
  unitCents: number;
  /** Total freight for the order, in cents. */
  freightCents?: number;
  /** Total duty for the order, in cents. */
  dutyCents?: number;
  /** Everything else for the order (payment fees, inspection), in cents. */
  feesCents?: number;
  status: PurchaseStatus;
  orderedAt: string;
  arrivedAt?: string;
  notes?: string;
}

/** The negotiation log. One line per message, so the next one opens on the last offer. */
export interface Message {
  id: string;
  vendorId: string;
  dir: "out" | "in";
  body: string;
  at: string;
}

export type Freight = "sea" | "air" | "express";

export const FREIGHT: { id: Freight; label: string; perKgCents: number; days: string }[] = [
  { id: "sea", label: "Sea", perKgCents: 90, days: "30-45 days" },
  { id: "air", label: "Air", perKgCents: 450, days: "8-15 days" },
  { id: "express", label: "Express", perKgCents: 750, days: "4-8 days" },
];

/** How the owner's landed cost is worked out. Theirs to change, once, for everything. */
export interface Costing {
  freight: Freight;
  /** Import duty as a percentage of goods value. */
  dutyPct: number;
  /** Payment and platform fees as a percentage of goods value. */
  feesPct: number;
  /** Fixed per-order cost in cents (customs broker, inspection), spread over the order. */
  perOrderCents: number;
  /** The quantity the owner plans to buy, for the per-piece maths. */
  qty: number;
}

export const DEFAULT_COSTING: Costing = {
  freight: "sea",
  dutyPct: 16,
  feesPct: 3,
  perOrderCents: 12_000,
  qty: 100,
};

/** One account's whole sourcing desk. */
export interface SourcingDoc {
  v: 1;
  vendors: Vendor[];
  products: Product[];
  samples: Sample[];
  purchases: Purchase[];
  messages: Message[];
  costing: Costing;
  /** Up to 4 product ids pinned for the side-by-side compare. */
  compare: string[];
  updatedAt: string;
}

export const EMPTY_DOC: SourcingDoc = {
  v: 1,
  vendors: [],
  products: [],
  samples: [],
  purchases: [],
  messages: [],
  costing: DEFAULT_COSTING,
  compare: [],
  updatedAt: "",
};

/** The three lanes the owner asked for, by name. */
export type Lane = "cheapest" | "quality" | "value";

export const LANES: { id: Lane; label: string; line: string }[] = [
  { id: "cheapest", label: "Cheapest", line: "Lowest landed cost per piece, quality caveats named" },
  { id: "quality", label: "Best quality", line: "Heaviest fabric, best fibre, your own ratings first" },
  { id: "value", label: "Best value", line: "The most quality per dollar landed - the deal to take" },
];

// ---------------------------------------------------------------------------
// The property strategies, scored once so every screen ranks them the same way.
//
// The owner's ask (2026-12-27): "Shows which type of these categories is
// cheaper, safer and which requires more capital." So each strategy carries the
// raw numbers a ranking needs — what it costs to get in, how much cash it ties
// up, how likely it is to go wrong, how long until money comes back, how much
// skill it takes — and the rankings are derived, never typed by hand.
//
// These are rules of thumb from how each sale works across the US, not quotes:
// every state runs tax and foreclosure sales its own way, and the screens say so
// next to every number. Ranges are dollars; scores are 1 (low) to 5 (high).
// ---------------------------------------------------------------------------

export type PropertyCategoryId =
  | "tax-lien"
  | "tax-deed"
  | "land-bank"
  | "pre-foreclosure"
  | "probate"
  | "sheriff-sale"
  | "bank-owned"
  | "gov-owned"
  | "motivated-seller"
  | "cashflowing"
  | "fix-and-flip";

export interface PropertyCategory {
  id: PropertyCategoryId;
  label: string;
  /** The badge on a deal card, Tranchi-style. */
  badge: string;
  /** Accent hue 0-360 for its badge and pins. */
  hue: number;
  /** One line: what you are actually buying. */
  what: string;
  /** Typical cash to get in the door, low and high, in dollars. */
  entry: [number, number];
  /** Typical discount to market value, low and high, in percent. */
  discount: [number, number];
  /** How much total capital it ties up, 1-5. */
  capital: 1 | 2 | 3 | 4 | 5;
  /** How likely it is to go wrong for a beginner, 1-5. */
  risk: 1 | 2 | 3 | 4 | 5;
  /** Months from paying to getting money back, low and high. */
  monthsToMoney: [number, number];
  /** Skill and legwork needed, 1-5. */
  skill: 1 | 2 | 3 | 4 | 5;
  /** Whether a bank loan is usually possible. */
  financeable: boolean;
  /** How it pays: an interest return, a resale, monthly rent, or either. */
  payoff: "interest" | "resale" | "rent" | "resale-or-rent";
  /** What kills the deal — read before bidding. */
  risks: string[];
  /** The steps, in order, a first-timer follows. */
  steps: string[];
}

export const PROPERTY_CATEGORIES: PropertyCategory[] = [
  {
    id: "tax-lien",
    label: "Delinquent tax sale (lien)",
    badge: "TAX LIEN",
    hue: 44,
    what: "You pay the owner's overdue property tax and hold a lien that earns interest until they repay it.",
    entry: [100, 5_000],
    discount: [0, 0],
    capital: 1,
    risk: 2,
    monthsToMoney: [6, 36],
    skill: 2,
    financeable: false,
    payoff: "interest",
    risks: [
      "Most liens are repaid, so you rarely end up with the house — you earn the interest.",
      "Bid-down auctions can push the interest rate close to zero in busy counties.",
      "A lien on worthless land (a strip, a swamp) is never repaid and never worth taking.",
      "Your money is tied up for the whole redemption period.",
    ],
    steps: [
      "Find whether your state sells liens or deeds, and the county's sale date.",
      "Download the county's delinquent list and register as a bidder (deposit often required).",
      "Drive or Street-View every parcel you bid on; skip vacant scraps of land.",
      "Bid, pay, and track the redemption deadline — foreclose only if it passes unpaid.",
    ],
  },
  {
    id: "tax-deed",
    label: "Tax deed sale",
    badge: "TAX DEED",
    hue: 30,
    what: "The county auctions the property itself for unpaid taxes; opening bids can be just the back taxes.",
    entry: [500, 25_000],
    discount: [40, 90],
    capital: 2,
    risk: 4,
    monthsToMoney: [3, 12],
    skill: 4,
    financeable: false,
    payoff: "resale-or-rent",
    risks: [
      "No inspection — you buy what you saw from the street.",
      "Title can be clouded; a quiet-title action may cost $1,500-$5,000 before you can resell.",
      "Some liens (federal, code enforcement, municipal) can survive the sale.",
      "Payment is usually cash, often in full within 24-72 hours.",
      "Occupants may need an eviction.",
    ],
    steps: [
      "Get the sale list 2-4 weeks ahead and pull each parcel on the county GIS and assessor.",
      "Run a lien search on the shortlist; note anything that survives the sale.",
      "Set a hard max bid with the offer calculator — include quiet title and repairs.",
      "Register, bid online or in person, pay on time, then record the deed.",
    ],
  },
  {
    id: "land-bank",
    label: "Land bank property",
    badge: "LAND BANK",
    hue: 140,
    what: "A public land bank sells vacant and abandoned homes and lots cheaply to buyers who will fix them.",
    entry: [1, 15_000],
    discount: [50, 95],
    capital: 3,
    risk: 2,
    monthsToMoney: [6, 18],
    skill: 3,
    financeable: false,
    payoff: "resale-or-rent",
    risks: [
      "You must usually prove the money to rehab and finish within a deadline.",
      "Approval takes weeks to months, and the land bank picks who gets it.",
      "Many homes need a full gut — the low price is the price of the work.",
    ],
    steps: [
      "Find your county or city land bank and its property list.",
      "Tour the property (most allow it) and price the full rehab.",
      "Apply with a rehab plan and proof of funds.",
      "Close, finish the work by the deadline, then rent or sell.",
    ],
  },
  {
    id: "pre-foreclosure",
    label: "Pre-foreclosure",
    badge: "PRE-FORECLOSURE",
    hue: 12,
    what: "An owner behind on the mortgage sells to you before the auction, often below value, to save their credit.",
    entry: [5_000, 60_000],
    discount: [10, 35],
    capital: 4,
    risk: 3,
    monthsToMoney: [2, 9],
    skill: 5,
    financeable: true,
    payoff: "resale-or-rent",
    risks: [
      "You are talking to someone in distress — many states have foreclosure-rescue laws; follow them.",
      "The loan balance plus arrears may leave little equity.",
      "Deals fall through if the owner cures or files bankruptcy.",
    ],
    steps: [
      "Pull lis pendens / notice-of-default filings from the county recorder or court site.",
      "Work out the equity: value minus loan balance minus arrears.",
      "Reach the owner respectfully (letter, door) with a clear, fair offer.",
      "Close through a title company before the sale date.",
    ],
  },
  {
    id: "probate",
    label: "Probate",
    badge: "PROBATE",
    hue: 268,
    what: "Heirs of an estate sell an inherited house, often fast and below value, to settle it.",
    entry: [5_000, 50_000],
    discount: [10, 30],
    capital: 4,
    risk: 2,
    monthsToMoney: [3, 9],
    skill: 4,
    financeable: true,
    payoff: "resale-or-rent",
    risks: [
      "Some states need court approval and an overbid hearing — someone can outbid you.",
      "Heirs can disagree; nothing is final until the executor can sign.",
      "Inherited homes often have deferred maintenance.",
    ],
    steps: [
      "Search the county probate court for new estates that list real property.",
      "Find the executor or their attorney (it is in the filing).",
      "Offer a quick, as-is close and handle cleanout if that helps them.",
      "Close with title once the executor has authority to sell.",
    ],
  },
  {
    id: "sheriff-sale",
    label: "Sheriff sale",
    badge: "SHERIFF SALE",
    hue: 0,
    what: "A foreclosed home is auctioned by the sheriff to pay the lender; the bank opens the bidding.",
    entry: [5_000, 80_000],
    discount: [15, 50],
    capital: 4,
    risk: 5,
    monthsToMoney: [3, 12],
    skill: 4,
    financeable: false,
    payoff: "resale-or-rent",
    risks: [
      "No inspection and often occupied.",
      "Deposit (often 10%) on the day, balance in about 30 days — cash only.",
      "Junior liens may be wiped, but taxes and some government liens are not.",
      "Some states give the old owner a redemption period after the sale.",
    ],
    steps: [
      "Get the sheriff's sale list (county sheriff site or RealForeclose/RealAuction).",
      "Check the judgment amount against value — the opening bid is often the bank's.",
      "Run title, check occupancy and drive by.",
      "Bring certified funds for the deposit, bid to your max, close the balance on time.",
    ],
  },
  {
    id: "bank-owned",
    label: "Bank seized (REO)",
    badge: "BANK SEIZED",
    hue: 210,
    what: "The bank took the house at foreclosure and now lists it, usually with clean title and open to loans.",
    entry: [10_000, 60_000],
    discount: [5, 20],
    capital: 4,
    risk: 2,
    monthsToMoney: [2, 9],
    skill: 2,
    financeable: true,
    payoff: "resale-or-rent",
    risks: [
      "Sold as-is; banks rarely fix anything.",
      "Popular REOs draw multiple offers, which eats the discount.",
      "Addenda can be long and one-sided — read them.",
    ],
    steps: [
      "Search REO listings and bank auctions for your zip.",
      "Inspect, price repairs and run the cash-flow or flip numbers.",
      "Offer with proof of funds or a pre-approval; expect a counter.",
      "Close in 30-45 days with title insurance.",
    ],
  },
  {
    id: "gov-owned",
    label: "Government seized / owned",
    badge: "GOV SEIZED",
    hue: 190,
    what: "Homes owned by HUD, Fannie Mae, Freddie Mac, the VA, USDA or seized by federal agencies.",
    entry: [3_000, 50_000],
    discount: [5, 25],
    capital: 3,
    risk: 1,
    monthsToMoney: [2, 9],
    skill: 2,
    financeable: true,
    payoff: "resale-or-rent",
    risks: [
      "Owner-occupants often get first pick; investors bid after that window.",
      "Bids go through registered agents on most programs.",
      "Condition varies widely; HUD sells as-is.",
    ],
    steps: [
      "Check HUD Home Store, HomePath and HomeSteps for your zip.",
      "Note the investor bid date for each listing.",
      "Bid through a registered agent with your max from the offer calculator.",
      "Close with the program's own contract and deadlines.",
    ],
  },
  {
    id: "motivated-seller",
    label: "Motivated seller",
    badge: "MOTIVATED SELLER",
    hue: 330,
    what: "A seller who needs out — price drops, long days on market, vacant, relocating, tired landlord, FSBO.",
    entry: [5_000, 50_000],
    discount: [5, 30],
    capital: 3,
    risk: 2,
    monthsToMoney: [1, 9],
    skill: 3,
    financeable: true,
    payoff: "resale-or-rent",
    risks: [
      "\u201CMotivated\u201D is a guess until the seller says yes — confirm the reason.",
      "Creative terms (seller finance, subject-to) need a real-estate attorney.",
    ],
    steps: [
      "Filter listings for price drops, 90+ days on market, \u201Cas-is\u201D, \u201Cinvestor special\u201D, FSBO.",
      "Call and ask why they are selling and how soon.",
      "Offer cash-fast or terms that solve their actual problem.",
      "Close with title and inspection.",
    ],
  },
  {
    id: "cashflowing",
    label: "Cashflowing rental",
    badge: "CASHFLOWING",
    hue: 152,
    what: "A home whose rent covers the mortgage and every cost with money left over each month.",
    entry: [15_000, 70_000],
    discount: [0, 15],
    capital: 4,
    risk: 2,
    monthsToMoney: [1, 3],
    skill: 2,
    financeable: true,
    payoff: "rent",
    risks: [
      "Vacancy and repairs are what turn a paper cash flow negative — budget both.",
      "Taxes and insurance rise; check the county's reassessment on sale.",
      "Cheap neighbourhoods can have high turnover and collection problems.",
    ],
    steps: [
      "Compare the asking price with HUD fair-market rent for the zip.",
      "Run the cash-flow calculator with real tax, insurance, vacancy and repairs.",
      "Keep only deals over your monthly target and 8%+ cash-on-cash.",
      "Finance, close, and lease with a written screening policy.",
    ],
  },
  {
    id: "fix-and-flip",
    label: "Fix and flip",
    badge: "FIX & FLIP",
    hue: 22,
    what: "Buy a tired house, renovate, and sell at full value — the 70% rule keeps the margin.",
    entry: [20_000, 120_000],
    discount: [20, 40],
    capital: 5,
    risk: 4,
    monthsToMoney: [3, 9],
    skill: 4,
    financeable: true,
    payoff: "resale",
    risks: [
      "Repairs almost always run over — add 10-20% contingency.",
      "Every month held costs interest, tax, insurance and utilities.",
      "Selling costs (agent, closing) take 6-10% of the sale price.",
      "A market dip during the rehab can erase the profit.",
    ],
    steps: [
      "Find the after-repair value from 3+ recent sold comps.",
      "Max offer = 70% of ARV minus repairs.",
      "Line up hard-money or private funding and a contractor before you offer.",
      "Renovate to the neighbourhood, list, sell.",
    ],
  },
];

export function categoryById(id: string): PropertyCategory | undefined {
  return PROPERTY_CATEGORIES.find((c) => c.id === id);
}

// ---------------------------------------------------------------------------
// The scoreboard: cheaper, safer, needs more capital — and what fits your cash.
// ---------------------------------------------------------------------------

export type Ranking = "cheapest" | "safest" | "most-capital" | "fastest" | "easiest";

export const RANKINGS: { id: Ranking; label: string; hint: string }[] = [
  { id: "cheapest", label: "Cheapest to start", hint: "lowest cash to get in the door" },
  { id: "safest", label: "Safest", hint: "least likely to go wrong for a beginner" },
  { id: "most-capital", label: "Needs the most capital", hint: "ties up the most money" },
  { id: "fastest", label: "Fastest money", hint: "shortest time from paying to getting paid" },
  { id: "easiest", label: "Easiest", hint: "least skill and legwork" },
];

const mid = (r: [number, number]) => (r[0] + r[1]) / 2;

/** Categories in order for one ranking; ties broken by entry cost then label so the order is stable. */
export function rankCategories(by: Ranking, list: PropertyCategory[] = PROPERTY_CATEGORIES): PropertyCategory[] {
  const key = (c: PropertyCategory): number => {
    switch (by) {
      case "cheapest":
        return c.entry[0] + c.entry[1] / 10;
      case "safest":
        return c.risk;
      case "most-capital":
        return -(c.capital * 1_000_000 + mid(c.entry));
      case "fastest":
        return mid(c.monthsToMoney);
      case "easiest":
        return c.skill;
    }
  };
  return [...list].sort((a, b) => key(a) - key(b) || a.entry[0] - b.entry[0] || a.label.localeCompare(b.label));
}

/** Whether a budget can start this strategy: comfortably, at a stretch, or not yet. */
export function fitsBudget(c: PropertyCategory, cash: number): "fits" | "stretch" | "not-yet" {
  if (cash >= mid(c.entry)) return "fits";
  if (cash >= c.entry[0]) return "stretch";
  return "not-yet";
}

/**
 * One overall pick for a budget: of the strategies the cash can start, the
 * safest, then the cheapest. Nothing fits → the cheapest one, labelled "save for".
 */
export function bestForBudget(cash: number): { pick: PropertyCategory; fits: boolean } {
  const ok = PROPERTY_CATEGORIES.filter((c) => fitsBudget(c, cash) !== "not-yet");
  if (ok.length === 0) return { pick: rankCategories("cheapest")[0], fits: false };
  const sorted = [...ok].sort((a, b) => a.risk - b.risk || a.capital - b.capital || a.entry[0] - b.entry[0]);
  return { pick: sorted[0], fits: true };
}

// ---------------------------------------------------------------------------
// The Deal Finder side: kinds of underpriced things worth buying to resell.
// ---------------------------------------------------------------------------

export type DealCategoryId =
  | "free"
  | "gov-surplus"
  | "equipment"
  | "vehicles"
  | "liquidation"
  | "estate"
  | "storage"
  | "marketplace"
  | "clearance";

export interface DealCategory {
  id: DealCategoryId;
  label: string;
  hue: number;
  what: string;
  /** Typical buy-in, dollars. */
  entry: [number, number];
  /** Typical resale multiple when it goes right (2 = doubles). */
  upside: [number, number];
  risk: 1 | 2 | 3 | 4 | 5;
}

export const DEAL_CATEGORIES: DealCategory[] = [
  { id: "free", label: "Free stuff", hue: 152, what: "Given away — curb alerts, Buy Nothing, Freecycle. Your cost is the pickup.", entry: [0, 50], upside: [10, 100], risk: 1 },
  { id: "gov-surplus", label: "Government surplus", hue: 205, what: "Cities, schools, police and federal agencies auction trucks, tools and gear, often far below value.", entry: [50, 25_000], upside: [1.5, 4], risk: 2 },
  { id: "equipment", label: "Trucks & heavy equipment", hue: 36, what: "Tractor trailers, tractors, skid steers, trailers — big tickets with big spreads (the $5k trailer that sells for $20k).", entry: [2_000, 80_000], upside: [1.3, 4], risk: 3 },
  { id: "vehicles", label: "Cars & salvage", hue: 0, what: "Insurance, police and repo auctions; clean-title cars under book and repairable salvage.", entry: [500, 20_000], upside: [1.2, 2.5], risk: 4 },
  { id: "liquidation", label: "Liquidation & returns", hue: 280, what: "Pallets and truckloads of store returns and overstock sold by the lot.", entry: [200, 10_000], upside: [1.5, 3], risk: 3 },
  { id: "estate", label: "Estate sales & auctions", hue: 330, what: "Whole households sold in a weekend; tools, antiques and collectibles priced to go.", entry: [5, 2_000], upside: [2, 10], risk: 2 },
  { id: "storage", label: "Storage auctions", hue: 18, what: "Abandoned units sold sight-unseen by the lot.", entry: [50, 2_000], upside: [0.5, 5], risk: 4 },
  { id: "marketplace", label: "Underpriced listings", hue: 175, what: "Marketplace, Craigslist and OfferUp listings priced well under what the same thing sold for.", entry: [20, 20_000], upside: [1.3, 3], risk: 2 },
  { id: "clearance", label: "Clearance & price errors", hue: 60, what: "Store clearance, penny deals and price mistakes to buy and resell.", entry: [1, 500], upside: [1.5, 5], risk: 2 },
];

export function dealCategoryById(id: string): DealCategory | undefined {
  return DEAL_CATEGORIES.find((c) => c.id === id);
}

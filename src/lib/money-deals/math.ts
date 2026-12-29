// ---------------------------------------------------------------------------
// Deal math, pure. Every number a deal card or calculator shows comes from here,
// so a card, the analyzer and the offer calculator can never disagree.
//
// Two halves: property (cash flow, cap rate, the 70% rule, flip profit, max
// offer) and things (the $5k trailer that sells for $20k: spread after the
// buyer's premium, platform fees, transport and repairs).
// ---------------------------------------------------------------------------

const round = (n: number) => Math.round(n);

/** Monthly principal + interest on a fixed-rate loan. Rate is a yearly percent. */
export function monthlyPayment(principal: number, ratePct: number, years: number): number {
  if (principal <= 0) return 0;
  const n = Math.max(1, Math.round(years * 12));
  const r = ratePct / 100 / 12;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

export interface RentalInput {
  price: number;
  rent: number;
  /** Down payment percent; 100 = cash purchase. */
  downPct: number;
  ratePct: number;
  years: number;
  /** Yearly property tax, dollars. */
  taxYear: number;
  /** Yearly insurance, dollars. */
  insuranceYear: number;
  /** Percent of rent kept aside. */
  vacancyPct: number;
  maintenancePct: number;
  managementPct: number;
  hoaMonth: number;
  /** One-off repairs before it rents, dollars. */
  repairs: number;
  /** Closing costs as a percent of price. */
  closingPct: number;
}

export const RENTAL_DEFAULTS: Omit<RentalInput, "price" | "rent"> = {
  downPct: 25,
  ratePct: 7.5,
  years: 30,
  taxYear: 0,
  insuranceYear: 0,
  vacancyPct: 8,
  maintenancePct: 8,
  managementPct: 0,
  hoaMonth: 0,
  repairs: 0,
  closingPct: 3,
};

export interface RentalResult {
  loan: number;
  mortgage: number;
  expensesMonth: number;
  noiMonth: number;
  cashFlowMonth: number;
  cashInvested: number;
  /** Net operating income / price, percent. */
  capRatePct: number;
  /** Yearly cash flow / cash invested, percent. */
  cashOnCashPct: number;
  /** The 1% rule: monthly rent as a percent of price. */
  rentToPricePct: number;
  verdict: "strong" | "ok" | "thin" | "loses";
}

/**
 * When the tax or insurance is unknown (0), a conservative estimate is used —
 * 1.2% of price for tax and 0.5% for insurance — so a missing number never
 * makes a deal look better than it is.
 */
export function rental(input: Partial<RentalInput> & { price: number; rent: number }): RentalResult {
  const i: RentalInput = { ...RENTAL_DEFAULTS, ...input };
  const price = Math.max(0, i.price);
  const taxYear = i.taxYear > 0 ? i.taxYear : price * 0.012;
  const insuranceYear = i.insuranceYear > 0 ? i.insuranceYear : Math.max(600, price * 0.005);
  const down = Math.min(100, Math.max(0, i.downPct));
  const loan = price * (1 - down / 100);
  const mortgage = monthlyPayment(loan, i.ratePct, i.years);
  const reserves = (i.rent * (i.vacancyPct + i.maintenancePct + i.managementPct)) / 100;
  const operating = taxYear / 12 + insuranceYear / 12 + reserves + i.hoaMonth;
  const noiMonth = i.rent - operating;
  const cashFlowMonth = noiMonth - mortgage;
  const cashInvested = price * (down / 100) + price * (i.closingPct / 100) + i.repairs;
  const capRatePct = price > 0 ? ((noiMonth * 12) / price) * 100 : 0;
  const cashOnCashPct = cashInvested > 0 ? ((cashFlowMonth * 12) / cashInvested) * 100 : 0;
  const rentToPricePct = price > 0 ? (i.rent / price) * 100 : 0;
  const verdict: RentalResult["verdict"] =
    cashFlowMonth < 0 ? "loses" : cashOnCashPct >= 12 && cashFlowMonth >= 250 ? "strong" : cashOnCashPct >= 6 ? "ok" : "thin";
  return {
    loan: round(loan),
    mortgage: round(mortgage),
    expensesMonth: round(operating + mortgage),
    noiMonth: round(noiMonth),
    cashFlowMonth: round(cashFlowMonth),
    cashInvested: round(cashInvested),
    capRatePct: Math.round(capRatePct * 10) / 10,
    cashOnCashPct: Math.round(cashOnCashPct * 10) / 10,
    rentToPricePct: Math.round(rentToPricePct * 100) / 100,
    verdict,
  };
}

/** The 70% rule: the most to pay for a flip. */
export function maxOffer70(arv: number, repairs: number, pct = 70): number {
  return Math.max(0, round((arv * pct) / 100 - repairs));
}

export interface FlipInput {
  price: number;
  arv: number;
  repairs: number;
  /** Months from buying to selling. */
  months: number;
  /** Buying costs, percent of price. */
  buyCostPct?: number;
  /** Selling costs (agent + closing), percent of ARV. */
  sellCostPct?: number;
  /** Monthly holding: loan interest, tax, insurance, utilities. */
  holdingMonth?: number;
  /** Contingency added to repairs, percent. */
  contingencyPct?: number;
}

export interface FlipResult {
  totalCost: number;
  profit: number;
  roiPct: number;
  maxOffer: number;
  /** How far under the 70% max the price is (positive = room to spare). */
  headroom: number;
  verdict: "strong" | "ok" | "thin" | "loses";
}

export function flip(input: FlipInput): FlipResult {
  const buyCost = (input.price * (input.buyCostPct ?? 2)) / 100;
  const sellCost = (input.arv * (input.sellCostPct ?? 8)) / 100;
  const repairs = input.repairs * (1 + (input.contingencyPct ?? 10) / 100);
  const holding = (input.holdingMonth ?? Math.max(400, input.price * 0.012)) * Math.max(0, input.months);
  const totalCost = input.price + buyCost + repairs + holding + sellCost;
  const profit = input.arv - totalCost;
  const outlay = input.price + buyCost + repairs + holding;
  const roiPct = outlay > 0 ? (profit / outlay) * 100 : 0;
  const maxOffer = maxOffer70(input.arv, input.repairs);
  const verdict: FlipResult["verdict"] = profit < 0 ? "loses" : roiPct >= 20 && profit >= 25_000 ? "strong" : roiPct >= 10 ? "ok" : "thin";
  return {
    totalCost: round(totalCost),
    profit: round(profit),
    roiPct: Math.round(roiPct * 10) / 10,
    maxOffer,
    headroom: round(maxOffer - input.price),
    verdict,
  };
}

/** Percent below the estimated value; 0 when the value is unknown or the price is above it. */
export function belowMarketPct(price: number, value: number): number {
  if (!(value > 0) || !(price >= 0) || price >= value) return 0;
  return Math.round(((value - price) / value) * 100);
}

// ---------------------------------------------------------------------------
// Things to flip.
// ---------------------------------------------------------------------------

export interface SellChannel {
  id: string;
  label: string;
  /** Fee as a percent of the sale price. */
  pct: number;
  /** Flat fee per sale, dollars. */
  flat: number;
  note: string;
}

/** Seller fees change; these are the published rates when written and are editable on every calculation. */
export const SELL_CHANNELS: SellChannel[] = [
  { id: "local", label: "Local cash sale", pct: 0, flat: 0, note: "Craigslist, Marketplace pickup, OfferUp local — no fee." },
  { id: "ebay", label: "eBay", pct: 13.6, flat: 0.4, note: "Most categories; heavy equipment and vehicles are lower. Check eBay's fee page for your category." },
  { id: "marketplace-ship", label: "Marketplace shipped", pct: 10, flat: 0, note: "Facebook Marketplace shipped orders." },
  { id: "equipment-auction", label: "Equipment auction (consign)", pct: 10, flat: 0, note: "IronPlanet / Purple Wave / Ritchie style commission — negotiate it." },
  { id: "dealer", label: "Sell to a dealer", pct: 15, flat: 0, note: "Fastest exit; a dealer pays wholesale, about 15% under retail." },
];

export interface ItemFlipInput {
  /** What you pay: winning bid or asking price. */
  ask: number;
  /** What the same thing sold for (sold comps, not asking prices). */
  resale: number;
  /** Auction buyer's premium, percent of the bid. */
  buyerPremiumPct?: number;
  /** Sales tax on the purchase, percent. */
  taxPct?: number;
  /** Getting it home: tow, freight, fuel, a trailer rental. */
  transport?: number;
  repairs?: number;
  /** How you will sell it. */
  channel?: SellChannel;
  /** Days you expect your money to be tied up. */
  days?: number;
}

export interface ItemFlipResult {
  cost: number;
  fees: number;
  profit: number;
  roiPct: number;
  /** Profit for every dollar per day tied up — Deal Scout's ranking key. */
  profitPerDay: number;
  /** The most to pay and still clear `targetPct` return. */
  maxBid: number;
  grade: "A" | "B" | "C" | "D" | "F";
}

export function itemFlip(input: ItemFlipInput, targetPct = 30): ItemFlipResult {
  const ch = input.channel ?? SELL_CHANNELS[0];
  const premium = (input.ask * (input.buyerPremiumPct ?? 0)) / 100;
  const tax = ((input.ask + premium) * (input.taxPct ?? 0)) / 100;
  const extras = (input.transport ?? 0) + (input.repairs ?? 0);
  const cost = input.ask + premium + tax + extras;
  const fees = (input.resale * ch.pct) / 100 + ch.flat;
  const profit = input.resale - fees - cost;
  const roiPct = cost > 0 ? (profit / cost) * 100 : profit > 0 ? Infinity : 0;
  const days = Math.max(1, input.days ?? 30);
  // Solve for the bid where profit / cost = target, with the premium and tax riding on the bid.
  const net = input.resale - fees;
  const k = (1 + (input.buyerPremiumPct ?? 0) / 100) * (1 + (input.taxPct ?? 0) / 100);
  const maxBid = Math.max(0, (net / (1 + targetPct / 100) - extras) / k);
  const grade: ItemFlipResult["grade"] =
    profit <= 0 ? "F" : roiPct >= 100 ? "A" : roiPct >= 50 ? "B" : roiPct >= 25 ? "C" : "D";
  return {
    cost: round(cost),
    fees: round(fees),
    profit: round(profit),
    roiPct: Number.isFinite(roiPct) ? Math.round(roiPct) : 9999,
    profitPerDay: Math.round((profit / days) * 100) / 100,
    maxBid: round(maxBid),
    grade,
  };
}

/** Dollars, whole, with a sign only when negative. */
export function usd(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
}

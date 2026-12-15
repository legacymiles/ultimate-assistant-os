// ---------------------------------------------------------------------------
// Feature categories, and the numbers that let you decide fast.
//
// Tags describe a feature; a CATEGORY places it in the bot. Ten of them, each
// answering a different question the EA has to answer on every tick, so the
// Features ledger reads as the anatomy of a bot rather than one long list.
//
// Each category owns a hue. That hue is used everywhere the category appears —
// rail, band header, row edge, record pane, bench — so after a day of using
// this you know what you are looking at before you read the word.
// ---------------------------------------------------------------------------

export type FeatureCategory =
  | "entry"
  | "exit"
  | "risk"
  | "sizing"
  | "execution"
  | "recovery"
  | "structure"
  | "filter"
  | "diagnostics"
  | "infra";

export interface CategoryDef {
  id: FeatureCategory;
  label: string;
  /** The question this part of the bot answers. */
  question: string;
  /** 0-360. One hue per category, used for every mark the category makes. */
  hue: number;
  /** Key into the shared Icon set. */
  icon:
    | "Target" | "Check" | "Shield" | "Layers" | "Server"
    | "Refresh" | "Grid" | "Eye" | "Database" | "Settings";
}

export const CATEGORIES: CategoryDef[] = [
  { id: "entry", label: "Entry", question: "When does it open?", hue: 212, icon: "Target" },
  { id: "exit", label: "Exit", question: "When does it close?", hue: 158, icon: "Check" },
  { id: "risk", label: "Risk", question: "What stops it dying?", hue: 2, icon: "Shield" },
  { id: "sizing", label: "Sizing", question: "How big, and why that big?", hue: 36, icon: "Layers" },
  { id: "execution", label: "Execution", question: "Will the server accept it?", hue: 280, icon: "Server" },
  { id: "recovery", label: "Recovery", question: "What happens after a loss?", hue: 324, icon: "Refresh" },
  { id: "structure", label: "Structure", question: "How is the book arranged?", hue: 190, icon: "Grid" },
  { id: "filter", label: "Filters", question: "When does it stand down?", hue: 96, icon: "Eye" },
  { id: "diagnostics", label: "Diagnostics", question: "What can it tell you?", hue: 52, icon: "Database" },
  { id: "infra", label: "Infrastructure", question: "Does it survive the real world?", hue: 232, icon: "Settings" },
];

export const CATEGORY_LABEL: Record<FeatureCategory, string> = CATEGORIES.reduce(
  (a, c) => ({ ...a, [c.id]: c.label }),
  {} as Record<FeatureCategory, string>,
);

export function categoryDef(id: FeatureCategory): CategoryDef {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}

/** `hsl()` strings for a category, at the three weights the UI uses. */
export function hues(hue: number) {
  return {
    text: `hsl(${hue} 72% 68%)`,
    edge: `hsl(${hue} 62% 46%)`,
    wash: `hsl(${hue} 62% 46% / 0.12)`,
  };
}

// --- the decision numbers ---------------------------------------------------

/**
 * How dangerous ADOPTING a feature is — not how dangerous the bot is.
 *
 * Kept separate from the steal value on purpose: a martingale sizer is a
 * hazard AND worth reading, and collapsing those into one score is how a
 * vault ends up recommending it.
 */
export type FeatureRisk = "safe" | "caution" | "hazard";

export const RISK_LABEL: Record<FeatureRisk, string> = {
  safe: "Safe to adopt",
  caution: "Adopt with care",
  hazard: "Hazard",
};

export const RISK_HUE: Record<FeatureRisk, number> = { safe: 150, caution: 38, hazard: 2 };

/** Whether the feature has actually been run, as opposed to admired. */
export type Proven = "live" | "tested" | "unproven";

export const PROVEN_LABEL: Record<Proven, string> = {
  live: "Run live",
  tested: "Backtested",
  unproven: "Unproven",
};

/**
 * A bot's risk band, from its measured drawdown and its detected tells.
 *
 * Deliberately NOT a single blended score. Drawdown is a measurement and tells
 * are an inspection; averaging them produces a number that is neither, and the
 * cases that matter most — a beautiful curve hiding a martingale — are exactly
 * the ones an average hides.
 */
export type RiskBand = "contained" | "moderate" | "high" | "extreme" | "unknown";

export const BAND_LABEL: Record<RiskBand, string> = {
  contained: "Contained",
  moderate: "Moderate",
  high: "High",
  extreme: "Extreme",
  unknown: "Unmeasured",
};

export const BAND_HUE: Record<RiskBand, number> = {
  contained: 150,
  moderate: 50,
  high: 24,
  extreme: 2,
  unknown: 220,
};

/** 0-100 → band. The thresholds are the ones EA Lab's exposure detector uses. */
export function bandFor(score: number | undefined): RiskBand {
  if (score === undefined || Number.isNaN(score)) return "unknown";
  if (score >= 72) return "extreme";
  if (score >= 46) return "high";
  if (score >= 21) return "moderate";
  return "contained";
}

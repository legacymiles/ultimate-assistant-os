// ---------------------------------------------------------------------------
// Websites ← Bills.
//
// The owner saved the address they pay a bill on, opened Jarvis › Websites and
// did not find it: "if the ... website didnt just save in my websites tab then
// the auto update is not set up good enough". It had not, because Bills was
// never one of the places the library reads.
//
// Both halves of the bills list are read here, because the owner's bills come
// from both and a library that covered only one would be wrong in exactly the
// way that is hardest to notice:
//
//   typed here   → the bill carries payeeUrl itself
//   from Profiles → the bill is DERIVED on every read, so the owner's address
//                   lives in overrides and is put back by applyOverride
//
// Reusing allBills rather than reading payeeUrl off each store by hand is the
// point: it is the one function that already knows how the two sources merge,
// so a bill cannot be counted twice and a dropped bill cannot come back as a
// website.
// ---------------------------------------------------------------------------

import { load as loadBills } from "@/lib/bills/store";
import { billsFromProfiles } from "@/lib/bills/fromProfiles";
import { allBills } from "@/lib/bills/view";
import { CADENCE_LABEL } from "@/lib/bills/types";
import { loadLocal } from "@/lib/sync/appState";
import { emptyProfiles } from "@/lib/profiles/seed";
import { STORE_KEY as PROFILES_KEY } from "@/lib/profiles/useProfiles";
import type { ProfilesData } from "@/lib/profiles/types";
import type { Day } from "@/lib/finance/types";
import type { BillSourceItem } from "./collect";

/**
 * Every bill that has a website saved on it, as library sources.
 *
 * Pure in its inputs so the merge is testable without a browser; the reading
 * of the two blobs is the thin wrapper below.
 */
export function billSourcesFrom(
  typed: Parameters<typeof allBills>[0],
  fromProfiles: Parameters<typeof allBills>[1],
  overrides: Parameters<typeof allBills>[2],
): BillSourceItem[] {
  return allBills(typed, fromProfiles, overrides)
    .filter((b) => !!b.payeeUrl)
    .map((b) => ({
      id: b.id,
      name: b.name,
      url: b.payeeUrl as string,
      payee: b.payee ?? null,
      cadence: CADENCE_LABEL[b.cadence] ?? null,
      at: b.updatedAt,
    }));
}

/** The same, read off this browser's stores. Safe before hydration. */
export function billSources(today: Day): BillSourceItem[] {
  if (typeof window === "undefined") return [];
  try {
    const data = loadBills();
    const got = loadLocal<ProfilesData | null>(PROFILES_KEY, null);
    const profiles = got && got.version === 1 && got.nodes?.root ? got : emptyProfiles();
    return billSourcesFrom(data.bills, billsFromProfiles(profiles, { today }), data.overrides);
  } catch {
    // A library that throws because one source is malformed is worse than a
    // library missing one source.
    return [];
  }
}

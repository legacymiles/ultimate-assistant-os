"use client";

// ---------------------------------------------------------------------------
// The Bills tab's one hook.
//
// It holds two things that change independently: the bills blob (typed bills,
// paid marks, corrections) and the Profiles blob (where most bills actually
// live). Profiles is re-read rather than copied, and re-read again whenever
// another tab writes it, so a bill added to a profile shows up here without
// anything being synced by hand.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadLocal } from "@/lib/sync/appState";
import { useRemotePull } from "@/lib/sync/useSync";
import { scopedKey } from "@/lib/sync/identity";
import { emptyProfiles } from "@/lib/profiles/seed";
import { STORE_KEY as PROFILES_KEY } from "@/lib/profiles/useProfiles";
import type { ProfilesData } from "@/lib/profiles/types";
import { billsFromProfiles, profilesWithBills } from "./fromProfiles";
import {
  BILLS_CHANGED,
  BILLS_KEY,
  createBill,
  load,
  removeBill,
  setOverride,
  setPaid,
  setPayeeUrl,
  updateBill,
  type BillInput,
} from "./store";
import { allBills, paymentIndex } from "./view";
import { paidKey, type Bill, type BillOverride, type BillPayment, type BillsData, type Day } from "./types";

/**
 * The owner's profiles, or NOTHING — never the examples.
 *
 * This used to fall back to `seedProfiles()`, which put demo rows into the
 * Bills tab and the calendar whenever the real blob was missing or had not
 * arrived yet. The owner saw a fixture called "Holiday Market booth" on their
 * calendar and correctly called it mock data; worse, the fallback REPLACED
 * their profile bills rather than adding to it, so the bills they had filed
 * were nowhere to be seen and the ones that did show up were invented. They
 * set the rule when this feature started: no mock functionality, no
 * disconnected demo screens.
 *
 * Empty is the honest answer here. A tab that says nothing is due can be
 * believed; a tab showing somebody else's market stall cannot. The examples
 * still exist and still have a home — Profiles offers them behind its own
 * "restore examples" button, which is a choice the owner makes.
 */
function loadProfiles(): ProfilesData {
  const got = loadLocal<ProfilesData | null>(PROFILES_KEY, null);
  return got && got.version === 1 && got.nodes?.root ? got : emptyProfiles();
}

export interface BillsStore {
  data: BillsData;
  /** Typed and profile bills as one list, corrections applied. */
  bills: Bill[];
  /** The main profiles that have bills — the filter chips. */
  profiles: { id: string; name: string; count: number; hue?: number }[];
  /** False until the saved copy has replaced the first render's seed. */
  ready: boolean;
  /**
   * Payments the server knows about, keyed `${billId}|${due}`.
   *
   * Separate from `data.paid` on purpose: these carry their evidence, and some
   * of them were written by the bank sync while every tab was closed.
   */
  payments: Record<string, BillPayment>;
  /** Why the server is not answering, when it is not. Shown, never swallowed. */
  serverReason: string;
  add: (input: BillInput) => void;
  update: (id: string, patch: Partial<Bill>) => void;
  /**
   * Save (or clear) the website this bill is paid on.
   *
   * Separate from `update` because it must route by source: a profile bill is
   * derived on every read, so an address written onto the bill is thrown away.
   */
  setWebsite: (bill: Bill, raw: string) => void;
  remove: (bill: Bill) => void;
  confirmPaid: (id: string, due: Day, paid: boolean) => void;
  correct: (id: string, patch: BillOverride) => void;
  refresh: () => void;
  /**
   * Re-read the payments.
   *
   * Separate from `refresh`, which only re-reads this browser. After a bank
   * sync the bills have not changed at all — the PAYMENTS have — so the push
   * effect would see an identical list and skip, and the new ticks would not
   * appear until something else happened to change a bill.
   */
  refreshPayments: () => void;
}

export interface UseBillsOptions {
  /**
   * Whether this hook is the one that mirrors the bills up to the server.
   *
   * The Bills tab is; a second reader — the Updates feed, which only needs to
   * know what is due — is not. Two mirrors would mean two POSTs of an
   * identical list on every load, and worse, a race where the quieter one
   * pushes a list it read a moment earlier. The passenger still READS the
   * payments (a GET), so a bank-matched bill is not shown as unpaid.
   */
  mirror?: boolean;
}

export function useBills(today: Day, { mirror = true }: UseBillsOptions = {}): BillsStore {
  // The server and the first client frame must render the same markup, so the
  // saved copy is read in an effect rather than during the first render.
  const [data, setData] = useState<BillsData>(() => ({ version: 1, bills: [], paid: {}, overrides: {} }));
  const [profilesData, setProfilesData] = useState<ProfilesData>(() => emptyProfiles());
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => {
    setData(load());
    setProfilesData(loadProfiles());
    setReady(true);
  }, []);

  useEffect(refresh, [refresh]);

  // A bill typed on the phone, or a profile edited in another tab.
  useRemotePull(BILLS_KEY, refresh);
  useRemotePull(PROFILES_KEY, refresh);

  useEffect(() => {
    const keys = new Set([scopedKey(BILLS_KEY), scopedKey(PROFILES_KEY)]);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || keys.has(e.key)) refresh();
    };
    const onFocus = () => refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    // Profiles fires this after every save it makes.
    window.addEventListener("jarvis:record-changed", onFocus);
    // And this one is fired by our own store, because `storage` is delivered
    // to every tab EXCEPT the one that wrote — so two readers in one tab
    // would never see each other's writes.
    window.addEventListener(BILLS_CHANGED, onFocus);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("jarvis:record-changed", onFocus);
      window.removeEventListener(BILLS_CHANGED, onFocus);
    };
  }, [refresh]);

  const fromProfiles = useMemo(
    () => billsFromProfiles(profilesData, { today }),
    [profilesData, today],
  );

  const bills = useMemo(
    () => allBills(data.bills, fromProfiles, data.overrides),
    [data.bills, data.overrides, fromProfiles],
  );

  const profiles = useMemo(() => profilesWithBills(profilesData, bills), [profilesData, bills]);

  // ----- the server half ----------------------------------------------------
  // The bills live in this browser, but matching a bank charge to one happens
  // on a server, on a schedule, with every tab shut. So the list is mirrored
  // up and the payments come back down. Everything below degrades to the local
  // blob when there is no Supabase and nobody signed in.
  const [payments, setPayments] = useState<Record<string, BillPayment>>({});
  const [serverReason, setServerReason] = useState("");
  // The last list pushed, so a re-render with identical bills does not re-push.
  const pushed = useRef("");

  const syncServer = useCallback(
    async (list: Bill[]) => {
      const body = JSON.stringify({ bills: list });
      try {
        const res = await fetch("/api/bills/state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        const json = (await res.json()) as {
          available: boolean;
          reason?: string;
          payments?: BillPayment[];
        };
        if (!json.available) {
          setServerReason(json.reason ?? "");
          return;
        }
        setServerReason("");
        setPayments(paymentIndex(json.payments ?? []));
      } catch {
        // Offline. The tab keeps working from the blob; it just cannot learn
        // about a charge the bank saw.
        setServerReason("Couldn't reach the server, so bank-matched payments may be missing.");
      }
    },
    [],
  );

  /** Read the payments without pushing anything, for a passenger reader. */
  const readPayments = useCallback(async () => {
    try {
      const res = await fetch("/api/bills/state");
      const json = (await res.json()) as { available: boolean; reason?: string; payments?: BillPayment[] };
      if (!json.available) {
        setServerReason(json.reason ?? "");
        return;
      }
      setServerReason("");
      setPayments(paymentIndex(json.payments ?? []));
    } catch {
      setServerReason("Couldn't reach the server, so bank-matched payments may be missing.");
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!mirror) {
      // A passenger reads once the bills have loaded, and again only when they
      // change — the same cadence, without the write.
      void readPayments();
      return;
    }
    const print = JSON.stringify(bills.map((b) => [b.id, b.name, b.amount, b.cadence, b.dayOfMonth, b.weekday, b.monthOfYear, b.firstDue, b.endDate, b.paused, b.payee ?? "", b.autoPaidAllowed === true]));
    if (print === pushed.current) return;
    pushed.current = print;
    void syncServer(bills);
  }, [bills, ready, mirror, syncServer, readPayments]);

  /**
   * Tick or un-tick one occurrence.
   *
   * Written locally FIRST so the checkbox answers immediately, then sent up.
   * If the server refuses, the local mark still stands — the owner said they
   * paid it, and losing that because a fetch failed would be the worse bug.
   */
  const confirmPaid = useCallback(
    (id: string, due: Day, paid: boolean) => {
      setData(setPaid(id, due, paid));
      if (paid) {
        const bill = bills.find((b) => b.id === id);
        void fetch("/api/bills/payments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            billRef: id,
            due,
            amount: bill?.amount ?? null,
            currency: bill?.currency ?? "USD",
            note: "you marked this paid",
          }),
        })
          .then((r) => r.json())
          .then((j: { ok?: boolean; payment?: BillPayment }) => {
            if (j.ok && j.payment) {
              setPayments((prev) => ({ ...prev, [paidKey(id, due)]: j.payment! }));
            }
          })
          .catch(() => {});
      } else {
        setPayments((prev) => {
          const next = { ...prev };
          delete next[paidKey(id, due)];
          return next;
        });
        void fetch(
          `/api/bills/payments?billRef=${encodeURIComponent(id)}&due=${encodeURIComponent(due)}`,
          { method: "DELETE" },
        ).catch(() => {});
      }
    },
    [bills],
  );

  return {
    data,
    bills,
    profiles,
    ready,
    payments,
    serverReason,
    add: useCallback((input: BillInput) => setData(createBill(input)), []),
    update: useCallback((id: string, patch: Partial<Bill>) => setData(updateBill(id, patch)), []),
    setWebsite: useCallback((bill: Bill, raw: string) => setData(setPayeeUrl(bill.id, bill.source, raw)), []),
    remove: useCallback((bill: Bill) => {
      // A bill Profiles owns cannot be deleted from here — the row is still in
      // the profile. It is taken off the tab instead, and can come back.
      setData(bill.source === "profiles" ? setOverride(bill.id, { dropped: true }) : removeBill(bill.id));
    }, []),
    confirmPaid,
    correct: useCallback((id: string, patch: BillOverride) => setData(setOverride(id, patch)), []),
    refresh,
    refreshPayments: useCallback(() => void (mirror ? syncServer(bills) : readPayments()), [bills, mirror, syncServer, readPayments]),
  };
}

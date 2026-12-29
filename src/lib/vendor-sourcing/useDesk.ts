"use client";

// ---------------------------------------------------------------------------
// The sourcing desk in the browser.
//
// One rule holds this together: a button and a sentence go through the SAME
// tool. `run("rate_product", …)` is what the Rate 8/10 control calls and what
// the chat harness calls, so the two can never drift apart and there is one set
// of rules to test.
//
// Every failure here gets the three things a failure owes: it reaches the error
// log, it says in plain words what broke, and the screen keeps a button.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import type { Costing, Lane, Message, Purchase, Row, Sample, Vendor } from "./engine";

export interface DeskView {
  rows: Row[];
  compare: Row[];
  vendors: Vendor[];
  samples: Sample[];
  purchases: Purchase[];
  messages: Message[];
  costing: Costing;
  summary: {
    vendors: number;
    products: number;
    factories: number;
    trusted: number;
    tested: number;
    reorder: number;
    openSamples: number;
    spentCents: number;
    bestValue: Row | null;
    cheapest: Row | null;
    verdict: string;
  };
}

/**
 * One failure, said twice: in plain words for the owner and with the status
 * code for the log.
 *
 * A server's own message is written for a person and is kept as it is. A bare
 * status is not - "(502)" tells the owner nothing they can act on, so it rides
 * along on the Error for reportCaught and never reaches the screen.
 */
function deskError(serverSaid: unknown, status: number, fallback: string): Error {
  const plain = typeof serverSaid === "string" && serverSaid.trim() ? serverSaid : fallback;
  const err = new Error(`${plain} (${status})`);
  (err as Error & { ownerWords?: string }).ownerWords = plain;
  return err;
}

/** What to put on the screen for a failure: plain words, never a code. */
function ownerWords(err: unknown, fallback: string): string {
  const said = (err as { ownerWords?: string } | null)?.ownerWords;
  if (typeof said === "string" && said.trim()) return said;
  if (err instanceof Error && err.message.length < 200 && !/\(\d{3}\)/.test(err.message)) return err.message;
  return fallback;
}

export interface Filters {
  lane: Lane;
  category: string;
  market: string;
  q: string;
  maxMoq?: number;
  minGsm?: number;
}

const START: Filters = { lane: "value", category: "all", market: "all", q: "" };

function query(f: Filters): string {
  const p = new URLSearchParams();
  p.set("lane", f.lane);
  if (f.category && f.category !== "all") p.set("category", f.category);
  if (f.market && f.market !== "all") p.set("market", f.market);
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.maxMoq !== undefined) p.set("maxMoq", String(f.maxMoq));
  if (f.minGsm !== undefined) p.set("minGsm", String(f.minGsm));
  return p.toString();
}

export function useDesk() {
  const [view, setView] = useState<DeskView | null>(null);
  const [filters, setFilters] = useState<Filters>(START);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  // Two counters, deliberately, because they answer two different questions.
  //
  // `loadId` is which READ is newest, so a slow answer for an old filter never
  // lands on top of a newer one. `mutations` is how many writes have landed, so
  // a read that was already in the air when a save finished is thrown away
  // rather than painting the board as it was before the save.
  //
  // They were one counter once, and a save landing mid-read left the page
  // saying "Opening your vendor database..." forever, because the read's
  // cleanup no longer recognised itself as current. The spinner is now cleared
  // by the newest READ, whatever the writes did.
  const loadId = useRef(0);
  const mutations = useRef(0);

  const load = useCallback(async (f: Filters) => {
    const mine = ++loadId.current;
    const atMutation = mutations.current;
    /** This read is no longer the one worth showing. */
    const stale = () => mine !== loadId.current || atMutation !== mutations.current;
    try {
      const res = await fetch(`/api/vendor-sourcing?${query(f)}`, { cache: "no-store" });
      if (res.status === 401) {
        if (!stale()) {
          setSignedOut(true);
          setLoading(false);
        }
        return;
      }
      // A body that is not JSON leaves data null, which the next lines turn into
      // a thrown failure carrying the status - reported, shown, with a button.
      const data = await res.json().catch(() => null);
      if (stale()) return;
      if (!res.ok || !data || data.error) {
        throw deskError(data?.error, res.status, "Your vendor database didn't open. Nothing is lost - try again.");
      }
      setView(data as DeskView);
      setSignedOut(false);
      setProblem("");
    } catch (err) {
      if (stale()) return;
      reportCaught(err, "vendor-sourcing/load");
      setProblem(ownerWords(err, "Your vendor database didn't open. Try again."));
    } finally {
      // The newest read always clears the spinner. A write landing meanwhile
      // makes the DATA stale, never the fact that the page finished loading.
      if (mine === loadId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  /**
   * Run one of the desk's tools. The same door the chat uses.
   *
   * Returns true when it really changed something, so a caller can close its
   * form only on success and never on a silent failure.
   */
  const run = useCallback(
    async (tool: string, args: Record<string, unknown> = {}): Promise<boolean> => {
      setBusy(true);
      setProblem("");
      try {
        const res = await fetch("/api/vendor-sourcing", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tool, args, view: { lane: filters.lane, category: filters.category, market: filters.market, q: filters.q } }),
        });
        // Not JSON leaves data null, and the check below throws with the status,
        // which is reported and shown to the owner with a retry.
        const data = await res.json().catch(() => null);
        if (res.status === 401) {
          setSignedOut(true);
          return false;
        }
        if (!res.ok || !data || data.error) {
          // The status code goes to the log, never to the owner. `statusNote`
          // keeps it on the Error for reportCaught; `ownerWords` is what the
          // screen shows. Measured on the live page: the banner read "that
          // didn't save (502)", and a status code is exactly what the house
          // rule says a person must never be handed.
          throw deskError(data?.error, res.status, "That didn't save. Nothing was lost - try it again.");
        }
        mutations.current++;
        setView(data as DeskView);
        if (typeof data.said === "string") setSaid(data.said);
        return Boolean(data.changed);
      } catch (err) {
        reportCaught(err, `vendor-sourcing/${tool}`);
        setProblem(ownerWords(err, "That change didn't save. Nothing was lost - try it again."));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [filters.lane, filters.category, filters.market, filters.q],
  );

  /** A turn of the harness: words in, a changed desk and the new board out. */
  const ask = useCallback(
    async (text: string, images: string[] = [], history: { role: "user" | "assistant"; content: string }[] = []): Promise<string> => {
      setBusy(true);
      setProblem("");
      try {
        const res = await fetch("/api/vendor-sourcing/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, images, history, view: { lane: filters.lane } }),
        });
        // Not JSON leaves data null, and the check below throws with the status,
        // which is reported and rethrown so the chat shows it rather than a shrug.
        const data = await res.json().catch(() => null);
        if (res.status === 401) {
          setSignedOut(true);
          throw new Error("Sign in to Jarvis to use the sourcing chat.");
        }
        if (!res.ok || !data || data.error) {
          throw deskError(data?.error, res.status, "That turn didn't finish. Say it again.");
        }
        mutations.current++;
        setView(data as DeskView);
        if (typeof data.said === "string") setSaid(data.said);
        // The WHOLE view the clerk moved to, not just the lane.
        //
        // The server ranks with the view its tool returned, so saving a hoodie
        // comes back as the hoodies board. Applying only the lane left the Kind
        // control reading "Everything" over a board with the joggers missing -
        // the control lying about what is on screen, which is worse than either
        // filtering or not filtering. Measured: 6 products on the desk, "5
        // products shown", Kind said "Everything".
        if (data.view) {
          const v = data.view as Partial<Filters>;
          setFilters((f) => ({
            ...f,
            ...(v.lane ? { lane: v.lane as Lane } : {}),
            ...(v.category !== undefined ? { category: v.category || "all" } : {}),
            ...(v.market !== undefined ? { market: v.market || "all" } : {}),
            ...(v.q !== undefined ? { q: v.q } : {}),
          }));
        }
        return typeof data.said === "string" ? data.said : "Done.";
      } catch (err) {
        reportCaught(err, "vendor-sourcing/ask");
        throw err instanceof Error ? err : new Error("That turn didn't finish. Say it again.");
      } finally {
        setBusy(false);
      }
    },
    [filters.lane],
  );

  const wipe = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/vendor-sourcing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wipe: true }),
      });
      // Not JSON leaves data null, which the very next line turns into a thrown
      // failure that is reported and shown with the database left untouched.
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) throw new Error(typeof data?.error === "string" ? data.error : "that didn't work");
      mutations.current++;
      setView(data as DeskView);
      setSaid(typeof data.said === "string" ? data.said : "");
    } catch (err) {
      reportCaught(err, "vendor-sourcing/wipe");
      setProblem("That didn't work. Your database is untouched.");
    } finally {
      setBusy(false);
    }
  }, []);

  const setLane = useCallback((lane: Lane) => setFilters((f) => ({ ...f, lane })), []);

  return useMemo(
    () => ({
      view,
      filters,
      setFilters,
      setLane,
      loading,
      busy,
      problem,
      said,
      setSaid,
      setProblem,
      signedOut,
      run,
      ask,
      wipe,
      reload: () => load(filters),
    }),
    [view, filters, setLane, loading, busy, problem, said, signedOut, run, ask, wipe, load],
  );
}

export type Desk = ReturnType<typeof useDesk>;

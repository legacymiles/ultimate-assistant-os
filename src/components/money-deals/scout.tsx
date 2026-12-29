"use client";

// ---------------------------------------------------------------------------
// Deal Scout's shared state, handed to every screen through one context:
// the synced board (deals, searches, dates, source edits), the zip and its
// place, which screen is open and what it is looking at, and the toast.
//
// Screens never fetch the zip themselves and never keep their own copy of the
// board — they call these, so a deal saved on one screen is on every other one
// at once and on the owner's phone after the next sync.
// ---------------------------------------------------------------------------

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addDeal, dealKey, newId, updateDeal, type Deal, type DealBoard, type DealStage } from "@/lib/money-deals/board";
import type { ZipPlace } from "@/lib/money-deals/feeds";
import { cleanZip, type Source } from "@/lib/money-deals/sources";
import { useDealBoard } from "@/lib/money-deals/useDealBoard";
import { reportCaught } from "@/lib/site-errors/client";

export const SECTIONS = [
  { id: "property", label: "Property", app: "property" },
  { id: "deals", label: "Deals", app: "deals" },
  { id: "strategies", label: "Strategies", app: "property" },
  { id: "analyzer", label: "Analyze", app: null },
  { id: "pipeline", label: "Pipeline", app: null },
  { id: "calendar", label: "Calendar", app: "property" },
  { id: "watchlist", label: "Watching", app: null },
  { id: "sources", label: "Sources", app: null },
  // Opened from a row, not from the bar.
  { id: "dossier", label: "Deal", app: "property" },
  { id: "flip", label: "Flip", app: "deals" },
] as const;

export type Section = (typeof SECTIONS)[number]["id"];
export const NAV_SECTIONS: Section[] = ["property", "deals", "strategies", "analyzer", "pipeline", "calendar", "watchlist", "sources"];

export function isSection(v: unknown): v is Section {
  return typeof v === "string" && SECTIONS.some((s) => s.id === v);
}

/** A deal being looked at that is not saved yet (from a scan row, a GSA lot or the analyzer). */
export type Draft = Omit<Deal, "id" | "addedAt" | "movedAt" | "stage" | "paid" | "soldFor" | "note"> & {
  note?: string;
  /** Where the facts came from, said on the screen ("read by AI from the listing", "GSA lot"). */
  origin?: string;
  /** Extra facts the screen may show (lot end time, bidders, flags…). */
  extra?: Record<string, string | number | null>;
  flags?: string[];
};

export type Tone = "ok" | "warn" | "error";
export interface ToastMsg {
  id: number;
  text: string;
  tone: Tone;
  action?: { label: string; run: () => void };
}

export interface ScoutApi {
  board: DealBoard;
  change: (fn: (b: DealBoard) => DealBoard) => () => void;
  sources: Source[];

  section: Section;
  /** The saved deal id the dossier/flip screen shows, when it shows a saved one. */
  focusId: string | null;
  go: (section: Section, focusId?: string | null) => void;

  draft: Draft | null;
  /** Open a not-yet-saved deal in its sheet (dossier for property, flip for a thing). */
  openDraft: (d: Draft) => void;

  zip: string | null;
  place: ZipPlace | null;
  placeState: "idle" | "loading" | "ready" | "error";
  placeError: string | null;
  /** Look a zip up and make it the current one. Resolves to the place, or null with placeError set. */
  setZip: (zip: string) => Promise<ZipPlace | null>;

  cash: number;
  setCash: (n: number) => void;

  toast: ToastMsg | null;
  say: (text: string, opts?: { tone?: Tone; action?: { label: string; run: () => void } }) => void;
  dismiss: () => void;

  /** Save a deal (no duplicates), place a property on the map in the background, toast with Undo. Returns the saved id. */
  saveDeal: (d: Draft, stage?: DealStage) => string;
}

const Ctx = createContext<ScoutApi | null>(null);

export function useScout(): ScoutApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useScout must be used inside <ScoutProvider>");
  return v;
}

/** GET a Deal Scout feed; throws an Error whose message is the plain-words reason. */
export async function feed<T>(params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/money-deals/feed?${new URLSearchParams(params)}`, { signal, cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || body?.error) throw new Error(body?.error || `Deal Scout's ${params.kind} feed answered ${res.status}.`);
  return body;
}

/** POST JSON to a Deal Scout route; same error rule as feed(). */
export async function post<T>(path: "analyze" | "resale", body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/money-deals/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || out?.error) throw new Error(out?.error || `Deal Scout's ${path} answered ${res.status}.`);
  return out;
}

export function ScoutProvider({ initial, children }: { initial: Section; children: ReactNode }) {
  const { board, change, sources } = useDealBoard();
  const [section, setSection] = useState<Section>(initial);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [place, setPlace] = useState<ZipPlace | null>(null);
  const [placeState, setPlaceState] = useState<ScoutApi["placeState"]>("idle");
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const toastTimer = useRef<number | null>(null);

  const say = useCallback<ScoutApi["say"]>((text, opts) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, tone: opts?.tone ?? "ok", action: opts?.action });
    toastTimer.current = window.setTimeout(() => setToast(null), opts?.action ? 8000 : 4500);
  }, []);
  const dismiss = useCallback(() => setToast(null), []);

  const go = useCallback<ScoutApi["go"]>((next, id = null) => {
    setSection(next);
    setFocusId(id);
    if (id) setDraft(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("ds", next);
      if (id) url.searchParams.set("deal", id);
      else url.searchParams.delete("deal");
      window.history.replaceState(null, "", url);
    } catch {
      /* the address bar is a convenience; the screen already changed */
    }
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  }, []);

  const openDraft = useCallback<ScoutApi["openDraft"]>(
    (d) => {
      setDraft(d);
      setFocusId(null);
      go(d.kind === "property" ? "dossier" : "flip");
    },
    [go],
  );

  const setZip = useCallback<ScoutApi["setZip"]>(
    async (raw) => {
      const zip = cleanZip(raw);
      if (!zip) {
        setPlaceState("error");
        setPlaceError("That is not a US zip code — type five digits, like 44105.");
        return null;
      }
      setPlaceState("loading");
      setPlaceError(null);
      try {
        const { place: p } = await feed<{ place: ZipPlace }>({ kind: "place", zip });
        setPlace(p);
        setPlaceState("ready");
        if (board.lastZip !== zip) change((b) => ({ ...b, lastZip: zip }));
        return p;
      } catch (err) {
        reportCaught(err, "deal-scout/zip");
        setPlaceState("error");
        setPlaceError(err instanceof Error ? err.message : "The zip lookup did not answer. Try again in a minute.");
        return null;
      }
    },
    [board.lastZip, change],
  );

  // Open where the owner left off.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const deal = params.get("deal");
    if (deal) setFocusId(deal);
    if (board.lastZip) void setZip(board.lastZip);
  }, [board.lastZip, setZip]);

  const setCash = useCallback((n: number) => change((b) => ({ ...b, cash: Math.max(0, Math.round(n)) })), [change]);

  const saveDeal = useCallback<ScoutApi["saveDeal"]>(
    (d, stage = "watch") => {
      const now = new Date().toISOString();
      const full: Deal = {
        id: newId("deal"),
        kind: d.kind,
        title: d.title,
        category: d.category,
        url: d.url,
        address: d.address,
        zip: d.zip,
        price: d.price,
        value: d.value,
        valueSource: d.valueSource,
        rent: d.rent,
        beds: d.beds,
        baths: d.baths,
        sqft: d.sqft,
        sourceName: d.sourceName,
        image: d.image,
        lat: d.lat ?? null,
        lng: d.lng ?? null,
        stage,
        paid: null,
        soldFor: null,
        note: d.note ?? "",
        addedAt: now,
        movedAt: now,
      };
      // Decided from the board as it stands now (a state updater may run later).
      const old = board.deals.find((x) => dealKey(x) === dealKey(full));
      if (old) {
        change((b) => addDeal(b, old).board);
        say("Already in your pipeline.", { action: { label: "Open it", run: () => go("pipeline") } });
        return old.id;
      }
      const savedId = full.id;
      const undo = change((b) => addDeal(b, full).board);
      say(`Added to your pipeline: ${full.title}`, { action: { label: "Undo", run: undo } });
      // Place a property on the map, quietly; the list shows it either way.
      if (full.kind === "property" && full.address && full.lat == null) {
        const q = [full.address, full.zip].filter(Boolean).join(" ");
        feed<{ lat?: number; lng?: number; found?: boolean }>({ kind: "geocode", q })
          .then((g) => {
            if (typeof g.lat === "number" && typeof g.lng === "number") change((b) => updateDeal(b, savedId, { lat: g.lat, lng: g.lng }));
          })
          .catch((err) => reportCaught(err, "deal-scout/geocode"));
      }
      return savedId;
    },
    [board.deals, change, say, go],
  );

  const api = useMemo<ScoutApi>(
    () => ({
      board,
      change,
      sources,
      section,
      focusId,
      go,
      draft,
      openDraft,
      zip: place?.zip ?? board.lastZip,
      place,
      placeState,
      placeError,
      setZip,
      cash: board.cash,
      setCash,
      toast,
      say,
      dismiss,
      saveDeal,
    }),
    [board, change, sources, section, focusId, go, draft, openDraft, place, placeState, placeError, setZip, setCash, toast, say, dismiss, saveDeal],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

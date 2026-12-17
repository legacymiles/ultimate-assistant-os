"use client";

// ---------------------------------------------------------------------------
// Websites — the one hook the app reads.
//
// It does four things, in this order, and the order is the whole design:
//   1. read every place a URL can be saved (folders + inbox here, lists +
//      memory from the server),
//   2. derive the library from them (collect),
//   3. fold in the cached AI metadata and the owner's edits (merge),
//   4. keep a background queue indexing whatever is not indexed yet.
//
// Re-deriving on every open is what makes the library stay true: a site moved,
// renamed or deleted in its folder is moved, renamed or gone here, with no
// synchronisation code to get wrong. The only persisted state is the AI's work
// and the owner's edits, and both are keyed by URL so they survive it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRemotePull } from "@/lib/sync/useSync";
import { getData as getRecallData } from "@/lib/recall/store";
import type { RecallData } from "@/lib/recall/types";
import { KEY as RECALL_KEY } from "@/lib/recall/store";
import { STORE_KEY as PROFILE_KEY, emptyStore } from "@/lib/new-dashboard/model";
import type { DashboardStore } from "@/lib/new-dashboard/types";
import { loadLocal } from "@/lib/sync/appState";
import {
  collectWebsites,
  type InboxSourceItem,
  type ListSourceItem,
  type MemorySourceItem,
  type ProfileSourceItem,
} from "./collect";
import { profileSources, recallProfileSources } from "./profile";
import { billSources } from "./bills";
import { personaSources } from "./personas";
import { moneySources } from "./money";
import { tradingSources } from "./trading";
import { prefill, readSaved } from "./saved";
import type { SavedSourceItem } from "./collect";
import type { MoneySourceItem } from "./collect";
import { KEY as MONEY_KEY } from "@/lib/money-agents/store";
import type { BillSourceItem, ClientSiteSourceItem, PersonaSourceItem } from "./collect";
import { KEY as PERSONAS_KEY } from "@/lib/social-personas/store";
import { BILLS_CHANGED, BILLS_KEY } from "@/lib/bills/store";
import { localDate } from "@/lib/jarvis/brief";
import { mergeAll } from "./merge";
import { targetOf } from "./enrich";
import * as store from "./store";
import type { Website, WebsiteEnrichment, WebsiteOverride, WebsiteRecord, WebsitesData } from "./types";

/** How many pages one request indexes. Matches the route's own cap. */
const BATCH = 6;

export interface IndexingState {
  /** Sites with no AI metadata yet. */
  pending: number;
  /** Indexed in this session. */
  done: number;
  running: boolean;
  paused: boolean;
  engine: "ai" | "heuristic" | null;
}

export interface WebsitesState {
  ready: boolean;
  sites: Website[];
  records: WebsiteRecord[];
  data: WebsitesData;
  /** Honest warnings: a source that could not be read says so, out loud. */
  notes: string[];
  indexing: IndexingState;
  refresh: () => void;
  pauseIndexing: (paused: boolean) => void;
  /** Re-index specific sites from scratch, forgetting what the AI said before. */
  reindex: (keys: string[]) => void;
  override: (key: string, patch: WebsiteOverride) => void;
  favorite: (key: string, value: boolean) => void;
  visit: (site: Website) => void;
  addCategory: (name: string) => void;
}

export function useWebsites(inbox: InboxSourceItem[] = []): WebsitesState {
  const [recall, setRecall] = useState<RecallData>({ folders: [], items: [], profiles: [] });
  const [lists, setLists] = useState<ListSourceItem[]>([]);
  const [memories, setMemories] = useState<MemorySourceItem[]>([]);
  const [profile, setProfile] = useState<ProfileSourceItem[]>([]);
  const [bills, setBills] = useState<BillSourceItem[]>([]);
  const [clientSites, setClientSites] = useState<ClientSiteSourceItem[]>([]);
  const [personas, setPersonas] = useState<PersonaSourceItem[]>([]);
  const [money, setMoney] = useState<MoneySourceItem[]>([]);
  const [local, setLocal] = useState<SavedSourceItem[]>([]);
  const [remote, setRemote] = useState<SavedSourceItem[]>([]);
  const saved = useMemo(() => [...local, ...remote], [local, remote]);
  const described = useMemo(() => prefill(saved), [saved]);
  const [notes, setNotes] = useState<string[]>([]);
  const [data, setData] = useState<WebsitesData>(() => store.getWebsitesData());
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [engine, setEngine] = useState<"ai" | "heuristic" | null>(null);
  const [nonce, setNonce] = useState(0);

  // Folders live in localStorage on this device. Reading them is free, so it
  // happens on every refresh rather than being cached into a second copy.
  useEffect(() => {
    setRecall(getRecallData());
    setProfile(profileSources(loadLocal<DashboardStore>(PROFILE_KEY, emptyStore())));
    setBills(billSources(localDate(new Date())));
    setPersonas(personaSources());
    setMoney(moneySources());
    setLocal(readSaved());
    setData(store.getWebsitesData());
  }, [nonce]);

  // A website saved on a bill has to reach the library the moment it is saved,
  // not at the next reload — the owner saved one and came straight here to
  // look for it. The bills store fires this on every write.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onBills = () => setBills(billSources(localDate(new Date())));
    window.addEventListener(BILLS_CHANGED, onBills);
    return () => window.removeEventListener(BILLS_CHANGED, onBills);
  }, []);

  // The owner's edits and the AI cache sync across devices like the folders do.
  useRemotePull(store.KEY, () => setData(store.getWebsitesData()), {
    flag: "websites:merge:v1",
    merge: store.mergeWebsitesData,
  });
  // A site saved on the phone has to show up here, so the folders' own pull
  // also re-derives the library.
  useRemotePull(RECALL_KEY, () => setRecall(getRecallData()));
  // The profile syncs the same way, and a link the owner put in it is a link
  // they saved, so an edit on the phone has to reach the library here too.
  useRemotePull(PROFILE_KEY, () =>
    setProfile(profileSources(loadLocal<DashboardStore>(PROFILE_KEY, emptyStore()))),
  );
  // And a website saved on a bill on the phone reaches this device the same
  // way the bill itself does.
  useRemotePull(BILLS_KEY, () => setBills(billSources(localDate(new Date()))));
  // A persona's account saved on another device reaches the library the same way.
  useRemotePull(PERSONAS_KEY, () => setPersonas(personaSources()));
  useRemotePull(MONEY_KEY, () => setMoney(moneySources()));

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/websites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: "sources" }),
        });
        const body = (await res.json()) as {
          lists?: ListSourceItem[];
          memories?: MemorySourceItem[];
          clientSites?: ClientSiteSourceItem[];
          saved?: SavedSourceItem[];
          notes?: string[];
          error?: string;
        };
        if (!alive) return;
        setLists(body.lists ?? []);
        setMemories(body.memories ?? []);
        setClientSites(body.clientSites ?? []);
        setRemote(body.saved ?? []);
        setNotes(body.error ? [body.error] : body.notes ?? []);
      } catch {
        if (alive) setNotes(["Could not reach the server, so only this device's folders are in the library."]);
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [nonce]);

  const records = useMemo(
    () =>
      collectWebsites({
        recall,
        lists,
        memories,
        // Both profile stores, because "my profiles" means the tab the owner
        // opens — which is Recall's records — as well as the Four-Cs intake.
        profile: [...profile, ...recallProfileSources(recall.profiles)],
        bills,
        clientSites,
        personas,
        money,
        trading: tradingSources(),
        saved,
        inbox,
      }),
    [recall, lists, memories, profile, bills, clientSites, personas, money, saved, inbox],
  );

  // What a source already says about its site sits under the AI cache, which
  // wins once a page has really been read.
  const sites = useMemo(
    () => mergeAll(records, { ...data, enrichment: { ...described, ...data.enrichment } }),
    [records, data, described],
  );

  // ----- the background index ---------------------------------------------

  const queue = useMemo(
    () => records.filter((r) => !data.enrichment[r.key] && !described[r.key]).map((r) => r.key),
    [records, data.enrichment, described],
  );
  const queueRef = useRef<string[]>([]);
  queueRef.current = queue;
  const recordsRef = useRef<WebsiteRecord[]>([]);
  recordsRef.current = records;
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const busy = useRef(false);
  /** Bumped when a pass is interrupted, to restart the one that took over. */
  const [sweep, setSweep] = useState(0);

  useEffect(() => {
    if (!ready || paused || busy.current || !queue.length) return;
    busy.current = true;
    let alive = true;

    void (async () => {
      try {
        // One pass per batch, re-reading the queue each time so a site saved
        // while this is running is picked up without restarting.
        while (alive && !pausedRef.current) {
          const keys = queueRef.current.slice(0, BATCH);
          if (!keys.length) break;
          const byKey = new Map(recordsRef.current.map((r) => [r.key, r]));
          const targets = keys
            .map((k) => byKey.get(k))
            .filter((r): r is WebsiteRecord => Boolean(r))
            .map(targetOf);
          if (!targets.length) break;

          setRunning(true);
          const res = await fetch("/api/websites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stage: "enrich", targets }),
          });
          const body = (await res.json()) as {
            entries?: WebsiteEnrichment[];
            engine?: "ai" | "heuristic";
            error?: string;
          };
          if (!alive) return;
          const entries = body.entries ?? [];
          if (body.error || !entries.length) {
            // Never spin: a stage that returns nothing stops the queue and says so.
            setNotes((n) => [...new Set([...n, body.error ?? "Indexing stopped — the server returned nothing."])]);
            break;
          }
          setEngine(body.engine ?? null);
          const next = store.prune(
            store.saveEnrichment(entries),
            new Set(recordsRef.current.map((r) => r.key)),
          );
          setData(next);
          setDone((d) => d + entries.length);
        }
      } catch {
        if (alive) setNotes((n) => [...new Set([...n, "Indexing stopped — the server could not be reached."])]);
      } finally {
        busy.current = false;
        if (alive) setRunning(false);
        // Interrupted mid-flight. The effect that replaced this one already ran
        // and found `busy.current` still true, so it returned without starting
        // anything — and nothing will wake it, because its dependencies have not
        // changed. That deadlock is what "the library fills in by itself" turns
        // into when a re-render lands during a 30-second batch: the reading desk
        // says "Reading 5 websites…" forever and not one of them is ever read.
        // Bumping the sweep is the wake-up.
        else setSweep((n) => n + 1);
      }
    })();

    return () => {
      alive = false;
    };
    // `queue.length` rather than `queue`: a new identity every render would
    // restart the loop on every keystroke.
  }, [ready, paused, queue.length, sweep]);

  // ----- what the UI calls -------------------------------------------------

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  const reindex = useCallback((keys: string[]) => {
    setData(store.clearEnrichment(keys));
    setDone(0);
  }, []);

  const override = useCallback((key: string, patch: WebsiteOverride) => {
    setData(store.setOverride(key, patch));
  }, []);

  const favorite = useCallback((key: string, value: boolean) => {
    setData(store.toggleFavorite(key, value));
  }, []);

  const visit = useCallback((site: Website) => {
    setData(store.recordVisit(site.key));
    window.open(site.url, "_blank", "noopener,noreferrer");
  }, []);

  const addCategory = useCallback((name: string) => {
    setData(store.addCustomCategory(name));
  }, []);

  return {
    ready,
    sites,
    records,
    data,
    notes,
    indexing: { pending: queue.length, done, running, paused, engine },
    refresh,
    pauseIndexing: setPaused,
    reindex,
    override,
    favorite,
    visit,
    addCategory,
  };
}

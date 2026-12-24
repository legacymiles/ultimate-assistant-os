"use client";

// ---------------------------------------------------------------------------
// The whole capability, driven from the owner's own tab.
//
// Everything here runs in the browser the owner is looking at, and that is the
// design rather than an accident of where hooks live. The Life Record and the
// Profile tree are in this tab's storage; the bridge is on loopback to this
// machine; the only thing that goes out to the internet is a list of field
// LABELS and a list of saved-detail KEYS, and that goes to `/api/jarvis/forms/
// match`, which answers with keys.
//
// The sequence, and why it is this one:
//
//   1. READ the form. Always, even on a site visited a hundred times. A
//      remembered mapping says which saved detail a box wants; it never says
//      the box is still there.
//   2. PLACE what the page's own words place — autocomplete, labels, aliases,
//      and the mappings kept from last time. No network, no model.
//   3. ASK about the rest, in one batched call, offering only keys that exist.
//   4. RESOLVE each key to a value here, with its source, and decide the
//      status. Nothing has touched the page yet.
//   5. FILL what the mode allows, then READ THE BOXES BACK and compare. A
//      fill that did not land becomes a row that needs the owner, not a
//      number in a success message.
//   6. OFFER to keep anything the owner typed that was not already on file.
//
// Nothing submits. There is no step 7 that presses a button, and adding one
// would be the wrong change: the owner asked for a form filler, and the
// difference between filling an application and sending it is the whole
// reason they can leave this switched on.
// ---------------------------------------------------------------------------

import { useCallback, useMemo, useRef, useState } from "react";
import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { getRecord } from "@/lib/jarvis/record/store";
import { STORE_KEY as PROFILE_KEY, applyDrafts, emptyStore } from "@/lib/profile/model";
// The Profiles BOARD, a separate store from the tree above: people and
// businesses. A business form's answers live here and nowhere else.
import { STORE_KEY as BOARD_KEY } from "@/lib/profiles/useProfiles";
import { seedProfiles } from "@/lib/profiles/seed";
import type { ProfilesData } from "@/lib/profiles/types";
import type { ProfileStore } from "@/lib/profile/types";
import { saveRecord } from "@/lib/jarvis/record/store";
import { applyVerification, byAttention, mayFill, plan, stepFor, summarise, type FillStep } from "./fill";
import { forPrompt, matchLocally, type Match } from "./match";
import {
  FORMS_KEY,
  changedSince,
  emptyForms,
  learnFromRun,
  readForms,
  rememberedFor,
  pinnedFor,
  type FormsStore,
  type RunLog,
} from "./memory";
import { recognize, siteOf, type RawFieldsPayload } from "./recognize";
import { reportCaught } from "@/lib/site-errors/client";
import { normalUrl, reachOf, scopeBoard, scopeChoices, type ProfileCard, type ScopeBoard } from "./scope";
import { filledKeys, offerList, resolve, valueForStep } from "./resolve";
import { applyToRecord, asDraft, offersFrom, type LearnOffer } from "./learn";
import type { Decision, FillMode, FormControl, FormSnapshot, Proposal } from "./types";

type Run = (route: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>;

export interface FormAssistantState {
  /** Nothing scanned yet. */
  idle: boolean;
  busy: "" | "reading" | "matching" | "filling" | "checking";
  error: string;
  snapshot: FormSnapshot | null;
  proposals: Proposal[];
  mode: FillMode;
  site: string;
  /** What this site's form looked like last time, and what is new. */
  seen: ReturnType<typeof changedSince> | null;
  offers: LearnOffer[];
  handedOver: boolean;
  summary: ReturnType<typeof summarise>;
  /** Every page open in the browser Jarvis drives, for the owner to pick from. */
  tabs: OpenPage[];
  tabsBusy: boolean;
  /** The owner's own profile and each of their businesses. */
  board: ScopeBoard;
  /** The board itself, so a card can be opened and read row by row. */
  boardData: ProfilesData | null;
  /** The card a fill is answering as, or null for "everything on file". */
  scope: ProfileCard | null;
}

/** One page open in the browser Jarvis drives. */
export interface OpenPage {
  tabId: string;
  url: string;
  title: string;
}

const EMPTY_SUMMARY = { filled: 0, verified: 0, failed: 0, unknown: 0, sensitive: 0, conflicts: 0, waiting: 0 };

export interface UseFormAssistant extends FormAssistantState {
  setMode: (mode: FillMode) => void;
  /** Reads the form and proposes. Returns what it produced, for callers that
   *  need the answer in the same tick — React state is a render away. */
  scan: (tabId?: string) => Promise<{ snapshot: FormSnapshot | null; proposals: Proposal[] }>;
  fill: (override?: { mode?: FillMode; snapshot?: FormSnapshot; proposals?: Proposal[] }) => Promise<Proposal[]>;
  /**
   * The whole capability as one call, for the agent tool.
   *
   * Returns counts and the questions it could not answer. Never a value: the
   * chat transcript this lands in is the one place the owner's details must
   * not accumulate.
   */
  runFor: (mode: FillMode, tabId?: string) => Promise<{
    site: string;
    step: string;
    answered: number;
    checked: number;
    failed: number;
    waiting: number;
    sensitive: string[];
    unanswered: string[];
    note: string;
  }>;
  decide: (ref: string, decision: Decision, value?: string) => void;
  approveAll: () => void;
  /** Scroll to a box and put the cursor in it, so the owner can type. */
  reveal: (ref: string) => Promise<void>;
  keep: (offerId: string, alsoProfile?: boolean) => void;
  dismissOffer: (offerId: string) => void;
  handOver: () => void;
  reset: () => void;
  /** Ask the browser what is open. Returns the list, for a caller that needs it now. */
  loadTabs: () => Promise<OpenPage[]>;
  /**
   * Open a page in the browser Jarvis drives, and return it ready to pick.
   *
   * Without this, step 1 was a dead end the moment that browser had nothing in
   * it: the button answered "nothing is open" and the only way forward was to
   * go and open something somewhere else. A form filler whose first step can
   * fail with no next move is the button that "doesn't work".
   */
  openPage: (address: string) => Promise<OpenPage | null>;
  /** Answer this form as this profile. "" means everything on file. */
  setScope: (cardId: string) => void;
  /** Re-read Profiles, after the owner keeps a fact the chat proposed. */
  refreshBoard: () => void;
}

export function useFormAssistant(run: Run, paired: boolean): UseFormAssistant {
  const [busy, setBusy] = useState<FormAssistantState["busy"]>("");
  const [error, setError] = useState("");

  /**
   * Say what went wrong, and log it.
   *
   * The owner's rule: every caught failure reaches Site errors, so the answer
   * to "what broke?" is a list and not a question back to them. The words on
   * screen stay the plain ones `readable` writes; the log gets the step name.
   */
  const fail = useCallback((e: unknown, step: string) => {
    setError(readable(e));
    reportCaught(e, `forms/${step}`);
  }, []);
  const [snapshot, setSnapshot] = useState<FormSnapshot | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [mode, setMode] = useState<FillMode>("review");
  const [seen, setSeen] = useState<ReturnType<typeof changedSince> | null>(null);
  const [offers, setOffers] = useState<LearnOffer[]>([]);
  const [handedOver, setHandedOver] = useState(false);
  const filledRefs = useRef<Set<string>>(new Set());

  // The open pages, and which profile a fill answers as. Both live here rather
  // than in the panel because `runFor` — the agent tool — needs them too: the
  // chat saying "fill the one on the council site" is the same pick the owner
  // makes with their finger.
  const [tabs, setTabs] = useState<OpenPage[]>([]);
  const [tabsBusy, setTabsBusy] = useState(false);
  const [scopeId, setScopeId] = useState("");
  const [boardTick, setBoardTick] = useState(0);

  const boardData = useMemo(
    () => readBoard(),
    // Re-read when a kept fact changes Profiles; the store is a plain blob, so
    // nothing else tells us.
    [boardTick],
  );
  const board = useMemo(
    () => scopeBoard(boardData),
    [boardData],
  );
  const scope = useMemo(() => scopeChoices(board).find((c) => c.id === scopeId) ?? null, [board, scopeId]);
  const reach = useMemo(() => (scopeId ? reachOf(board, scopeId) : []), [board, scopeId]);
  // Read inside the callbacks without making every one of them depend on it.
  const reachRef = useRef<string[]>(reach);
  reachRef.current = reach;

  const loadTabs = useCallback(async () => {
    if (!paired) {
      setError("This PC is not connected, so Jarvis cannot see what is open.");
      return [];
    }
    setTabsBusy(true);
    setError("");
    try {
      const res = (await run("browser/tabs", {})) as { tabs?: OpenPage[] };
      const open = (res?.tabs ?? []).filter((t) => t && typeof t.tabId === "string");
      setTabs(open);
      return open;
    } catch (e) {
      fail(e, "open-pages");
      return [];
    } finally {
      setTabsBusy(false);
    }
  }, [fail, paired, run]);

  const openPage = useCallback(
    async (address: string) => {
      const url = normalUrl(address);
      if (!url) {
        setError("That does not look like a web address. Paste the whole thing, like example.com/apply.");
        return null;
      }
      if (!paired) {
        setError("This PC is not connected, so Jarvis cannot open a page.");
        return null;
      }
      setTabsBusy(true);
      setError("");
      try {
        const res = (await run("browser/open", { url })) as { tabId?: string; url?: string; title?: string };
        const open = await (async () => {
          const list = (await run("browser/tabs", {})) as { tabs?: OpenPage[] };
          return (list?.tabs ?? []).filter((t) => t && typeof t.tabId === "string");
        })();
        setTabs(open);
        return open.find((t) => t.tabId === res?.tabId) ?? open[open.length - 1] ?? null;
      } catch (e) {
        fail(e, "open-page");
        return null;
      } finally {
        setTabsBusy(false);
      }
    },
    [fail, paired, run],
  );

  const controls = useMemo(() => {
    const map = new Map<string, FormControl>();
    for (const c of snapshot?.controls ?? []) map.set(c.ref, c);
    return map;
  }, [snapshot]);

  const site = snapshot ? siteOf(snapshot.url) : "";

  const scan = useCallback(
    async (tabId?: string) => {
      if (!paired) {
        setError("This PC is not connected, so Jarvis cannot see the page.");
        return { snapshot: null, proposals: [] };
      }
      setError("");
      setBusy("reading");
      setOffers([]);
      setHandedOver(false);
      filledRefs.current = new Set();

      try {
        const payload = (await run("browser/fields", tabId ? { tabId } : {})) as RawFieldsPayload;
        const snap = recognize(payload);
        setSnapshot(snap);

        if (!snap.controls.length) {
          setProposals([]);
          setSeen(null);
          setError("There is no form on this page that Jarvis can fill.");
          return { snapshot: snap, proposals: [] };
        }

        const store = readForms(loadLocal<unknown>(FORMS_KEY, null));
        const where = siteOf(snap.url);
        setSeen(changedSince(store, where, snap));

        const record = getRecord();
        const profile = loadLocal<ProfileStore>(PROFILE_KEY, emptyStore());
        const boardData = readBoard();

        const { matches, ask } = matchLocally(snap.controls, rememberedFor(store, where), filledKeys(record));

        let all: Match[] = matches;
        if (ask.length) {
          setBusy("matching");
          const offer = offerList(record);
          const res = await fetch("/api/jarvis/forms/match", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ask: ask.map(forPrompt), offer, title: snap.title }),
          })
            .then((r) => (r.ok ? r.json() : { matches: [] }))
            .catch(() => ({ matches: [] }));
          const asked = Array.isArray(res?.matches) ? (res.matches as Match[]) : [];
          const byRef = new Map(asked.map((m) => [m.ref, m]));
          all = [
            ...matches,
            ...ask.map(
              (c) =>
                byRef.get(c.ref)
                  ?? ({ ref: c.ref, controlKey: c.key, key: null, confidence: 0, how: "none", why: "Jarvis could not place this one." } as Match),
            ),
          ];
        }

        const pinned = pinnedFor(store, where);
        const next = all
          .map((m) => {
            const control = controlFrom(snap, m.ref);
            if (!control) return null;
            return resolve({ control, match: m, record, nodes: profile.nodes, board: boardData, pinned, reach: reachRef.current });
          })
          .filter((p): p is Proposal => p !== null)
          .sort(byAttention);

        setProposals(next);
        return { snapshot: snap, proposals: next };
      } catch (e) {
        fail(e, "read-page");
        return { snapshot: null, proposals: [] };
      } finally {
        setBusy("");
      }
    },
    [fail, paired, run],
  );

  const fill = useCallback(
    async (override?: { mode?: FillMode; snapshot?: FormSnapshot; proposals?: Proposal[] }): Promise<Proposal[]> => {
    const useSnapshot = override?.snapshot ?? snapshot;
    const useProposals = override?.proposals ?? proposals;
    const useMode = override?.mode ?? mode;
    if (handedOver || !useSnapshot) return useProposals;

    // The control map has to come from the snapshot being filled, not from
    // whatever the last render memoised, or a run driven straight from `scan`
    // would find no controls and fill nothing.
    const map = new Map<string, FormControl>();
    for (const c of useSnapshot.controls) map.set(c.ref, c);

    const record = getRecord();
    const profile = loadLocal<ProfileStore>(PROFILE_KEY, emptyStore());
    const steps = plan(useMode, useProposals, map);
    if (!steps.length) return useProposals;

    setBusy("filling");
    setError("");
    const done = new Set<string>(filledRefs.current);
    const failures: string[] = [];

    try {
      for (const step of steps) {
        const value = valueForStep(step, record, profile.nodes);
        if (!value) continue;
        try {
          await runStep(run, step, value, useSnapshot.tabId);
          done.add(step.ref);
        } catch (e) {
          failures.push(`${step.name}: ${readable(e)}`);
        }
      }

      // The part that makes the counts honest.
      setBusy("checking");
      const back = (await run("browser/verify", {
        refs: [...done],
        ...(useSnapshot.tabId ? { tabId: useSnapshot.tabId } : {}),
      })) as { values?: Record<string, string | null> };
      filledRefs.current = done;
      const checked = applyVerification(useProposals, back?.values ?? {}, map, done).sort(byAttention);
      setProposals(checked);

      const profileNow = loadLocal<ProfileStore>(PROFILE_KEY, emptyStore());
      setOffers(offersFrom(checked, record, profileNow.nodes, (seed) => `${seed}-${Date.now()}`));

      if (failures.length) setError(failures.slice(0, 2).join(" · "));
      remember(useSnapshot, checked, useMode);
      return checked;
    } catch (e) {
      fail(e, "fill");
      return useProposals;
    } finally {
      setBusy("");
    }
    },
    [fail, handedOver, mode, proposals, run, snapshot],
  );

  /** Scan then fill, and answer with counts. What the agent tool calls. */
  const runFor = useCallback(
    async (wanted: FillMode, tabId?: string) => {
      setMode(wanted);
      const read = await scan(tabId);
      if (!read.snapshot || !read.proposals.length) {
        return {
          site: read.snapshot ? siteOf(read.snapshot.url) : "",
          step: "",
          answered: 0,
          checked: 0,
          failed: 0,
          waiting: 0,
          sensitive: [],
          unanswered: [],
          note: read.snapshot
            ? "There is no form on that page that Jarvis can fill."
            : "Jarvis could not read that page.",
        };
      }

      const after = wanted === "review"
        ? read.proposals
        : await fill({ mode: wanted, snapshot: read.snapshot, proposals: read.proposals });

      const counts = summarise(after);
      return {
        site: siteOf(read.snapshot.url),
        step: read.snapshot.step?.label ?? "",
        answered: counts.filled,
        checked: counts.verified,
        failed: counts.failed,
        waiting: counts.waiting + counts.conflicts,
        // Named so the chat can tell the owner WHICH boxes are theirs to type,
        // without any of them carrying a value.
        sensitive: after.filter((p) => p.status === "sensitive").map((p) => p.question).slice(0, 20),
        unanswered: after.filter((p) => p.status === "unknown").map((p) => p.question).slice(0, 25),
        note:
          wanted === "review"
            ? "Proposed, nothing typed yet. The owner approves them in the Form Assistant panel."
            : "Filled and checked on the page. Nothing was submitted.",
      };
    },
    [fill, scan],
  );

  const decide = useCallback((ref: string, decision: Decision, value?: string) => {
    setProposals((current) =>
      current.map((p) => {
        if (p.ref !== ref) return p;
        if (decision === "edited") {
          const typed = (value ?? "").trim();
          if (!typed) return p;
          return {
            ...p,
            decision: "edited" as const,
            value: typed,
            // An edited row's answer is the owner's, so it is theirs to own —
            // and that is what makes it offerable to the Profile afterwards.
            origin: { kind: "user", label: "You typed it in the panel", at: new Date().toISOString() },
            status: p.status === "unknown" || p.status === "conflict" ? "confirm" : p.status,
            verified: null,
          };
        }
        return { ...p, decision };
      }),
    );
  }, []);

  const approveAll = useCallback(() => {
    setProposals((current) =>
      current.map((p) =>
        p.decision || p.status === "unknown" || p.status === "sensitive" || !p.value
          ? p
          : { ...p, decision: "approved" as const },
      ),
    );
  }, []);

  const reveal = useCallback(
    async (ref: string) => {
      if (!snapshot) return;
      try {
        const control = controls.get(ref);
        await run("browser/click", { ref, name: control?.label ?? "a field", ...(snapshot.tabId ? { tabId: snapshot.tabId } : {}) });
      } catch (e) {
        fail(e, "show-box");
      }
    },
    [controls, fail, run, snapshot],
  );

  const keep = useCallback(
    (offerId: string, alsoProfile = false) => {
      const offer = offers.find((o) => o.id === offerId);
      if (!offer) return;

      if (offer.target.kind === "field" || offer.target.kind === "entry") {
        saveRecord(applyToRecord(getRecord(), offer));
      }
      if (offer.target.kind === "profile" || alsoProfile) {
        const draft = asDraft(offer);
        if (draft) {
          const store = loadLocal<ProfileStore>(PROFILE_KEY, emptyStore());
          const { store: next } = applyDrafts(store, [draft]);
          saveSynced(PROFILE_KEY, next);
        }
      }
      setOffers((current) => current.filter((o) => o.id !== offerId));
    },
    [offers],
  );

  const dismissOffer = useCallback((offerId: string) => {
    setOffers((current) => current.filter((o) => o.id !== offerId));
  }, []);

  const handOver = useCallback(() => {
    setHandedOver(true);
    setBusy("");
  }, []);

  const reset = useCallback(() => {
    setSnapshot(null);
    setProposals([]);
    setOffers([]);
    setSeen(null);
    setError("");
    setHandedOver(false);
    filledRefs.current = new Set();
  }, []);

  return {
    idle: snapshot === null,
    busy,
    error,
    snapshot,
    proposals,
    mode,
    site,
    seen,
    offers,
    handedOver,
    summary: proposals.length ? summarise(proposals) : EMPTY_SUMMARY,
    tabs,
    tabsBusy,
    board,
    boardData,
    scope,
    loadTabs,
    openPage,
    setScope: setScopeId,
    refreshBoard: () => setBoardTick((n) => n + 1),
    setMode,
    scan,
    fill,
    runFor,
    decide,
    approveAll,
    reveal,
    keep,
    dismissOffer,
    handOver,
    reset,
  };
}

/**
 * The Profiles board, read exactly as the Profiles page reads it.
 *
 * Including the seed fallback, which matters: Profiles seeds its examples the
 * first time it is opened, so a board read with an EMPTY fallback showed "you
 * have no profiles yet" on this page while the Profiles page showed five. Two
 * screens disagreeing about whether the owner has a business is worse than an
 * example card, which says `example` on its face and is never pre-picked.
 */
function readBoard(): ProfilesData {
  const got = loadLocal<ProfilesData | null>(BOARD_KEY, null);
  return got && got.version === 1 && got.nodes?.root ? got : seedProfiles();
}

function controlFrom(snap: FormSnapshot, ref: string): FormControl | null {
  return snap.controls.find((c) => c.ref === ref) ?? null;
}

/** One step, as a bridge call. The value is resolved by the caller, here. */
async function runStep(run: Run, step: FillStep, value: string, tabId: string): Promise<void> {
  const tab = tabId ? { tabId } : {};
  if (step.kind === "option") {
    await run("browser/set", { ref: step.ref, value, name: step.name, kind: step.shape, ...tab });
    return;
  }
  // Never with submit: pressing Enter is its own gated step, always.
  await run("browser/type", { ref: step.ref, value, name: step.name, ...tab });
}

/** Keep the mappings that worked, and log the run. Values never go in. */
function remember(snapshot: FormSnapshot, proposals: Proposal[], mode: FillMode): void {
  const counts = summarise(proposals);
  const log: RunLog = {
    at: new Date().toISOString(),
    url: snapshot.url,
    mode,
    filled: counts.filled,
    verified: counts.verified,
    failed: counts.failed,
    skipped: proposals.filter((p) => p.decision === "skipped").length,
    unanswered: proposals.filter((p) => p.status === "unknown").map((p) => p.question).slice(0, 40),
    corrections: proposals
      .filter((p) => p.decision === "rejected" || p.decision === "edited")
      .map((p) => ({ controlKey: p.controlKey, question: p.question, to: p.recordKey ?? null }))
      .slice(0, 40),
  };
  const store: FormsStore = readForms(loadLocal<unknown>(FORMS_KEY, null));
  const next = learnFromRun(store, siteOf(snapshot.url), snapshot.title, snapshot, proposals, log);
  saveSynced(FORMS_KEY, next);
}

function readable(e: unknown): string {
  const raw = e instanceof Error ? e.message : "";
  // The bridge answers "No open tab tab_3" when the page you picked has been
  // closed since you picked it. True, and useless: it names an id the owner
  // has never seen and says nothing about what to do. Caught here because the
  // picked page going away mid-job is the ordinary case, not a fault.
  if (/^No open tab\b/i.test(raw)) return "That page is not open any more. Press Check again and pick it from the list.";
  if (raw) return raw;
  return "That did not work. The page may have moved on.";
}

export { emptyForms };

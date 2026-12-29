"use client";

// ---------------------------------------------------------------------------
// The workspace, on a website that exists — a client site, or one of the hub's
// own apps opened for editing.
//
// This REPLACES Client Review's floating chat. Same data, same documents, same
// link secrets, same push notifications: nothing was copied or migrated, the
// project is read and written exactly where it already lived. What changed is
// that the conversation is a panel beside the site instead of a popup over it,
// and that everything the three apps used to show in four different places —
// the requests, the build narration, the files being changed, the versions —
// is four tabs of that one panel.
//
// It is also where "ship first" stops being a sentence in a brief: when a
// build reports the site live, the Studio says the after-live message into the
// SAME thread, which is what starts Software Factory and the deep security
// scan. Once, never early, and the thread itself is the record that it was
// sent — so a second device opening this page cannot send it again.
//
// But only on the full road. An edit takes the quick lane by default (see
// src/lib/website-studio/lane.ts): change it, typecheck, merge — and no
// Software Factory afterwards, which used to run after EVERY edit. The switch
// in the side panel puts an edit on the full road when it is really a feature.
// ---------------------------------------------------------------------------

import { MAX_PROMPT_CHARS } from "@/lib/new-jarvis/promptLimit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { admin, portal, ApiError } from "@/lib/client-review/client";
import { frameAddress } from "@/lib/client-review/frame";
import { approveAndStart, connectToPc, undoTo } from "@/lib/client-review/buildHere";
import { HUB_ORIGIN } from "@/lib/client-review/apps";
import { isShipWord, shipChange } from "@/lib/client-review/autoBuild";
import { reportCaught } from "@/lib/site-errors/client";
import { blockerAdvice, type Blocker } from "@/lib/client-review/liveBuild";
import type { EditPick } from "@/lib/mockup/edit";
import type { ClientProject, PortalView } from "@/lib/client-review/types";
import { BridgeError, call, probe, type BridgeHealth } from "@/lib/new-jarvis/bridge";
import { useChatModel } from "@/lib/new-jarvis/useChatModel";
import type { WorkSummary } from "@/lib/new-jarvis/harness/types";
import { canPaintEdit, needsLookPass } from "@/lib/website-studio/edits";
import { editChecklist, laneFor, laneOf, wantsFactory } from "@/lib/website-studio/lane";
import { shotFor, undoPlan } from "@/lib/website-studio/undo";
import { coerceIdeas, decide, foldIdeas, type EditIdea } from "@/lib/website-studio/ideas";
import { FACTORY_DONE, factoryBrief, type StageFacts } from "@/lib/website-studio/pipeline";
import { BuildFeed, useLiveBuild } from "../client-review/LiveBuild";
import { LookPass } from "../client-review/LookPass";
import type { PaintedLane } from "../mockup/MockupBakeOff";
import { ModelPicker } from "../new-jarvis/ModelPicker";
import { DEPTH_BLURB } from "@/lib/app-builder/depth";
import { DesignSlash } from "./DesignSlash";
import { EditChecklist } from "./EditChecklist";
import { JarvisChatDock } from "../jarvis-chat/JarvisChatDock";
import { EditIdeas } from "./EditIdeas";
import { ClientFolderPanel } from "./ClientFolder";
import { ShipPanel } from "./ShipPanel";
import { WorkShell, type StageDevice, type WorkTab } from "./WorkShell";
import "../client-review/client-review.css";

interface Props {
  token: string;
  owner: boolean;
  onBack: () => void;
  /** The library's data is stale once something lands here. */
  onChanged?: () => void;
  /** Which tab to open on. The library sends a client straight to the folder. */
  startTab?: string;
}

type Tab = "chat" | "look" | "changes" | "versions" | "client" | "ship";
/** The Commercial switches: off = the edit alone. */
type EditDepth = "off" | "commercial" | "commercial-2x";

/**
 * Is the shell stacked rather than side by side?
 *
 * The folder wants the canvas, which on a wide screen is the right-hand half.
 * On a phone there IS no right-hand half — the panel covers the whole screen
 * and the canvas is behind it — so "it is on the right" would be a dead end on
 * the device the owner checks a client from. Below the shell's own breakpoint
 * the folder is simply drawn in the panel instead.
 */
function useStacked(): boolean {
  const [stacked, setStacked] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 860px)");
    const read = () => setStacked(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  return stacked;
}

/** Where the PC serves a quick edit for the owner to look at before it is committed. */
const PREVIEW_PORT = 3290;

export function SiteWorkspace({ token, owner, onBack, onChanged, startTab }: Props) {
  const { model: harnessModel, setModel: setHarnessModel } = useChatModel();
  const [view, setView] = useState<PortalView | null>(null);
  const [project, setProject] = useState<ClientProject | null>(null);
  const [error, setError] = useState("");
  // Opening a client from My websites lands on their folder, because that is
  // what the owner means by a client. `?tab=client` does the same from an
  // address, so it can be bookmarked and linked to — and so the design check
  // can see it.
  const [tab, setTab] = useState<Tab>(() => {
    const wanted = startTab || (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("tab"));
    return wanted === "client" || wanted === "versions" || wanted === "changes" || wanted === "ship" || wanted === "look"
      ? (wanted as Tab)
      : "chat";
  });
  const stacked = useStacked();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");
  /** Set when the last attempt was stopped by something a press can fix. */
  const [blocker, setBlocker] = useState<Blocker | null>(null);
  const [work, setWork] = useState<WorkSummary | null>(null);
  /** The PC helper, as it is right now. Owner only — a client never builds. */
  const [health, setHealth] = useState<BridgeHealth | null>(null);
  const [diff, setDiff] = useState("");
  const alive = useRef(true);
  /** The site's frame, so its page can be photographed before and after an edit. */
  const frameRef = useRef<HTMLIFrameElement>(null);
  /** Bumped on every frame load; the after-picture waits for a fresh one. */
  const [frameLoads, setFrameLoads] = useState(0);
  const capturedFor = useRef("");
  const [undoing, setUndoing] = useState("");
  /** Ideas that go with the edit just sent: App Builder's accept-or-deny list, for an edit. */
  const [ideas, setIdeas] = useState<{ requestId: string; text: string; items: EditIdea[]; loading: boolean; note?: string } | null>(null);
  const [ideasBusy, setIdeasBusy] = useState(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const v = await portal.load(token);
      if (!alive.current) return;
      setView(v);
      setError("");
      if (owner) {
        // The owner's half: the repo, the batches, the build record. A client
        // never sees these, and the portal view never carries them.
        const { project } = await admin.byToken(token);
        if (alive.current) setProject(project);
      }
    } catch (e) {
      if (!alive.current) return;
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
    }
  }, [token, owner]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(), 15_000);
    return () => window.clearInterval(id);
  }, [load]);

  const current = view?.versions.find((v) => v.id === view.currentVersionId) ?? null;
  /**
   * The version an edit is written against.
   *
   * Not optional, and not left to the server to guess: `addRequest` and
   * `sendToJarvis` both resolve a version by id and refuse without one, which
   * is what made Send look like it did nothing at all.
   */
  const askVersionId = view?.currentVersionId ?? view?.versions.at(-1)?.id ?? null;
  const building = Boolean(view?.buildingVersionId);
  const live = useLiveBuild({
    token,
    active: building,
    onDone: () => {
      void load();
      onChanged?.();
    },
  });

  // ----- ship first: the after-live message ------------------------------------------
  //
  // The thread is the record, not a flag on this page: its turns are on the
  // PC, shared by every device, and a prompt carrying <after_live> is proof
  // the message was already sent. That is what makes "once" true when the
  // owner has this open on a laptop and a phone at the same time.
  const turns = live.build.view.turns;
  const factoryStarted = turns.some((t) => t.prompt.includes("<after_live>"));
  const factoryDone = turns.some((t) => FACTORY_DONE.test(t.text));
  const liveUrl = current?.siteUrl ?? "";
  const sentFactory = useRef(false);

  // A quick edit never gets the factory follow-up; the thread says which lane it is.
  const buildLane = laneOf(live.build.view);
  const factoryWanted = wantsFactory(live.build.view);

  useEffect(() => {
    if (!owner || !live.watching || !factoryWanted || factoryStarted || factoryDone || sentFactory.current) return;
    if (!liveUrl || live.finish.kind === "running") return;
    sentFactory.current = true;
    void live.build
      .say(factoryBrief({ name: view?.name ?? "The site", liveUrl, repo: project?.repo }))
      .catch(() => {
        sentFactory.current = false;
      });
  }, [owner, live.watching, live.finish.kind, live.build, factoryWanted, factoryStarted, factoryDone, liveUrl, view?.name, project?.repo]);

  // ----- Software Factory: off for an edit, one switch to put it on --------------------
  //
  // Remembered per website on this device. Off is the default because this
  // screen is where a live site is EDITED; a new website gets the factory from
  // its own first build, which is not started from here.
  const factoryKey = `website-studio:factory:${token}`;
  const [factory, setFactoryState] = useState(false);
  useEffect(() => {
    try {
      setFactoryState(window.localStorage.getItem(factoryKey) === "1");
    } catch {
      setFactoryState(false);
    }
  }, [factoryKey]);
  const setFactory = useCallback(
    (on: boolean) => {
      setFactoryState(on);
      try {
        window.localStorage.setItem(factoryKey, on ? "1" : "0");
      } catch {
        // Private window: the switch still works for this visit.
      }
    },
    [factoryKey],
  );

  // ----- Commercial / Commercial 2x: how far an edit goes ------------------------------
  //
  // Off by default, like the factory: an edit changes what it asks for. On, the
  // same build also brings the whole site up to that depth (the `commercial`
  // skill), which needs the full road — so the factory switch reads on with it.
  // Remembered per website on this device.
  const depthKey = `website-studio:depth:${token}`;
  const [depth, setDepthState] = useState<EditDepth>("off");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(depthKey);
      setDepthState(saved === "commercial" || saved === "commercial-2x" ? saved : "off");
    } catch {
      setDepthState("off");
    }
  }, [depthKey]);
  const setDepth = useCallback(
    (d: EditDepth) => {
      setDepthState(d);
      try {
        window.localStorage.setItem(depthKey, d);
      } catch {
        // Private window: the switch still works for this visit.
      }
    },
    [depthKey],
  );
  const fullRoad = factory || depth !== "off";

  // ----- is the harness there? --------------------------------------------------------
  //
  // Asked on open and kept fresh, rather than only discovered by a failed
  // build. The owner pressed Send and nothing visible happened; the honest
  // fix is to say the PC is unreachable BEFORE the press, every time.
  useEffect(() => {
    if (!owner) return;
    let alive = true;
    const read = () =>
      probe()
        .then((h) => alive && setHealth(h))
        .catch(() => alive && setHealth(null));
    void read();
    const id = window.setInterval(() => document.visibilityState === "visible" && void read(), 20_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [owner]);

  // ----- the files being changed ------------------------------------------------------
  const threadId = live.row?.threadId;
  useEffect(() => {
    if (tab !== "changes" || !threadId) return;
    let stop = false;
    const read = async () => {
      try {
        const d = await call<{ diff: string; truncated: boolean; work: WorkSummary }>("harness/diff", { id: threadId });
        if (stop) return;
        setWork(d.work);
        setDiff(d.diff);
      } catch {
        if (!stop) setWork(null);
      }
    };
    void read();
    const id = window.setInterval(() => document.visibilityState === "visible" && void read(), 6_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [tab, threadId]);

  // ----- asking for a change ----------------------------------------------------------
  //
  // Two steps, not one, because of the owner's standing rule (Nov 2026): an
  // edit to a page that exists is mocked up three ways on that page before
  // anything is built, and the pick is what starts the build. Send files the
  // request and opens the look pass; the pick runs the build. A site with no
  // address yet has nothing to mock up, so it builds the way it always did.

  /**
   * The page as it looks right now. The owner's hub apps are framed
   * same-origin, so the frame's own document can be drawn; a client's site on
   * another domain cannot be read, which just means no picture.
   */
  const captureFrame = useCallback(async (): Promise<string> => {
    const doc = frameRef.current?.contentDocument;
    if (!doc?.documentElement) return "";
    try {
      const html2canvas = (await import("html2canvas-pro")).default;
      const canvas = await html2canvas(doc.documentElement, {
        backgroundColor: "#0a0b0f",
        scale: 0.5,
        useCORS: true,
        logging: false,
        windowWidth: doc.documentElement.clientWidth,
        windowHeight: doc.documentElement.clientHeight,
      });
      return canvas.toDataURL("image/jpeg", 0.72);
    } catch {
      return "";
    }
  }, []);

  /** Approve what is waiting and start Claude Code on the PC. */
  const startBuild = useCallback(async () => {
    if (!view) return;
    // The before picture: what Versions shows beside Undo.
    const before = await captureFrame();
    const out = await approveAndStart(
      token,
      askVersionId ?? undefined,
      before || undefined,
      laneFor(fullRoad),
      depth === "off" ? undefined : depth,
    );
    setNote(out.message);
    setBlocker(out.blocker ?? null);
    if (out.state === "working") {
      // The chat panel shows the checklist while it works, so the owner stays
      // where they typed the edit.
      setTab("chat");
      await load();
      onChanged?.();
    }
  }, [view, token, askVersionId, load, onChanged, fullRoad, depth, captureFrame]);

  /**
   * A few ideas that belong with the edit just sent, fetched beside it — the
   * edit is already filed and the look pass is painting, so nothing waits.
   */
  const loadIdeas = useCallback(
    async (requestId: string, edit: string) => {
      setIdeas({ requestId, text: edit, items: [], loading: true });
      let items: EditIdea[] = [];
      let notice = "";
      try {
        const res = await fetch("/api/app-builder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "editIdeas", idea: edit, site: `${view?.name ?? "This website"} — ${liveUrl || "not deployed yet"}` }),
        });
        const json = (await res.json().catch(() => ({}))) as { ideas?: unknown; notice?: string };
        items = coerceIdeas(json.ideas);
        notice = json.notice ?? "";
      } catch {
        notice = "Couldn't reach the idea writer just now — your edit is unaffected.";
      }
      if (!alive.current) return;
      setIdeas((cur) => (cur?.requestId === requestId ? { ...cur, items, loading: false, note: notice || undefined } : cur));
    },
    [view?.name, liveUrl],
  );

  /** Add or skip one idea. Before the build starts, the request's wording is what changes. */
  const decideIdea = useCallback(
    async (id: string, choice: "accepted" | "denied") => {
      if (!ideas || !view) return;
      const items = decide(ideas.items, id, choice);
      setIdeas({ ...ideas, items });
      if (building) return; // too late for this pass: "Send as the next edit" carries them
      setIdeasBusy(true);
      try {
        await admin.act({ action: "review", id: view.projectId, requestId: ideas.requestId, adminText: foldIdeas(ideas.text, items) });
        void load();
      } catch (e) {
        setIdeas((cur) => (cur ? { ...cur, note: e instanceof Error ? e.message : "That didn't save." } : cur));
      } finally {
        setIdeasBusy(false);
      }
    },
    [ideas, view, building, load],
  );

  /**
   * None of the three mockups is right: the owner's note goes into the edit's
   * wording (their reword), so Claude rewrites the three from
   * it, and the build reads the same words.
   */
  const [revision, setRevision] = useState<{ id: number; change: string; after: string } | null>(null);
  /** The three mockups are up, waiting for a pick. */
  const lookPassOpen = needsLookPass({ liveUrl, building, requests: view?.requests ?? [] }, owner);
  const redoMockups = useCallback(
    async (note: string) => {
      if (!view) return;
      const waiting = view.requests.filter((r) => r.status === "sent" || r.status === "approved").at(-1);
      if (!waiting) return;
      const base = waiting.adminText || waiting.text;
      const next = `${base}\n${note}`;
      try {
        // The board rewrites the three on screen from this note (Claude on the
        // owner's plan first) once the request carries it.
        setRevision({ id: Date.now(), change: note, after: next });
        await admin.act({ action: "review", id: view.projectId, requestId: waiting.id, adminText: next });
        // Accepted ideas are folded on top of the edit's words: keep the note in them.
        setIdeas((cur) => (cur?.requestId === waiting.id ? { ...cur, text: `${cur.text}\n${note}` } : cur));
        await load();
      } catch (e) {
        setNote(e instanceof Error ? e.message : "That note didn't save.");
      }
    },
    [view, load],
  );

  /** The build already started: the accepted ideas go in as one more edit. */
  const sendIdeasLate = useCallback(async () => {
    if (!ideas || !askVersionId) return;
    const yes = ideas.items.filter((i) => i.status === "accepted");
    if (!yes.length) return;
    setIdeasBusy(true);
    try {
      const body = [`Following "${ideas.text.slice(0, 120)}":`, ...yes.map((i) => `- ${i.title}: ${i.detail}`)].join("\n");
      await portal.act(token, { action: "add", versionId: askVersionId, text: body });
      setView(await portal.act(token, { action: "send", versionId: askVersionId }));
      setIdeas(null);
      setNote("Filed as the next edit. Build it when this one lands.");
    } catch (e) {
      setIdeas((cur) => (cur ? { ...cur, note: e instanceof Error ? e.message : "That didn't go through." } : cur));
    } finally {
      setIdeasBusy(false);
    }
  }, [ideas, askVersionId, token]);

  // ----- Ship it: the PC helper puts the change live ---------------------------------
  const [shipping, setShipping] = useState(false);
  const [shipError, setShipError] = useState("");
  const shipIt = useCallback(
    async (sure = false) => {
      const id = live.row?.threadId;
      if (!id) return;
      setShipping(true);
      setShipError("");
      try {
        await shipChange({
          threadId: id,
          name: view?.name ?? "",
          what: live.finish.kind === "review" ? live.finish.what : "",
          url: project?.appPath ? `${HUB_ORIGIN}${project.appPath}` : liveUrl,
          sure,
        });
        setNote("");
        live.build.refresh();
      } catch (e) {
        reportCaught(e, "website-studio/ship");
        setShipError(e instanceof Error ? e.message : "Your PC didn't answer.");
      } finally {
        setShipping(false);
      }
    },
    [live.row?.threadId, live.finish, live.build, view?.name, project?.appPath, liveUrl],
  );

  const send = useCallback(async () => {
    const body = text.trim();
    if (!body || sending || !view) return;
    setSending(true);
    setNote("");
    setBlocker(null);
    // While a build runs, the owner is talking to the agent doing it: "stop",
    // "don't commit", "make it darker" go straight into that thread.
    if (owner && building && live.watching) {
      if (live.finish.kind === "review" && isShipWord(body)) {
        setText("");
        setSending(false);
        await shipIt();
        return;
      }
      try {
        await live.build.say(body);
        setText("");
        setNote(
          live.finish.kind === "review"
            ? "Sent — Claude is changing it. The preview updates when it's done."
            : "Sent to Claude — it reads it at its next step.",
        );
      } catch (e) {
        setNote(e instanceof Error ? e.message : String(e));
      } finally {
        setSending(false);
      }
      return;
    }
    // On the mockups, waiting for a pick: the message is a note on THEM —
    // "deeper purple", "the bold one but keep the logo" — not a new edit.
    if (owner && tab === "look" && lookPassOpen && !building) {
      try {
        await redoMockups(body);
        setText("");
        setNote("Claude is rewriting the three mockups from that.");
      } finally {
        setSending(false);
      }
      return;
    }
    if (!askVersionId) {
      setNote("There is no version to ask against yet — the first one has to be built first.");
      setSending(false);
      return;
    }
    try {
      await portal.act(token, { action: "add", versionId: askVersionId, text: body });
      const sentView = await portal.act(token, { action: "send", versionId: askVersionId });
      setView(sentView);
      setText("");
      if (owner) {
        const filed = sentView.requests.filter((r) => r.text === body).at(-1);
        if (filed) void loadIdeas(filed.id, body);
      }
      if (!owner) {
        setNote("Sent. Jarvis has it — you'll hear when it's approved and when the new version is ready.");
        return;
      }
      if (canPaintEdit({ liveUrl, building }, owner)) {
        setTab("look");
        setNote("Claude is mocking up three readings of that edit on the page. Pick one and the build starts.");
        return;
      }
      await startBuild();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }, [text, sending, view, token, owner, liveUrl, building, askVersionId, startBuild, loadIdeas, live.watching, live.build, live.finish.kind, tab, lookPassOpen, redoMockups, shipIt]);

  /** Anything that runs a build from a press: one place for busy and the note. */
  const run = useCallback(
    async (job: () => Promise<void>) => {
      if (sending) return;
      setSending(true);
      setNote("");
      setBlocker(null);
      try {
        await job();
      } catch (e) {
        setNote(e instanceof Error ? e.message : String(e));
      } finally {
        setSending(false);
      }
    },
    [sending],
  );

  /** The look pass picked one: save it on the project, then build that. */
  const pickLook = useCallback(
    (skill: string, pick?: EditPick) =>
      run(async () => {
        setView(await portal.act(token, { action: "look", skill, ...(pick ? { edit: pick } : {}) }));
        await startBuild();
      }),
    [run, token, startBuild],
  );

  /** Owner only: keep the three mockups on the project so the client sees them too. */
  const saveMockups = useCallback(
    async (edit: string, lanes: PaintedLane[]) => {
      try {
        setView(await portal.act(token, { action: "mockups", edit, lanes }));
      } catch {
        // A nicety for the client's link. A build never waits on it.
      }
    },
    [token],
  );

  // Once a version has landed and the frame has reloaded on it, keep what it
  // actually looks like — the picture Versions shows for it from then on.
  useEffect(() => {
    if (!owner || building || !current?.siteUrl || current.image || !view?.projectId || !frameLoads) return;
    if (capturedFor.current === current.id) return;
    const versionId = current.id;
    const projectId = view.projectId;
    const t = window.setTimeout(async () => {
      capturedFor.current = versionId;
      const image = await captureFrame();
      if (!image) return;
      await admin.act({ action: "image", id: projectId, versionId, image }).catch(() => null);
      void load();
    }, 4000);
    return () => window.clearTimeout(t);
  }, [owner, building, current?.id, current?.image, current?.siteUrl, view?.projectId, frameLoads, captureFrame, load]);

  /** Back to an earlier version: its code back on main, and on the client's link. */
  const undoVersion = useCallback(
    async (versionId: string) => {
      if (!project) return;
      const plan = undoPlan(project.versions, versionId);
      if (!plan) return;
      if (plan.blocked) {
        setNote(plan.blocked);
        return;
      }
      if (!window.confirm(plan.says)) return;
      setUndoing(versionId);
      setNote("");
      try {
        const out = await undoTo(project, versionId);
        setNote(out.message);
        await load();
        onChanged?.();
      } finally {
        setUndoing("");
      }
    },
    [project, load, onChanged],
  );

  const markReady = useCallback(
    async (versionId: string, siteUrl: string) => {
      if (!view) return;
      try {
        await admin.act({ action: "ready", id: view.projectId, versionId, siteUrl });
        await load();
        onChanged?.();
      } catch (e) {
        setNote(e instanceof Error ? e.message : String(e));
      }
    },
    [view, load, onChanged],
  );

  const facts: StageFacts = useMemo(
    () => ({
      understood: true,
      planned: true,
      lookPicked: Boolean(view?.look ?? view?.designSkill),
      flowsApproved: Boolean(view?.look),
      buildStarted: building || (view?.versions.length ?? 0) > 0,
      live: Boolean(liveUrl),
      factoryStarted,
      factoryDone,
      idle: !building,
    }),
    [view, building, liveUrl, factoryStarted, factoryDone],
  );

  /** What the owner watches while Claude works: its own task list, or the lane's steps. */
  const checklist = useMemo(
    () =>
      live.watching
        ? editChecklist(live.build.view, buildLane, {
            live: live.finish.kind === "publish" && !building,
            running: building && live.finish.kind === "running",
          })
        : [],
    [live.watching, live.build.view, live.finish.kind, buildLane, building],
  );
  const checklistTitle = buildLane === "quick" ? "Quick edit" : "Full build";
  const buildingVersion = view?.versions.find((v) => v.id === view.buildingVersionId);
  const buildingNumber = buildingVersion?.number ?? "";
  const buildingSince = buildingVersion?.createdAt ?? "";

  // ----- review before commit: the change, running on the PC ------------------------
  //
  // A quick edit stops on `READY:` with nothing committed. The PC serves that
  // worktree (`harness/preview`, a dev server of the build's own folder) and
  // the canvas shows it beside the chat at once — seconds after the change is
  // made, instead of minutes after a deploy. Ship it hands the folder to the PC
  // helper, which commits, merges and waits for the site; anything typed
  // instead is more to change.
  const reviewing = owner && building && live.finish.kind === "review";
  const [preview, setPreview] = useState<{ threadId: string; url: string; error?: string } | null>(null);
  const appPath = project?.appPath ?? "";
  useEffect(() => {
    if (!reviewing || !threadId || preview?.threadId === threadId) return;
    let cancelled = false;
    void (async () => {
      for (let i = 0; i < 4; i++) {
        try {
          const res = await call<{ url: string }>("harness/preview", { id: threadId, port: PREVIEW_PORT + i });
          if (!cancelled) setPreview({ threadId, url: `${res.url}${appPath}` });
          return;
        } catch (e) {
          // The port is taken by something else: the next one along.
          if (e instanceof BridgeError && e.status === 409 && i < 3) continue;
          if (!cancelled) setPreview({ threadId, url: "", error: e instanceof Error ? e.message : "it didn't answer" });
          return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reviewing, threadId, preview?.threadId, appPath]);

  // Once it is live (or thrown away) the PC's preview server is let go.
  useEffect(() => {
    if (!preview || building) return;
    void call("harness/preview/stop", { id: preview.threadId }).catch(() => {});
    setPreview(null);
  }, [building, preview]);

  // The helper stops the preview to publish, so its frame goes with it.
  const shipped = live.build.summary?.publish ?? null;
  const goingLive = shipped?.state === "working";
  useEffect(() => {
    if (goingLive) setPreview(null);
  }, [goingLive]);
  // Merged, but nothing proved the site updated: said, not swallowed.
  useEffect(() => {
    if (shipped?.state === "merged" && shipped.why) setNote(shipped.why);
  }, [shipped?.state, shipped?.why]);

  const throwAway = useCallback(async () => {
    if (!window.confirm("Throw this change away? Your live site stays as it is.")) return;
    if (preview) await call("harness/preview/stop", { id: preview.threadId }).catch(() => {});
    setPreview(null);
    await live.stop();
    setNote("Thrown away. Your request is back to waiting — Send to try again.");
  }, [live, preview]);

  /** Answering, and holding a token this browser has. */
  const pcReady = Boolean(health?.up && health?.paired);
  const waiting = view?.pending ?? 0;
  const changed = work?.files.length ?? 0;
  const canPaint = needsLookPass({ liveUrl, building, requests: view?.requests ?? [] }, owner);
  const tabs: WorkTab[] = [
    { id: "chat", label: "Chat", count: waiting },
    ...(canPaint ? [{ id: "look", label: "Look" }] : []),
    ...(owner ? [{ id: "changes", label: "Changes", count: changed }] : []),
    { id: "versions", label: "Versions", count: view?.versions.length ?? 0 },
    // The client's own folder, and the place their site is delivered FROM.
    // Owner only: it holds their contacts and the access they handed over, and
    // `portalView` never copies it into what their link can read.
    ...(owner && project ? [{ id: "client", label: "Client" }] : []),
    ...(owner && project ? [{ id: "ship", label: "Ship" }] : []),
  ];

  if (error && !view) {
    return (
      <div className="ws-center">
        <div className="ws-empty">
          <h2>Couldn&apos;t open this website</h2>
          <p>{error}</p>
          <button className="ws-btn" onClick={onBack}>
            All websites
          </button>
        </div>
      </div>
    );
  }

  return (
    <WorkShell
      title={view?.name ?? "Opening…"}
      subtitle={view?.clientName ? `for ${view.clientName}` : current?.number}
      url={liveUrl}
      onBack={onBack}
      tabs={tabs}
      tab={tab}
      onTab={(t) => setTab(t as Tab)}
      banner={
        building ? (
          <span className="ws-banner-live">
            <span className="ws-pip" aria-hidden /> Building {view?.versions.find((v) => v.id === view.buildingVersionId)?.number ?? "the next version"} — the
            preview updates itself when it lands.
          </span>
        ) : null
      }
      stage={(device: StageDevice) =>
        tab === "client" && owner ? (
          // The desk takes the canvas rather than the 300px panel, at every
          // width: drawers, a rail and the agent do not fit beside the chat,
          // and stacked it must be the FIRST thing — under a phone's preview
          // iframe it was a white page to scroll past before the client's own
          // folder appeared.
          // It is NOT waiting on `project`: a bookmarked `?tab=client` link
          // would stare at an empty stage for the second that fetch takes, and
          // the folder's own routes take the share token in place of the id.
          <ClientFolderPanel
            id={project?.id ?? token}
            siteName={project?.name ?? "This client"}
            clientName={project?.clientName}
            onOpenChat={() => setTab("chat")}
          />
        ) : tab === "look" && view && canPaint ? (
          <div className="ws-canvas-pad">
            <LookPass
              view={view}
              busy={sending ? "look" : ""}
              onPick={pickLook}
              onSaveMockups={saveMockups}
              onRedo={owner ? redoMockups : undefined}
              revision={revision}
            />
          </div>
        ) : preview?.url && building ? (
          // The change, running on the PC — not live, nothing committed.
          <div className="ws-preview-wrap">
            <span className="ws-preview-tag">
              <span className="ws-pip" aria-hidden /> Your change, running on your PC — not live yet
            </span>
            <iframe
              key={preview.url}
              className="ws-site"
              src={preview.url}
              title={`${view?.name ?? "The website"} — preview of the change`}
              sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
              style={device === "phone" ? { width: 390 } : undefined}
            />
          </div>
        ) : liveUrl ? (
          <iframe
            ref={frameRef}
            onLoad={() => setFrameLoads((n) => n + 1)}
            className="ws-site"
            src={frameAddress(liveUrl)}
            title={view?.name ?? "The website"}
            sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
            style={device === "phone" ? { width: 390 } : undefined}
          />
        ) : (
          <div className="ws-center">
            <div className="ws-empty">
              <h2>{building ? "It's being built" : "No address yet"}</h2>
              <p>
                {building
                  ? "The first version appears here the moment the build reports its address."
                  : "Nothing has been deployed for this one yet. The Build tab shows where it is."}
              </p>
            </div>
          </div>
        )
      }
      panel={
        tab === "chat" || tab === "look" ? (
          <div className="cr-list ws-chat">
            {(view?.notices ?? []).map((n) => (
              <article key={n.id} className="ws-msg notice">
                <b>{n.title}</b>
                <p>{n.body}</p>
              </article>
            ))}
            {(view?.requests ?? []).length === 0 && (view?.notices ?? []).length === 0 && (
              <p className="ws-hint">
                Say what should change about this page and it is built from here. The site stays on the right the whole time.
              </p>
            )}
            {(view?.requests ?? []).map((r) => (
              <article key={r.id} className={`ws-msg req ${r.status}`}>
                <p>{r.adminText || r.text}</p>
                <footer>
                  <span className={`ws-dot state-${r.status}`} aria-hidden />
                  {r.status}
                  {r.adminText && r.adminText !== r.text && <em>· reworded</em>}
                </footer>
                {r.adminNote && <p className="ws-msg-note">{r.adminNote}</p>}
              </article>
            ))}
            {owner && ideas && (
              <EditIdeas
                items={ideas.items}
                loading={ideas.loading}
                late={building}
                note={ideas.note}
                busy={ideasBusy}
                onDecide={(id, choice) => void decideIdea(id, choice)}
                onSendLate={() => void sendIdeasLate()}
              />
            )}
            {/* The build lives in the chat, not on a tab of its own (owner,
                15 Nov 2026): the checklist, then the one live line —
                "Writing the code · …", "Deep diving for 40s …" — and, when a
                quick edit stops before committing, the review card. */}
            {owner && building && checklist.length > 0 && <EditChecklist items={checklist} title={checklistTitle} compact />}
            {/* The owner's own Jarvis, in the WEBSITE lane — where pushing to
                GitHub, deploying and touching the database are in-lane rather
                than a question. This list is edit REQUESTS, not a chat with a
                brain, so the dock adds a door rather than a second chat.
                Owner only: a client never sees it (portalView strips the rest
                of the owner's half too). */}
            {owner && <JarvisChatDock purpose="website" accent="#7bd88f" queueFolder="app:website-studio" />}
            {owner && reviewing && (
              <section className="ws-review" aria-labelledby="ws-review-h">
                <h3 id="ws-review-h">
                  {!shipped ? "Ready for you to look" : shipped.state === "held" ? "One thing before it goes live" : "It didn't go live"}
                </h3>
                {live.finish.kind === "review" && live.finish.what && <p>{live.finish.what}</p>}
                {shipped?.why && <p role="alert">{shipped.why}</p>}
                {shipError && <p role="alert">{shipError}</p>}
                <p className="ws-hint">
                  {preview?.error
                    ? `The preview didn't start: ${preview.error}`
                    : preview?.url
                      ? "That's the change running on your PC, beside this chat. It isn't on your live site."
                      : "Starting a preview of the change on your PC…"}
                </p>
                <div className="ws-review-acts">
                  <button className="ws-btn small" disabled={shipping} onClick={() => void shipIt(shipped?.state === "held")}>
                    {shipping ? "Shipping…" : shipped?.state === "held" ? "Ship it anyway" : shipped ? "Try again" : "Ship it"}
                  </button>
                  {/* Once it has a pull request, part of it is on GitHub: throwing it away here would not be true. */}
                  {shipped?.pr ? (
                    <a className="ws-btn ghost small" href={shipped.pr} target="_blank" rel="noreferrer">
                      See it on GitHub
                    </a>
                  ) : (
                    <button className="ws-btn ghost small" disabled={live.stopping} onClick={() => void throwAway()}>
                      {live.stopping ? "Throwing away…" : "Throw it away"}
                    </button>
                  )}
                </div>
                <p className="ws-hint">Or type what else to change below — it adjusts the same change and shows you again.</p>
              </section>
            )}
            {building ? (
              <ul className="ws-feed">
                <BuildFeed live={live} number={buildingNumber} since={buildingSince} owner={owner} />
              </ul>
            ) : (
              owner &&
              health &&
              !pcReady && <p className="ws-note warn">{health.problem || "Your PC isn't connected, so a build can't start from here."}</p>
            )}
          </div>
        ) : tab === "changes" ? (
          <div className="cr-list ws-changes">
            {work?.files.length ? (
              <>
                <p className="ws-hint">
                  {work.files.length} file{work.files.length === 1 ? "" : "s"} · +{work.added} −{work.removed}
                </p>
                <ul className="ws-files">
                  {work.files.map((f) => (
                    <li key={f.file}>
                      <span className={`ws-file-state s-${f.state.trim().toLowerCase().replace(/[^a-z]/g, "") || "m"}`}>{f.state.trim() || "M"}</span>
                      <code>{f.file}</code>
                    </li>
                  ))}
                </ul>
                {diff && <pre className="ws-diff">{diff.slice(0, 20000)}</pre>}
              </>
            ) : (
              <p className="ws-hint">{threadId ? "Nothing changed yet in this build." : "No build is running, so there is nothing being changed."}</p>
            )}
          </div>
        ) : tab === "client" && owner ? (
          <div className="ws-hintbox">
            <p className="ws-hint">
              {project?.clientName ? `${project.clientName}'s desk` : "This client's desk"} is open on the right: a drawer for everything you know about them,
              the eight steps between their site existing and it being live, and Jarvis beside both.
            </p>
            <p className="ws-hint">
              Open a drawer to go into it — the breadcrumb at the top walks back out. Typing in a row saves it as you leave the row.
            </p>
          </div>
        ) : tab === "ship" && owner && project ? (
          <ShipPanel project={project} liveUrl={liveUrl} onChanged={() => void load()} onDeleted={() => {
            onChanged?.();
            onBack();
          }} />
        ) : (
          <div className="cr-list ws-versions">
            <p className="ws-hint">
              Each version as it looked when it landed.{owner ? " Undo puts that one back — its code on main and on your client's link." : ""}
            </p>
            {owner && note && <p className="ws-notice">{note}</p>}
            {(view?.versions ?? [])
              .slice()
              .reverse()
              .map((v) => {
                const shot = shotFor(view?.versions ?? [], v);
                const showing = v.id === view?.currentVersionId;
                return (
                  <article key={v.id} className={`ws-ver ${v.status}${showing ? " showing" : ""}`}>
                    {shot ? (
                      <img className="ws-ver-shot" src={shot} alt={`${v.number} as it looked`} loading="lazy" />
                    ) : (
                      <div className="ws-ver-shot blank" aria-hidden>
                        No picture yet
                      </div>
                    )}
                    <header>
                      <b>{v.number}</b>
                      <span className={`ws-dot state-${v.status}`} aria-hidden />
                      {showing ? "showing now" : v.status}
                    </header>
                    {v.summary && <p>{v.summary}</p>}
                    {v.siteUrl ? (
                      <a href={v.siteUrl} target="_blank" rel="noopener noreferrer">
                        {v.siteUrl}
                      </a>
                    ) : owner && v.status === "building" && live.finish.kind === "publish" ? (
                      <button className="ws-btn small" onClick={() => void markReady(v.id, live.finish.kind === "publish" ? live.finish.url : "")}>
                        Mark ready for the client
                      </button>
                    ) : null}
                    {owner && !showing && v.siteUrl && v.status !== "building" && (
                      <button className="ws-btn ghost small ws-undo" disabled={Boolean(undoing) || building} onClick={() => void undoVersion(v.id)}>
                        {undoing === v.id ? "Going back…" : `Undo to ${v.number}`}
                      </button>
                    )}
                  </article>
                );
              })}
          </div>
        )
      }
      panelFoot={
        tab === "chat" || tab === "look" ? (
          <div className="ws-compose">
            <div className="ws-compose-box">
              {/* `/` lists the owner's website design skills — the design
                  roster, nothing else — and writes the one picked into the edit
                  as a sentence the build agent acts on. */}
              {owner && <DesignSlash text={text} onText={setText} />}
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={2}
                maxLength={MAX_PROMPT_CHARS}
                placeholder={
                  owner && building && live.watching
                    ? live.finish.kind === "review"
                      ? "Tell Claude what else to change — or press Ship it"
                      : "Tell Claude something while it works — “stop”, “don't commit”, “make it darker”"
                    : owner && tab === "look" && lookPassOpen
                      ? "Not quite? Tell Claude what to change in the mockups — all three are rewritten"
                      : owner
                      ? "What should change? Press / for a skill. Sending paints it three ways first."
                      : "What would you like changed?"
                }
                aria-label="Ask for a change"
                disabled={sending}
              />
            </div>
            {owner && (
              <div className="ws-compose-tools">
                {/* The model that builds the edit, where the edit is typed. */}
                <ModelPicker value={harnessModel} onChange={setHarnessModel} up />
                <label
                  className="ws-factory"
                  title={
                    depth !== "off"
                      ? "On while Commercial is on: building the commercial layers takes the full road."
                      : "Off: a quick edit — change, typecheck, merge, live in minutes. On: the full road, then Software Factory deepens the backend after it is live."
                  }
                >
                  <input type="checkbox" checked={fullRoad} disabled={depth !== "off"} onChange={(e) => setFactory(e.target.checked)} />
                  Software Factory <em>{depth !== "off" ? "· on with Commercial" : factory ? "· full build" : "· off for edits"}</em>
                </label>
              </div>
            )}
            {owner && (
              <div className="ws-compose-depth" role="group" aria-label="How far this edit goes">
                <label className="ws-factory" title={DEPTH_BLURB.commercial}>
                  <input type="checkbox" checked={depth !== "off"} onChange={(e) => setDepth(e.target.checked ? "commercial" : "off")} />
                  Commercial <em>{depth !== "off" ? "· logins, profiles, admin, legal — stays free" : "· off"}</em>
                </label>
                <label className="ws-factory" title={DEPTH_BLURB["commercial-2x"]} aria-disabled={depth === "off"}>
                  <input
                    type="checkbox"
                    checked={depth === "commercial-2x"}
                    disabled={depth === "off"}
                    onChange={(e) => setDepth(e.target.checked ? "commercial-2x" : "commercial")}
                  />
                  Commercial 2x <em>{depth === "commercial-2x" ? "· pricing, paywalls, critic to 9/10" : depth === "off" ? "· needs Commercial" : "· off"}</em>
                </label>
              </div>
            )}
            <div className="ws-compose-bar">
              {note ? (
                <span className={`ws-note${blocker ? " warn" : ""}`}>{note}</span>
              ) : (
                <span className="ws-note faint">{owner ? "Send, pick a look, and it builds" : "Jarvis reviews it first"}</span>
              )}
              <button className="ws-btn small" onClick={() => void send()} disabled={sending || !text.trim()}>
                {sending
                  ? "Sending…"
                  : owner && building && live.watching
                    ? "Send to Claude"
                    : owner && tab === "look" && lookPassOpen
                      ? "Redo mockups"
                      : "Send"}
              </button>
            </div>
            {/* Said before the press, not only after a failed one. */}
            {owner && health && !pcReady && !note && (
              <p className="ws-note warn">{health.problem || "Your PC isn't connected, so a build can't start from here yet."}</p>
            )}
            {/* Named by the blocker the attempt actually came back with, or by
                the helper being unreachable: a press that can fix it is
                offered, and one that cannot is not pretended. */}
            {owner && (blocker ? blockerAdvice(blocker).canConnect : Boolean(health) && !pcReady) && (
              <button
                className="ws-btn ghost small"
                onClick={() =>
                  void connectToPc().then((still) => {
                    setBlocker(still);
                    setNote(still ? blockerAdvice(still).text : "Connected to your PC. Press Send again.");
                  })
                }
              >
                Connect to my PC
              </button>
            )}
            {owner && canPaint && (
              <button
                className="ws-btn ghost small"
                disabled={sending}
                onClick={() => void run(() => startBuild())}
              >
                Skip the mockups and build it as asked
              </button>
            )}
          </div>
        ) : null
      }
    />
  );
}

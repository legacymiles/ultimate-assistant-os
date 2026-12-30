"use client";

// ---------------------------------------------------------------------------
// New Jarvis — the shell.
//
// Three columns that never change: the rail, the centre, and the right-hand
// column carrying voice and this machine's capabilities. What swaps is only
// the middle, and only between the console and a tab the owner went to; the
// command line stays above all of it, so asking for something is never
// somewhere you have to navigate to.
//
// The existing tabs are MOUNTED, not rebuilt. They read the same stores as
// /apps/jarvis — same keys, same Supabase rows — so the owner's folders,
// photos, lists, calendar, memory and Record are the same data seen through a
// different frame, and nothing here can migrate, copy or lose any of it.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import "./new-jarvis.css";
import "./new-jarvis-shell.css";
import "./deck.css";
import "./new-jarvis-hud.css";
import { HudField, Reactor } from "./HudField";
import { WorldField } from "./WorldField";

import { StatusDock } from "./StatusDock";
import { ChatVoiceButton } from "../voice/ChatVoiceButton";
import { QueueBoard } from "./QueueBoard";
import { openConnections } from "./Connections";
import { GoalCheck } from "./GoalCheck";
import { AppBuilderSheet, type BuilderView } from "./AppBuilderSheet";
import { CastingHost } from "../jarvis/video-swap/CastingHost";
import { castingRead } from "@/lib/studio/video-swap/chatRead";
import { benchBuild } from "@/lib/new-jarvis/bench";
import { ScreenScan } from "./ScreenScan";
import { FormAssistant } from "./FormAssistant";
import { FormsTab } from "./FormsTab";
import { useFormAssistant } from "@/lib/new-jarvis/forms/useFormAssistant";
import { routeForFix, type ErrorFix } from "@/lib/new-jarvis/errorFix";
import { PcConnect } from "./PcConnect";
import { TOPIC_LABEL, topicOf } from "@/lib/new-jarvis/felix";
import { useQueue } from "@/lib/new-jarvis/useQueue";

import { useBridge } from "@/lib/new-jarvis/useBridge";
import { takePendingVoiceAsk, useHubVoice, useVoiceTarget } from "../voice/VoiceProvider";
import { runBlock, type WireMessage } from "@/lib/new-jarvis/runner";
import {
  DEFAULT_TRUST,
  readAllowed,
  readTrust,
  writeAllowed,
  writeTrust,
  type Trust,
} from "@/lib/new-jarvis/trust";
import { MAX_LIVE_BLOCKS, newBlock, type Block, type Gate, type Mode } from "@/lib/new-jarvis/types";
import { BLOCKS_KEY, revive, slim } from "@/lib/new-jarvis/persist";
import { adoptLegacy, newThreadId, reviveThreads, THREADS_KEY, titleFrom, type Thread } from "@/lib/new-jarvis/threads";
import { ChatView } from "./ChatView";

// The owner's existing surfaces, mounted whole.
import { Recall } from "../recall/Recall";
import { ListsBoard } from "../recall/lists/ListsBoard";
import { CalendarTab } from "../jarvis/CalendarTab";
import { JarvisBar } from "../recall/JarvisBar";
import { StudioRoot } from "../jarvis/StudioRoot";
import { InboxTab } from "../jarvis/InboxTab";
import { Websites } from "../websites/Websites";
import { SkillsLibrary } from "../skills/SkillsLibrary";
import { SyncStatusPanel } from "../jarvis/SyncStatusPanel";
import { PasswordVault } from "./PasswordVault";
import { Telephony } from "./Telephony";
import { HarnessConsole } from "./HarnessConsole";
import { harnessFromHash } from "@/lib/new-jarvis/harness/link";
import { ArmoryTab } from "./ArmoryTab";
import { ToolboxHome } from "./ToolboxHome";
import { gapsForAudit, readAll } from "@/lib/armory/catalog";
import { ReflexStrip } from "./ReflexStrip";
import { reflex as runReflex, savedACall } from "@/lib/new-jarvis/reflex";
import { PluginsTab } from "../jarvis/PluginsTab";
import { RouterTab } from "../jarvis/router/RouterTab";
import { SettingsTab } from "../jarvis/SettingsTab";
import { SelfImprovingApp } from "../self-improving/SelfImprovingApp";

// The Dashboard, which now carries Memory, the Profile and the self-audit as
// panels rather than as three more entries in the rail.
import { DashboardPanel } from "./DashboardPanel";
// `Onboarding` is the old stepped wizard. It is no longer how anybody is
// greeted — the interview is — but it still holds the keys, brain and device
// steps, reachable from Settings. Deleting it would take the API-key UI with it.
import { Onboarding, resumeStep, type OnboardingBridge, type OnboardingStep } from "./Onboarding";
import { InterviewPopup } from "../interview/InterviewPopup";
import { loadInterview } from "@/lib/interview/store";
import { getOnboarding, useOnboarding } from "@/lib/new-jarvis/onboarding";
import { useSetup } from "@/lib/new-jarvis/useSetup";
import { useCameraWatch } from "@/lib/new-jarvis/useCameraWatch";
import { readChecklistPrompt, useJarvisProfile } from "@/lib/jarvis-profile/useJarvisProfile";
import { IphoneGuide } from "./IphoneGuide";
import { BirthdaysSheet } from "../birthdays/BirthdaysSheet";
import { addBirthday, deleteBirthday, getBirthdays, useBirthdays } from "@/lib/birthdays/store";
import { birthdayDigest, birthdayEvents, formatBirthday, possessive } from "@/lib/birthdays/engine";
import { identityDigest } from "@/lib/identity/registry";
import { identityCardsNow, profileNodesNow } from "@/lib/identity/sync";
import { loadFocus, saveFocus, type Focus } from "@/lib/capture/focus";
import { liveState } from "@/lib/capture/live";
import { styleDigest } from "@/lib/profiles/style";
import { CHAT_MODEL_KEY, isLocal, isSubscription } from "@/lib/new-jarvis/chatModels";
import { CHAT_MODEL_EVENT, announceChatModel } from "@/lib/new-jarvis/useChatModel";
import { plainSiteError } from "@/lib/new-jarvis/plainErrors";
import { askBrain, localBrain, type BrainReply, type RungRunner } from "@/lib/jarvis-brain";
import { BridgeError, knownFolder, planBrainReady, planBrainWhy } from "@/lib/new-jarvis/bridge";
import { reportCaught } from "@/lib/site-errors/client";
import { MAX_CHAT_MEDIA, buildUserContent, prepareMedia, type ChatMedia } from "@/lib/new-jarvis/chatMedia";
import { noteLaunch } from "@/lib/new-jarvis/launcher";
import { useVault } from "@/lib/new-jarvis/useVault";
import { noteOpened, useImprove } from "@/lib/new-jarvis/useImprove";
import { ASK_EVENT, askJarvis, parseAsk } from "@/lib/new-jarvis/askEvent";
import { isOffLane, purposeById, type PurposeId } from "@/lib/jarvis-chat/purposes";
import { clearChat, publishChat } from "@/lib/new-jarvis/liveChat";
import { useUpdates } from "@/lib/jarvis/useUpdates";
import { toCalEvent } from "@/lib/jarvis/useDashboardCalendar";
import type { CalendarEvent } from "@/lib/recall/calendar/types";

import { loadLocal, saveLocal, saveSynced } from "@/lib/sync/appState";
import { useRemotePull } from "@/lib/sync/useSync";
import { STORE_KEY, emptyStore } from "@/lib/new-dashboard/model";
import type { DashboardStore, Profile } from "@/lib/new-dashboard/types";
import { JARVIS_KEY, loadJarvis, saveJarvis, uid } from "@/lib/jarvis/store";
import { addMemory } from "@/lib/jarvis/memoryClient";
import { ApprovalPopup } from "./ApprovalPopup";
import { shareScreen, WatchDock } from "./WatchDock";
import { asksToStop, asksToWatch, LIVE_VIEW_NOTE, screenWatch } from "@/lib/new-jarvis/screenWatch";
import { SignInChips, SignInPopup, type SignInRequest } from "./SignInPopup";
import { SIGNIN_EVENT, askSignIn, parseSignInAsk } from "@/lib/signin/client";
import { DeskPanel, useDeskWide, useMedia } from "./DeskPanel";
import { ChatBench } from "./ChatBench";
import { memoryFromProposal, pendingApprovals, withoutProposal } from "@/lib/new-jarvis/approvals";
import { useIntake } from "@/lib/new-jarvis/forms/useIntake";
import { ProfileSheet } from "./forms/ProfileSheet";
import { isDashboardTool, runDashboardTool } from "@/lib/jarvis/dashboardBridge";
import { isHubTool as isVideoHubTool } from "@/lib/video-hub/tools";
import { isPersonaTool } from "@/lib/social-personas/jarvisTools";
import { captureToRecord, FieldStash } from "@/lib/new-jarvis/capture";
import { savedFields } from "@/lib/new-jarvis/savedFields";
import { getRecord } from "@/lib/jarvis/record/store";
import { isSensitive, labelForKey } from "@/lib/jarvis/record/types";
import type { JarvisStore } from "@/lib/jarvis/types";
import { useDashboardCalendar } from "@/lib/jarvis/useDashboardCalendar";
import { CaptureHost } from "../capture/CaptureHost";

type TabId =
  | "dashboard" | "console" | "studio" | "harness" | "queue"
  | "folders" | "profiles" | "memory" | "photos" | "lists" | "calendar" | "inbox" | "websites"
  | "toolbox" | "skills" | "tools" | "passwords" | "forms" | "calls" | "router" | "timeline" | "plugins" | "settings";

type Tab = { id: TabId; label: string; icon: keyof typeof Icon };

/** Options a programmatic submit can set — the onboarding hand-off uses both. */
type SubmitOpts = {
  mode?: Mode;
  skipReflex?: boolean;
  /** Typed somewhere other than the main box (the screen-watching pop-up), so a draft there is left alone. */
  aside?: boolean;
  /** The lane this turn came from, when a pane elsewhere borrowed the agent. */
  purpose?: PurposeId;
  /** Attachments handed over with the job (Camera Autopilot's photo), instead of the box's. */
  media?: ChatMedia[];
};

/** What, typed in the chat, reopens setup rather than going to the model. */
const SETUP_COMMAND = /^\/?(?:(?:open|start|resume|run|redo|restart|finish|continue)\s+)?(?:the\s+|my\s+)?(?:setup|set\s*up(?:\s+jarvis)?|onboarding|interview|profile interview|get to know me)[.!?]?$/i;

/**
 * The rail — three entries and More (it was nineteen, then five).
 *
 * This is the "fewer side tabs, better minimal UI" change, and the three moves
 * that made it possible are worth recording:
 *
 *   Memory stopped being a tab and became a panel on the Dashboard, where it
 *   sits next to the Profile — the two things that are really about the same
 *   subject, finally in the same place.
 *
 *   Record is gone. Its 47-field life record IS the Profile, and framing it as
 *   a separate "Record" made it read as a filing cabinet rather than as the
 *   owner. The store is untouched; only the framing changed.
 *
 *   Routines is gone, along with the old /apps/jarvis shell that carried it.
 *   The store field stays (old saved data still loads); nothing shows it.
 *
 * Folders, Profiles, the Memory map, Photos, Lists, Calendar and Inbox fold
 * into one "Yours" group, and the Toolbox is the group from the old shell,
 * moved over whole.
 */
const GROUPS: { id: string; label: string; icon: keyof typeof Icon; items: Tab[] }[] = [
  {
    id: "work",
    label: "Work",
    icon: "Layers",
    items: [
      // In Queue answers "what should I work on". A local agent still runs as
      // a capability of Chat; the thread opens over it, not as another tab.
      { id: "queue", label: "24/7 Queue", icon: "ListChecks" },
      // Site errors left the rail on 2026-12-23 (the owner: "remove 'site
      // errors' its a 'app' in my side panel"). The crash log itself is
      // untouched — every page still reports to it, and Claude Code still
      // reads it with the `site_errors` connector tool before asking what
      // broke. What went is the rail entry, not the log.
    ],
  },
  {
    id: "yours",
    label: "Yours",
    icon: "Folder",
    items: [
      { id: "folders", label: "Folders", icon: "Folder" },
      { id: "profiles", label: "Profiles", icon: "Users" },
      { id: "memory", label: "Memory map", icon: "Network" },
      { id: "photos", label: "Photos", icon: "Image" },
      { id: "lists", label: "Lists", icon: "ListChecks" },
      { id: "calendar", label: "Calendar", icon: "Calendar" },
      { id: "inbox", label: "Inbox", icon: "Inbox" },
      // Not a place anything is saved: a view of every address already saved in
      // the tabs above, in the profile and in memory. See src/lib/websites.
      { id: "websites", label: "Websites", icon: "Globe" },
    ],
  },
  {
    id: "toolbox",
    label: "Toolbox",
    icon: "Toolbox",
    items: [
      // The Toolbox's own front door, added 2026-12-23. Nine entries and no
      // page that said what was in them was the reason the owner could not see
      // what they owned without opening all nine.
      { id: "toolbox", label: "Everything", icon: "Grid" },
      { id: "skills", label: "Skills", icon: "Sparkles" },
      // Renamed from "Armory" on 2026-12-23 at the owner's ask. The id stays
      // `tools`: `#connections` already belongs to Profile ... Connections, and
      // taking it here would have swallowed every link to that one.
      { id: "tools", label: "Connections", icon: "Link" },
      { id: "passwords", label: "Passwords", icon: "Key" },
      // Applications: the browser extension that saves and fills them, and the
      // facts it has captured waiting to be kept. The Life Record itself is
      // still the Profile; this is the act of filling something in.
      { id: "forms", label: "Forms", icon: "File" },
      { id: "calls", label: "Calls", icon: "Bell" },
      { id: "router", label: "Router", icon: "Target" },
      { id: "timeline", label: "Timeline", icon: "Flag" },
      { id: "plugins", label: "Apps", icon: "Launch" },
      { id: "settings", label: "Settings", icon: "Settings" },
    ],
  },
];

/**
 * The rail: three entries the owner chose, and More for everything else.
 * A tab opened from More borrows a fourth slot while it is open, so the rail
 * always shows where you are.
 */
const TOP: Tab[] = [
  { id: "dashboard", label: "Dashboard", icon: "Grid" },
  // Chat: the super agent — ask, hand it a job, or give it a picture, clip
  // or recording and say what to do with it.
  { id: "console", label: "Chat", icon: "Bot" },
  { id: "studio", label: "Studio", icon: "Film" },
];

const TABS: Tab[] = [...TOP, ...GROUPS.flatMap((g) => g.items)];

function isTab(v: string): v is TabId {
  return TABS.some((t) => t.id === v);
}

export function NewJarvis() {
  const [tab, setTab] = useState<TabId>("dashboard");
  /** A thread another surface linked to (`#harness/<id>`). */
  const [harnessThread, setHarnessThread] = useState("");
  // Studio and App plugins have their own look; everywhere else, the galaxy.
  const galaxyOff = tab === "studio" || tab === "plugins" || tab === "console";
  /** The More sheet — every section that is not on the rail. */
  const [moreOpen, setMoreOpen] = useState(false);
  /**
   * How many applications the extension has saved answers from, waiting to be
   * kept. Shown as a number on Forms in the More sheet, because that is the
   * only reason to open the tab and nothing else on screen would say so. Read
   * when the sheet opens rather than on a timer: the count is wanted at the
   * moment it is looked at, and it is a drain of a buffer, not a feed.
   */
  const [formsWaiting, setFormsWaiting] = useState(0);
  useEffect(() => {
    if (!moreOpen) return;
    let alive = true;
    void fetch("/api/jarvis/record/capture")
      .then((r) => r.json())
      .then((d: { captures?: unknown[] }) => {
        if (alive) setFormsWaiting(Array.isArray(d.captures) ? d.captures.length : 0);
      })
      .catch(() => {
        if (alive) setFormsWaiting(0);
      });
    return () => {
      alive = false;
    };
  }, [moreOpen]);
  /** App Builder opened over Jarvis by the app_builder tool (shrunk = a pill, still working). */
  const [builder, setBuilder] = useState<BuilderView | null>(null);
  const [builderMin, setBuilderMin] = useState(false);
  /** The board pressed to full screen; beside the chat is where it starts. */
  const [builderFull, setBuilderFull] = useState(false);
  useEffect(() => setBuilderFull(false), [builder?.n]);
  const [benchStage, setBenchStage] = useState<HTMLDivElement | null>(null);
  const [benchShown, setBenchShown] = useState(false);
  /** Files dragged over the window: anywhere is a drop target for Chat. */
  const [dropping, setDropping] = useState(false);
  /** The rail's core — the point the fallback field's sweep turns around. */
  const coreRef = useRef<HTMLButtonElement>(null);
  /** The content area — the galaxy centres itself on it. */
  const mainRef = useRef<HTMLElement>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [input, setInput] = useState("");
  // Goal check (Felix + prompt enhancer): the text it opened on, or null when closed.
  const [goalFor, setGoalFor] = useState<string | null>(null);
  const goalTopic = useMemo(() => topicOf(input), [input]);
  const [mode, setMode] = useState<Mode>("do");

  // --- the Chat's brain and attachments ---------------------------------------
  // Brain: Claude on the person's own subscription (through the PC), or a
  // cloud model on OpenRouter ("" = Claude in the cloud). Synced, so every
  // device thinks alike. Media: what goes with the next message.
  const [chatModel, setChatModelState] = useState("");
  /**
   * Who this conversation is about. A default for facts nobody named, never an
   * override — lib/capture/focus says why, and tests hold it there.
   */
  const [focus, setFocus] = useState<Focus | null>(null);
  const [focusOptions, setFocusOptions] = useState<Focus[]>([]);

  // Read on the client only: the board lives in localStorage, and the server
  // render has no idea who exists.
  useEffect(() => {
    setFocus(loadFocus());
    try {
      setFocusOptions(liveState().profiles.map((p) => ({ id: p.id, name: p.displayName, kind: p.kind })));
    } catch {
      setFocusOptions([]);
    }
  }, []);

  const chooseFocus = useCallback((next: Focus | null) => {
    setFocus(next);
    saveFocus(next);
  }, []);
  useEffect(() => setChatModelState(loadLocal<string>(CHAT_MODEL_KEY, "")), []);
  useRemotePull(CHAT_MODEL_KEY, () => setChatModelState(loadLocal<string>(CHAT_MODEL_KEY, "")));
  const setChatModel = useCallback((id: string) => {
    setChatModelState(id);
    saveSynced(CHAT_MODEL_KEY, id);
    announceChatModel(id);
  }, []);
  // A pick made in another chat on this page (Folders, App Builder…) applies here at once.
  useEffect(() => {
    const follow = (e: Event) => setChatModelState(String((e as CustomEvent<string>).detail ?? ""));
    window.addEventListener(CHAT_MODEL_EVENT, follow);
    return () => window.removeEventListener(CHAT_MODEL_EVENT, follow);
  }, []);

  const [media, setMedia] = useState<ChatMedia[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [mediaError, setMediaError] = useState("");
  useEffect(() => {
    if (!mediaError) return;
    const t = setTimeout(() => setMediaError(""), 6000);
    return () => clearTimeout(t);
  }, [mediaError]);
  const addFiles = useCallback((files: File[]) => {
    const room = Math.max(0, MAX_CHAT_MEDIA - media.length - preparing);
    if (files.length > room) setMediaError(`Up to ${MAX_CHAT_MEDIA} attachments at once — the rest were left out.`);
    for (const f of files.slice(0, room)) {
      setPreparing((n) => n + 1);
      void prepareMedia(f)
        .then((m) => setMedia((list) => [...list, m]))
        .catch((e: unknown) => setMediaError(e instanceof Error ? e.message : `Couldn't read ${f.name}.`))
        .finally(() => setPreparing((n) => n - 1));
    }
  }, [media.length, preparing]);

  /**
   * How much happens without being asked.
   *
   * Read from storage in an effect rather than in the initialiser: this
   * component renders on the server first, where localStorage does not exist,
   * and an initialiser that touches it takes the whole page down.
   */
  const [trust, setTrust] = useState<Trust>(DEFAULT_TRUST);
  const [allowed, setAllowed] = useState<string[]>([]);

  // Read by a run in progress, which must see the CURRENT answer rather than
  // the one that was true when the block started.
  const trustRef = useRef(trust);
  const allowedRef = useRef(allowed);
  useEffect(() => {
    trustRef.current = trust;
  }, [trust]);
  useEffect(() => {
    allowedRef.current = allowed;
  }, [allowed]);
  useEffect(() => {
    // Re-read when the Chat changes face: the harness start panel writes the
    // same setting, and the composer has to show the value the next thread
    // would actually use.
    setTrust(readTrust());
    setAllowed(readAllowed());
  }, [chatModel]);

  const chooseTrust = useCallback((t: Trust) => {
    setTrust(t);
    writeTrust(t);
  }, []);

  /** One "always" answer, kept for next time. */
  const remember = useCallback((kind: string) => {
    setAllowed((prev) => {
      if (prev.includes(kind)) return prev;
      const next = [...prev, kind];
      allowedRef.current = next;
      writeAllowed(next);
      return next;
    });
  }, []);

  const bridge = useBridge();
  // Form filling drives the SAME browser as everything else here, through the
  // same bridge. A second browser would mean a second set of logins, which is
  // the whole thing the persistent profile exists to avoid.
  const forms = useFormAssistant(bridge.run, bridge.health.up && bridge.health.paired);
  // What the Forms chat is waiting on. Read here as well as on the Forms page
  // because the popup that asks about it is mounted here, over everything.
  const intake = useIntake();
  // The profile shown over the popup, so a yes that writes to his record is
  // never the first time he sees what is on it.
  const [openProfile, setOpenProfile] = useState("");

  // The chat bar's two senses.
  //
  // Opening an EMPTY browser changes nothing in the world, so it does not go
  // through the action gate — pressing a button labelled "Browser" is the
  // intent. Everything the agent then does IN that browser is gated as usual
  // by classify(), which is where the risk actually lives.
  const [scanning, setScanning] = useState(false);
  // The Form Assistant. One instance for the whole surface, because a form run
  // outlives the panel being open: the owner reads a form, flips to Chat to ask
  // something, and comes back to the same proposals rather than a fresh scan.
  const [formsOpen, setFormsOpen] = useState(false);
  const [browserError, setBrowserError] = useState("");
  const openBrowser = async () => {
    setBrowserError("");
    try {
      await bridge.run("browser/open", {});
    } catch (e) {
      // A failure here must reach the owner: a button that silently does
      // nothing is indistinguishable from a broken one.
      setBrowserError(e instanceof BridgeError ? e.message : "The browser would not open on your PC.");
    }
  };

  /**
   * The button under an error that named a chore.
   *
   * "Open Claude Code (type `claude` in a terminal), sign in with /login" is a
   * correct sentence and a dead end, inside an assistant that can open a
   * terminal itself. This is that sentence doing the walking.
   */
  const runFix = async (fix: ErrorFix) => {
    setBrowserError("");
    if (fix.kind === "signin") return askSignIn(fix.target as "claude", planBrainWhy(bridge.health));
    const { route, args } = routeForFix(fix);
    try {
      await bridge.run(route, args);
    } catch (e) {
      setBrowserError(
        e instanceof BridgeError ? e.message : "That could not be opened on your PC.",
      );
    }
  };

  // The ledger is kept, because the whole argument of this surface is that a
  // block from an hour ago is still there. Deliberately device-local rather
  // than synced: a block records what was done from THIS browser to THIS
  // machine, and a phone showing a ledger of steps it cannot re-run would be
  // a worse lie than no ledger at all.
  const loaded = useRef(false);
  // Chat's conversations. Device-local, beside the blocks they group.
  const [threads, setThreads] = useState<Thread[]>([]);
  /** The open conversation; null = a new one that starts on the first message. */
  const [activeThread, setActiveThread] = useState<string | null>(null);
  const activeThreadRef = useRef<string | null>(null);
  activeThreadRef.current = activeThread;
  useEffect(() => {
    const adopted = adoptLegacy(revive(loadLocal<unknown>(BLOCKS_KEY, [])), reviveThreads(loadLocal<unknown>(THREADS_KEY, [])));
    setBlocks(adopted.blocks);
    setThreads(adopted.threads);
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (loaded.current) saveLocal(THREADS_KEY, threads);
  }, [threads]);
  const blocksRef = useRef<Block[]>([]);
  const threadsRef = useRef<Thread[]>([]);
  threadsRef.current = threads;
  useEffect(() => {
    blocksRef.current = blocks;
    if (!loaded.current) return;
    // A running block patches its steps many times a second, so while work is
    // in flight the write is debounced — the cost of recording history must
    // not land in the middle of doing it. The moment everything settles the
    // write is immediate, because a debounce there loses the finished answer
    // to a reload one tick later, and the block comes back looking abandoned.
    const live = blocks.some((b) => b.status === "running" || b.status === "waiting");
    if (!live) {
      saveLocal(BLOCKS_KEY, slim(blocks));
      return;
    }
    const t = setTimeout(() => saveLocal(BLOCKS_KEY, slim(blocksRef.current)), 800);
    return () => clearTimeout(t);
  }, [blocks]);

  // A tab closed mid-run still gets its ledger written. pagehide is the one
  // event that fires reliably on a real close, a navigation and an iOS
  // background — unload does not.
  useEffect(() => {
    const flush = () => {
      if (loaded.current) saveLocal(BLOCKS_KEY, slim(blocksRef.current));
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  // --- the owner's stores, exactly as /apps/jarvis reads them --------------
  const [store, setStore] = useState<JarvisStore | null>(null);
  const [profiles, setProfiles] = useState<DashboardStore>(emptyStore);
  const reload = useCallback(() => {
    setStore(loadJarvis());
    setProfiles(loadLocal<DashboardStore>(STORE_KEY, emptyStore()));
  }, []);
  useEffect(reload, [reload]);
  useRemotePull(JARVIS_KEY, reload);
  useRemotePull(STORE_KEY, reload);
  const commit = useCallback((next: JarvisStore) => {
    setStore(next);
    saveJarvis(next);
  }, []);
  const profile: Profile | null = useMemo(
    () => profiles.profiles.find((p) => p.id === profiles.activeId) ?? profiles.profiles[0] ?? null,
    [profiles],
  );
  // Inbox messages are the one address source only this shell holds, so the
  // Websites library is handed them rather than reading the Jarvis store
  // itself. Memoised: a fresh array would re-derive the whole library on every
  // render of this shell.
  const websiteInbox = useMemo(
    () =>
      (store?.messages ?? []).map((m) => ({
        id: m.id,
        app: m.app,
        subject: m.subject,
        link: m.link,
        body: m.body,
        at: m.at,
      })),
    [store?.messages],
  );

  const dash = useDashboardCalendar();

  // --- first-run onboarding --------------------------------------------------
  // Opens by itself once the synced copy has been checked, so finishing on the
  // phone means the laptop never asks again. After that it opens from the
  // Setup button in the top bar, the "setup" chat command, #setup, or Profile's
  // "Finish setup" — and always on the step it was closed on.
  const setup = useSetup();
  const [onboarding, onboardingSettled] = useOnboarding();
  const [setupStep, setSetupStep] = useState<OnboardingStep | null>(null);
  /** The conversational interview. `""` means "wherever you left off". */
  const [interview, setInterview] = useState<string | null>(null);
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || !onboardingSettled) return;
    autoOpened.current = true;
    // A first visit is greeted by a conversation, not a ten-step form. Only
    // once: somebody who closed it has said no, and asking again on every
    // open is how a popup gets dismissed unread forever.
    if (onboarding.status === "new" && !loadInterview().dismissed) setInterview("");
  }, [onboarding.status, onboardingSettled]);
  const openSetup = useCallback(() => {
    setSetupStep(resumeStep(getOnboarding().lastStep, setup.items));
  }, [setup.items]);
  // The hash router below is mounted once; it reaches the current opener here.
  const openSetupRef = useRef(openSetup);
  openSetupRef.current = openSetup;
  const openInterviewRef = useRef(setInterview);
  openInterviewRef.current = setInterview;

  // --- the Dashboard's three feeds ----------------------------------------
  // All three are owned by the SHELL, not by the Dashboard tab. The updates
  // badge and its browser pop-ups have to work from every tab, the vault sweep
  // must survive the owner wandering off to Studio mid-sweep, and the audit
  // reads the rail, which only the shell knows.
  const briefStore = useMemo<JarvisStore | null>(() => {
    if (!store) return null;
    // Hand-typed Jarvis events merged with the Dashboard calendar, so the feed
    // and the calendar tab cannot disagree about what is coming up.
    return { ...store, events: [...store.events, ...dash.events.map(toCalEvent)] };
  }, [store, dash.events]);

  // Every 10 minutes, from whichever tab is open: new iPhone photos are pulled
  // into Camera Autopilot and the feed below raises the notification.
  const camera = useCameraWatch();
  // One identity per person, from Profiles: link Camera Autopilot's people,
  // refresh face templates and Jarvis Memory's identity cards once on open.
  useEffect(() => {
    const t = setTimeout(() => void import("@/lib/identity/sync").then((m) => m.syncIdentity()).catch(() => undefined), 2500);
    return () => clearTimeout(t);
  }, []);
  // The backend checklist (in Profile): learns from chats and keeps the Claude
  // Code skill current from whichever tab is open.
  const jarvisProfile = useJarvisProfile();
  // The iPhone setup guide. Opened from the Camera widget, Settings, setup's
  // Connect step, or /apps/jarvis#iphone — which is what its QR code opens.
  const [iphoneGuide, setIphoneGuide] = useState(false);
  // Family & friends' birthdays: one list, shown on the Calendar every year
  // and in Notifications from 2 days before. Sheet opens from the Calendar
  // tab, the Calendar widget, or /apps/jarvis#birthdays.
  const [birthdaysOpen, setBirthdaysOpen] = useState(false);
  /**
   * What the one bar on the lists and the calendar is looking for. Those two
   * boards are their own stores, not part of the account-wide text search, so
   * finding there narrows the board rather than opening a results page that
   * could never hold the answer.
   */
  const [boardFind, setBoardFind] = useState("");
  const birthdays = useBirthdays().list;
  const updates = useUpdates(briefStore, commit, dash.events, camera.inbox);
  // The Calendar widget wants one list: the Dashboard calendar plus anything
  // typed straight into Jarvis, in the Dashboard's event shape.
  const widgetEvents = useMemo<CalendarEvent[]>(
    () => [
      ...dash.events,
      ...(store?.events ?? []).map((e) => ({
        id: e.id,
        title: e.title,
        date: e.date,
        time: e.start || null,
        endTime: e.end || null,
        location: e.where,
        notes: e.notes,
        reminders: [],
        source: "manual" as CalendarEvent["source"],
        createdAt: "",
        updatedAt: "",
      })),
      // Birthdays for the coming year, derived — never copied into a store.
      ...birthdayEvents(birthdays, new Date(), new Date(Date.now() + 366 * 86_400_000)).map((b) => ({
        id: b.id,
        title: b.title,
        date: b.date,
        time: null,
        endTime: null,
        notes: b.notes,
        reminders: [],
        source: "manual" as CalendarEvent["source"],
        createdAt: "",
        updatedAt: "",
      })),
    ],
    [dash.events, store?.events, birthdays],
  );
  const vault = useVault(bridge);
  // The queue is mounted up here rather than inside its own tab because the
  // dock shows its count at all times: a board that only counted itself once
  // you opened it would be a board you had to remember to go and look at.
  const queue = useQueue(store);

  // What the armory knows, so the self-audit can raise a real gap instead of
  // nothing. Fetched once; a key does not change while the tab is open.
  const [envKeys, setEnvKeys] = useState<Record<string, boolean> | null>(null);
  useEffect(() => {
    void fetch("/api/jarvis/armory", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { keys?: Record<string, boolean> }) => setEnvKeys(d.keys ?? {}))
      .catch(() => setEnvKeys({}));
  }, []);

  const missingKeys = useMemo(() => {
    if (!envKeys) return [];
    return gapsForAudit(
      readAll({
        keys: envKeys,
        bridge: bridge.health.capabilities ?? {},
        bridgeUp: bridge.health.up && bridge.health.paired,
      }),
    );
  }, [bridge.health, envKeys]);

  // Logins still readable, so the security auditor can raise the real number
  // rather than a zero nobody measured.
  const [plaintextLogins, setPlaintextLogins] = useState(0);

  /**
   * The reflex pass, over what is in the box right now.
   *
   * Everything it reads is already in memory — vault notes and memories — so
   * this is microseconds and can run on every keystroke. It is deliberately NOT
   * debounced: watching it change its mind as you type is how the owner learns
   * what it can settle without asking the model.
   */
  const known = useMemo(
    () =>
      vault.graph.nodes
        .filter((n) => n.kind === "note")
        .slice(0, 2000)
        .map((n) => ({
          key: n.key,
          title: n.title,
          content: vault.bodies.get(n.path ?? n.key)?.slice(0, 1200) ?? "",
          tags: n.tags,
        })),
    [vault.bodies, vault.graph.nodes],
  );

  /** Set when the owner has said "ask the model anyway" for this exact text. */
  const [overrideFor, setOverrideFor] = useState("");

  const reflex = useMemo(
    () =>
      runReflex({
        text: input,
        mode,
        capabilities: bridge.health.capabilities ?? {},
        bridgeReady: bridge.health.up && bridge.health.paired,
        known,
        // No echo test here: that is a voice concern and useWakeVoice already
        // rejects its own speech before a command is ever raised.
      }),
    [bridge.health, input, known, mode],
  );
  useEffect(() => {
    void import("@/lib/recall/store")
      .then((m) => setPlaintextLogins(m.allCredentials().filter((c) => Boolean(c.password)).length))
      .catch(() => setPlaintextLogins(0));
  }, []);

  const improve = useImprove({
    store,
    graph: vault.graph,
    pendingCaptures: vault.waiting.length,
    rail: TABS.map((t) => ({ id: t.id, label: t.label })),
    bridgePaired: bridge.health.paired,
    // Reported as a fact the auditor can act on rather than left for it to
    // guess: this page now runs the same gate /apps/jarvis does, so the list
    // is empty — and if that regresses, the auditor is how the owner finds out.
    ungatedRoutes: [],
    plaintextCredentials: plaintextLogins,
    // Real, from the armory. This was a hardcoded empty list when the auditor
    // was built, which meant its "features switched off for want of a key"
    // finding could never fire — an auditor that cannot see is worse than no
    // auditor, because it reports all-clear.
    missingKeys,
    // Whether Jev / Span can be reached. Unknown until the armory answers, so
    // the "add a key" proposal never fires on a guess.
    decisionKey: envKeys ? Boolean(envKeys.OPENROUTER_API_KEY) : undefined,
  });

  // --- gates ---------------------------------------------------------------
  // A gate is a promise the block's buttons resolve. Keeping the resolver here
  // rather than in the block means a run survives the owner switching tabs
  // mid-gate: the block is unmounted, the promise is not.
  /**
   * Field values a page handed this tab, for the life of the tab only.
   *
   * Never written into a block, never persisted, never sent upstream. This is
   * the thing that lets the assistant save what it reads without a model ever
   * being shown the value.
   */
  const stash = useRef(new FieldStash());

  const gateResolvers = useRef(new Map<string, (answer: boolean | "always") => void>());
  const aborts = useRef(new Map<string, AbortController>());

  const patch = useCallback((id: string, p: Partial<Block>) => {
    setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...p } : b)));
  }, []);

  /** Past blocks as conversation, so a follow-up knows what "it" means. */
  const historyFor = useCallback((thread: string): WireMessage[] => {
    // The conversation it is part of, not whatever else happened lately.
    const recent = blocks.filter((b) => b.thread === thread && b.status === "done" && b.answer).slice(0, 6).reverse();
    return recent.flatMap((b): WireMessage[] => [
      { role: "user", content: b.command },
      { role: "assistant", content: b.answer },
    ]);
  }, [blocks]);

  // Voice needs to call submit, and submit needs to speak the answer. The ref
  // breaks that cycle without either one being recreated on every keystroke.
  const submitRef = useRef<(text?: string, source?: Block["source"], opts?: SubmitOpts) => void>(() => {});

  // ONE microphone for the whole hub (components/voice/VoiceProvider): Jarvis
  // no longer owns its own. On this page the main chat is the voice's target,
  // so "Jarvis, …" lands here exactly as before; on every other page the same
  // voice talks to that page's chat or harness thread instead. Talking over it
  // stops whatever is speaking; it does not cancel the work, which may already
  // have changed something.
  const hub = useHubVoice();
  const voice = hub!.voice;
  // The Desk (owner's pick, 2026-12-25): on a wide screen the chat keeps a
  // column that always says what is about to change. Narrower than that there
  // is no room for one, and the popup does exactly what it did before.
  const deskWide = useDeskWide();
  const roomy = useMedia("(min-width: 1024px)");
  // "Always listen for Jarvis" (the avatar stage's switch) is the hub's
  // Hands-free switch, so always-listening is the same opt-in on every page.
  useVoiceTarget({
    id: "jarvis-chat",
    label: "Jarvis chat",
    kind: "chat",
    priority: 30,
    // The chat marks the round trip and reads its own answer aloud.
    speaksForItself: true,
    send: (text) => submitRef.current(text, "voice"),
  });
  // Something said on another page that no chat there could take.
  // Read only when it is sent: a mount that is undone before then (React runs
  // effects twice in development) must leave the request for the real one.
  useEffect(() => {
    const t = setTimeout(() => {
      const pending = takePendingVoiceAsk();
      if (pending) submitRef.current(pending, "voice");
    }, 400);
    return () => clearTimeout(t);
  }, []);


  /**
   * The running turn's attachments, where it came from, and which block it is
   * writing into — for tools that take them (app_builder, draw_image).
   *
   * `blockId` is how a tool puts something ON the answer while the turn is
   * still going: draw_image shows each picture the moment it lands rather than
   * holding a set back for a minute a piece.
   */
  const turnRef = useRef<{ media: ChatMedia[]; origin: "chat" | "autopilot"; blockId: string }>({ media: [], origin: "chat", blockId: "" });
  /**
   * The lane of the turn being run, for the hub tools, which are called
   * from their own callback and cannot see `purpose`.
   *
   * Forms needs it: a detail the owner tells that chat must land as a card
   * naming a profile, and record_set writes with no card, no profile and no
   * yes. Measured live on 2026-12-24, the chat answered "Saved your mailing
   * address to your Life Record" to a message whose whole point was to see
   * which profile it was going to. Telling the model not to is necessary and
   * not sufficient; this is the part that does not depend on it obeying.
   */
  const laneRef = useRef<PurposeId | undefined>(undefined);

  /**
   * One tool call, sent wherever it actually runs.
   *
   * Hub tools touch the owner's own stores in this tab and work with the local
   * agent stopped; bridge tools need the PC. `page_fields` is the one call that
   * is both: the bridge reads it, and its values are peeled off here so they
   * never reach a block, a saved ledger, or a model.
   */
  const runTool = useCallback(
    async (route: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> => {
      if (route === "shell" && signal) {
        // Stop has to reach the command, not only the screen: a disk search
        // kept the PC busy for two minutes after Stop was pressed.
        const runId = uid();
        const end = () => void bridge.run("shell/stop", { runId }).catch((e) => reportCaught(e, "jarvis/stop-command"));
        signal.addEventListener("abort", end, { once: true });
        return bridge.run(route, { ...args, runId }).finally(() => signal.removeEventListener("abort", end));
      }
      if (route === "browser/fields") {
        const res = await bridge.run(route, args);
        const values = (res.values ?? {}) as Record<string, string>;
        stash.current.put(values);
        const { values: _dropped, ...rest } = res;
        return { ...rest, held: Object.keys(values).length };
      }

      if (!route.startsWith("hub/")) return bridge.run(route, args);

      const tool = route.slice(4);

      if (tool === "record_capture") {
        const map = (args.map ?? {}) as Record<string, string>;
        const pageKeys = Object.keys(map);
        if (!pageKeys.length) throw new Error("No fields were named.");
        const { values, missing } = stash.current.take(pageKeys);
        if (!Object.keys(values).length) {
          throw new Error(
            stash.current.size === 0
              ? "Nothing is held from a page — call page_fields first."
              : `None of those keys are on the page that was read. It has: ${stash.current.keys().slice(0, 12).join(", ")}`,
          );
        }
        // Page key → Record key, so what is written is named the way the
        // Record names it, not the way some form did.
        const intoRecord: Record<string, string> = {};
        for (const [pageKey, value] of Object.entries(values)) {
          const recordKey = String(map[pageKey] ?? "").trim();
          if (recordKey) intoRecord[recordKey] = value;
        }
        const origin = String(args.because ?? "").trim() || "Jarvis, from a page you had open";
        const out = await captureToRecord({ values: intoRecord, origin });
        if (!out.written.length) {
          // A key the Record does not have matches no field and writes
          // nothing — which from outside looks exactly like the feature being
          // broken. Name the real ones so the next attempt lands.
          const { RECORD_KEYS } = await import("@/lib/new-jarvis/agentTools");
          throw new Error(
            `None of those are Record fields, so nothing was saved. Valid keys: ${RECORD_KEYS.join(", ")}`,
          );
        }
        return {
          saved: out.written,
          skipped: [...out.skipped, ...missing],
          note: "Written locally. The values were not sent anywhere.",
        };
      }

      if (tool === "form_fill") {
        // Runs here, in this tab, for the same reason record_fill does: the
        // answers come out of this tab's storage. The panel is opened as well
        // as run, because a form the owner cannot see being filled is the one
        // version of this feature they would switch off.
        const wanted = args.mode === "safe" || args.mode === "manual" ? args.mode : "review";
        setFormsOpen(true);
        const result = await forms.runFor(wanted, typeof args.tabId === "string" ? args.tabId : undefined);
        return {
          ...result,
          // Said every time, because it is the promise the feature rests on.
          nothingSubmitted: true,
        };
      }

      if (tool === "profile_propose") {
        // The chat was told a detail that belongs on a profile — the owner's or
        // one of their businesses'. It is OFFERED, never written: each one
        // becomes a card in Forms with Keep it / Not that. The model is told
        // that plainly in the note, because a model that believes it saved
        // something stops asking for the rest.
        const { boardNow, proposeToProfiles } = await import("@/lib/new-jarvis/forms/useIntake");
        const named = String(args.profile ?? "").trim();
        if (!named) throw new Error("Say whose profile it is — theirs, or which business.");
        const rows = Array.isArray(args.facts) ? (args.facts as { label?: unknown; value?: unknown }[]) : [];
        if (!rows.length) throw new Error("No details were given.");

        const data = boardNow();
        // One resolver for every door: "me", "my", the owner's own name
        // ("Joshua" and "my" are the same profile), a son by the name on his
        // rows, "my shop" -> the shop. A name nobody has yet is a PERSON unless
        // the words say business - the old default made his name a company.
        const { whoIs } = await import("@/lib/new-jarvis/forms/who");
        const who = whoIs(data, named);
        if (who.choices?.length) {
          throw new Error(`"${named}" could be ${who.choices.join(" or ")} — ask the owner which one, then send it again with that name.`);
        }
        const match = who.card;
        const kind = match?.kind ?? (args.kind === "business" ? "business" : args.kind === "person" ? "person" : who.kind);

        // A correction names the profile the card was aimed at before, so the
        // card already on screen is re-aimed rather than duplicated.
        const insteadOf = String(args.instead_of ?? "").trim();

        const { added, skipped, moved } = proposeToProfiles(
          rows
            .map((r) => ({
              ...(match ? { profileId: match.id } : {}),
              profileName: match?.name ?? named,
              kind,
              section: String(args.section ?? "Details").trim() || "Details",
              k: String(r?.label ?? "").trim(),
              v: String(r?.value ?? "").trim(),
              why: "You told Jarvis in the Forms chat.",
              ...(insteadOf ? { insteadOf } : {}),
            }))
            .filter((f) => f.k && f.v),
          data,
        );

        // No tab change. The card is answered in the popup over whatever he is
        // looking at (owner, 2026-12-24: *"it should be a popup in the chat"*),
        // so sending him to the Forms page would be moving him away from the
        // chat he is talking to — the older code did that because the cards
        // only existed down there.

        const where = match?.name ?? named;
        return {
          offered: added.map((f) => f.k),
          ...(moved.length ? { movedToThisProfile: moved.map((f) => f.k) } : {}),
          ...(skipped.length ? { skipped } : {}),
          profile: where,
          newProfile: !match,
          note: moved.length
            ? `${moved.length === 1 ? "That card is" : `Those ${moved.length} cards are`} now aimed at ${where} instead, still waiting for Keep it / Not that — NOT saved. Say in one short line that you moved it.`
            : added.length
              ? `${added.length === 1 ? "That detail is" : `Those ${added.length} details are`} now a card in Forms with Keep it / Not that, open in front of them — NOT saved. Say so in one short line and carry on; do not send them anywhere.${
                  match ? "" : ` ${named} is not a profile yet — keeping the first one creates it.`
                }`
              : `Nothing new to offer: ${skipped.join(" ")} Say that in one line.`,
        };
      }

      if (tool === "profile_remove") {
        // Taking a row off is the same road as putting one on: find it, show it,
        // wait. The model never deletes, and it is never told the value of a row
        // the owner has marked secret.
        const { boardNow, proposeToProfiles } = await import("@/lib/new-jarvis/forms/useIntake");
        const { findRemovable, nothingToRemove, whatIsThere, whichOne } = await import("@/lib/new-jarvis/forms/remove");

        const what = String(args.what ?? "").trim();
        if (!what) throw new Error("Say what the row is labelled, in their words.");
        const profile = String(args.profile ?? "").trim();

        const data = boardNow();
        const found = findRemovable(data, what, profile || undefined);
        if (!found.length) {
          // Never a bare "I couldn't find it" — that is the dead end he hit.
          // Hand back what the profile DOES hold so the next line can offer it.
          const holds = whatIsThere(data, profile || undefined);
          return {
            removed: [],
            holds,
            note:
              `${nothingToRemove(what, profile || undefined)} `
              + (holds.length
                ? "`holds` lists what those profiles DO carry. Say the line, then NAME those rows back to them "
                  + "and ask which one to take off — never ask them how it is labelled, you can see it."
                : "There is nothing on that profile at all; say so."),
          };
        }

        // More than one profile carrying the label is a QUESTION, not a guess.
        // Several rows on the SAME profile are one answer, so they go up
        // together — "take my old phone numbers off the shop" means all of them.
        const profiles = new Set(found.map((f) => f.profileId));
        if (profiles.size > 1) {
          return {
            candidates: found.map((f) => ({ profile: f.profileName, label: f.k })),
            note: `${whichOne(found)} Ask which one; remove nothing.`,
          };
        }

        const { added, skipped } = proposeToProfiles(
          found.map((f) => ({
            op: "remove" as const,
            itemId: f.itemId,
            profileId: f.profileId,
            profileName: f.profileName,
            kind: f.kind,
            section: f.section,
            k: f.k,
            v: f.v,
            why: String(args.because ?? "").trim() || "You asked Jarvis to take it off.",
          })),
          data,
        );

        const where = found[0].profileName;
        return {
          asking: added.map((f) => f.k),
          profile: where,
          ...(skipped.length ? { skipped } : {}),
          note: added.length
            ? `${added.length === 1 ? "A confirm card is" : `${added.length} confirm cards are`} up in front of them now, naming ${where} and showing what would go — NOTHING is removed yet. Say so in one short line and never say it is deleted.`
            : `Nothing to ask: ${skipped.join(" ")} Say that in one line.`,
        };
      }

      if (tool === "record_fill") {
        // The value is read here, in the owner's tab, and goes straight to the
        // page through the bridge. It is not returned, so no model sees it.
        const key = String(args.key ?? "").trim();
        if (!key || isSensitive(key)) {
          throw new Error("That's a sensitive field, so Jarvis never types it in. Fill it in yourself.");
        }
        const value = getRecord().fields[key]?.value?.trim();
        const label = labelForKey(key) ?? key;
        if (!value) throw new Error(`Your Life Record doesn't have your ${label} yet. Add it in Profile, or type it here yourself.`);
        await bridge.run("browser/type", {
          ref: args.ref,
          value,
          name: args.name,
          ...(args.tabId ? { tabId: args.tabId } : {}),
        });
        return { filled: label, into: String(args.name ?? ""), note: "Typed from your Life Record in your own tab — the value wasn't sent to any model." };
      }

      if (tool === "propose_memory") {
        const title = String(args.title ?? "").trim();
        const content = String(args.content ?? "").trim();
        if (!title || !content) throw new Error("A memory needs a title and something to remember.");
        const current = loadJarvis();
        commit({
          ...current,
          proposals: [
            {
              id: uid(),
              title,
              content,
              source: "chat" as const,
              origin: String(args.origin ?? "").trim() || "Jarvis",
              conversationId: current.chat?.id ?? "",
              createdAt: new Date().toISOString(),
            },
            ...current.proposals,
          ],
        });
        return {
          proposed: title,
          note: "A card is up in front of them now with Save it / Not that — they answer it there, so do not send them anywhere.",
        };
      }

      if (tool === "home_remote") {
        const res = await fetch("/api/jarvis-remote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "say", text: String(args.command ?? "") }),
        });
        const out = (await res.json().catch(() => ({}))) as { error?: string; result?: { said?: string; failed?: string[] }; view?: { demo?: boolean } };
        if (!res.ok) throw new Error(out.error ?? "The remote didn't answer.");
        return {
          done: out.result?.said,
          ...(out.result?.failed?.length ? { failed: out.result.failed } : {}),
          ...(out.view?.demo ? { note: "This is the practice home, so nothing real switched. Say so, and that Jarvis Remote › Connect links their devices." } : {}),
        };
      }

      if (tool === "video_swap") {
        // The casting sheet, raised on THIS screen with the turn's own clip in
        // it — the same rule as app_builder: never hand back a link to go find.
        // The reading and the opening both live in src/lib/studio/video-swap,
        // so the main chat, the studio chats and the app all open the same
        // sheet on the same evidence.
        const { castingFromTool } = await import("@/lib/studio/video-swap/chatRead");
        const said = String(args.said ?? "").trim();
        if (!said) throw new Error("Say what to recast — who becomes who, in their own words.");
        const files = turnRef.current.media.map((m) => m.file).filter((f): f is File => Boolean(f));
        const out = castingFromTool(said, files);
        if (!out) throw new Error("That didn't read as a video swap. Ask them who should become who.");
        return {
          shownOnScreen: true,
          alreadyCast: out.cast,
          clipAttached: files.some((f) => f.type.startsWith("video/")),
          note:
            "The casting sheet is OPEN on their screen with their sentence read into it"
            + (out.cast.length ? `, and ${out.cast.join(" and ")} already in a chair` : "")
            + ". Say that in ONE short line and stop — name who is already in, and that they press Make it when the line-up looks right. Do not list the steps, do not paste a link, and do not call queue_build: the sheet starts the render itself."
            + (files.some((f) => f.type.startsWith("video/")) ? "" : " No clip came with this message, so the sheet is waiting for one — say so in the same line."),
        };
      }

      if (tool === "app_builder") {
        // Every new app goes through App Builder (the owner's rule). The
        // turn's own attachments — a typed message's, or Camera Autopilot's
        // photo or clip — go with it, so its super agent can watch them.
        const { handToAppBuilder } = await import("@/lib/app-builder/fromChat");
        const turn = turnRef.current;
        const out = await handToAppBuilder({ idea: String(args.idea ?? ""), media: turn.media, origin: turn.origin });
        // Pull App Builder up for them right here — on a phone too — instead
        // of handing back a link to go find.
        setBuilder((b) => ({ url: out.url, name: out.name, n: (b?.n ?? 0) + 1 }));
        setBuilderMin(false);
        // Is this one for a client? Read it off the owner's own words, and if
        // it is, file it under that client with the original prompt and the
        // references they attached — without anyone selecting a tab
        // (src/lib/client-projects). A project of the owner's own is left
        // alone, which is what keeps the Clients tab theirs.
        const { fileUnderClient } = await import("@/lib/app-builder/clientRoute");
        const { fromChatMedia } = await import("@/lib/client-projects/client");
        const filed = await fileUnderClient(String(args.idea ?? ""), out.id, fromChatMedia(turn.media));
        return {
          opened: out.url,
          project: out.name,
          shownOnScreen: true,
          ...(out.media ? { recordings: out.media } : {}),
          ...(filed ? { clientProject: filed } : {}),
          note: `App Builder is now OPEN on their screen with this request, and its super agent has started — it ${out.media ? "watches what was attached, " : ""}asks what the app is for, and proposes features to accept, deny or edit. Tell them in one short line that it's open in front of them and what to do next (answer its questions there). Do not paste the link.${
            filed?.said ? ` ${filed.said} Say that in the same line.` : ""
          }${filed?.needsClient ? " They said this is for a client but didn't say which one — ask whose it is in the same line, then call client_project save with their name." : ""}`,
        };
      }

      if (tool === "playbook") {
        const [{ runPlaybook }, { runDevopsTool }] = await Promise.all([
          import("@/lib/new-jarvis/brain/playbook"),
          import("@/lib/new-jarvis/devops"),
        ]);
        return runPlaybook(args, async (path) => {
          const file = await runDevopsTool("github", { action: "read_file", path, whole: true });
          if (typeof file.text !== "string") throw new Error(typeof file.error === "string" ? file.error : `Couldn't read ${path}.`);
          return { text: file.text, truncated: file.truncated === true };
        });
      }

      if (tool === "show_mockups") {
        const { mockupBoard } = await import("@/lib/new-jarvis/mockupPick");
        const board = mockupBoard(args);
        setBuilder((b) => ({ ...board, kind: "Mockups", n: (b?.n ?? 0) + 1 }));
        setBuilderMin(false);
        return {
          shownOnScreen: true,
          page: board.name,
          note: "The mockup board is OPEN on their screen and is drawing three versions now. Say so in one short line and stop. Their pick comes back to this chat as their next message, and that message starts the build. Do not call work_start or queue_build now.",
        };
      }

      if (tool === "draw_image") {
        // The BROWSER draws. Both engines listen on 127.0.0.1 and the chat's
        // server half is a Cloudflare Worker, which cannot reach them -- the
        // same reason app_builder runs here. See docs/images.md.
        const { drawSetOnMyPc, probeAnyDrawer } = await import("@/lib/images/pcDraw");
        const { NO_DRAWER, planDraw, refsFrom, sayDrawn } = await import("@/lib/new-jarvis/drawImage");

        const plan = planDraw(args);
        if (!plan.prompt) throw new Error("Nothing to draw — say what the picture should be.");
        if (!(await probeAnyDrawer(true)).up) throw new Error(NO_DRAWER);

        // A photo on THIS message is the reference, without anyone saying so.
        const refs = await refsFrom(turnRef.current.media);

        const made: { image: string; label: string }[] = [];
        let note: string | undefined;
        let failed = "";
        try {
          // ONE call for the whole set, never one per picture: the engine
          // attaches its lead image as a reference to the rest, which is the
          // only thing that makes several pictures look like one set.
          await drawSetOnMyPc(
            { prompt: plan.prompt, width: plan.width, height: plan.height, refs },
            plan.count,
            (out) => {
              made.push({ image: out.image, label: out.label });
              if (out.note) note = out.note;
              // Show each one the moment it lands, rather than making them
              // wait for the whole set: a Flow render is about a minute.
              if (turnRef.current.blockId) patch(turnRef.current.blockId, { drawn: [...made] });
            },
          );
        } catch (err) {
          failed = err instanceof Error ? err.message : "the drawer stopped part-way.";
        }

        // Some of a set is still a result. Only nothing at all is a failure.
        if (!made.length) throw new Error(failed || NO_DRAWER);

        return {
          drawn: made.length,
          engine: made[0].label,
          ...(refs.length ? { usedTheirPhoto: refs.length } : {}),
          ...(failed ? { stoppedAfter: failed } : {}),
          note: sayDrawn(made.length, made[0].label, note),
        };
      }

      if (tool === "game_studio") {
        // Games have their own home (the owner's rule): one Game Studio project
        // per game, shared with Claude Code's game_request.
        const { gameRequestBody, projectUrl } = await import("@/lib/game-studio/fromChat");
        const body = gameRequestBody(args, turnRef.current.media);
        const res = await fetch("/api/game-studio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, from: "jarvis" }),
        });
        const out = (await res.json().catch(() => ({}))) as { error?: string; created?: boolean; project?: { id: string; title: string }; next?: string };
        if (!res.ok || !out.project) throw new Error(out.error ?? `Game Studio did not take it (${res.status}).`);
        const url = projectUrl(out.project.id);
        window.open(url, "_blank", "noopener");
        return {
          opened: url,
          project: out.project.title,
          created: !!out.created,
          references: body.images.length,
          next: out.next,
          note: `${out.created ? "A new" : "The existing"} Game Studio project is open in a new tab. Say so in one short line, and that Claude Code picks it up from there (it reaches the same project with game_get).`,
        };
      }

      if (tool === "web_search" || tool === "web_read") {
        // Run by the website, so a lookup never needs the PC.
        const res = await fetch("/api/new-jarvis/web", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            tool === "web_search" ? { action: "search", q: String(args.query ?? "") } : { action: "read", url: String(args.url ?? "") },
          ),
        }).catch(() => null);
        const data = (await res?.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res || !data) throw new Error(plainSiteError(res?.status ?? 0));
        if (typeof data.error === "string") throw new Error(data.error);
        return data;
      }

      if (tool === "queue_build") {
        // A change to an existing app, handed to Claude Code through In Queue —
        // how code gets written with the PC off.
        const { buildRequest } = await import("@/lib/new-jarvis/queueBuild");
        const { PROJECTS } = await import("@/lib/catalog");
        const job = buildRequest(String(args.app ?? ""), String(args.request ?? ""), PROJECTS);
        if (String(args.request ?? "").trim().length < 3) throw new Error("Say what should change, in a line or more.");
        const images = turnRef.current.media.flatMap((m) =>
          m.parts.flatMap((p) => (p.type === "image_url" && p.image_url.url.startsWith("data:image/") ? [p.image_url.url] : [])),
        ).slice(0, 4);
        const res = await fetch("/api/new-jarvis/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "add", folder: job.folder, text: job.text, images, from: "jarvis-chat" }),
        }).catch(() => null);
        const data = (await res?.json().catch(() => null)) as { added?: { id: string }[]; error?: string } | null;
        if (!res || !res.ok) throw new Error(data?.error ?? "In Queue didn't take it. Sign in to Jarvis and try again.");
        return {
          queued: job.app ? job.app.title : "Inbox",
          already: !data?.added?.length,
          note: `${data?.added?.length ? "Filed" : "That exact request was already waiting"} in In Queue › ${job.app ? job.app.title : "Inbox"}. Claude Code builds it from the repo and clears it when it's done — the owner can watch it in the Queue tab. Tell them that in one short line.`,
        };
      }

      if (tool === "build_3d_asset") {
        const { startFromChat } = await import("@/lib/three-d-assets/fromChat");
        const images = turnRef.current.media.flatMap((m) =>
          m.parts.flatMap((p) => (p.type === "image_url" && p.image_url.url.startsWith("data:image/") ? [p.image_url.url] : [])),
        );
        return startFromChat({ what: String(args.what ?? ""), newIdeas: args.new_ideas === true, images });
      }

      if (tool === "queue_command") {
        // Background, scheduled and 24/7 work — the 24/7 Queue's own planner
        // files the tasks; they run on the server with the PC off.
        const text = String(args.text ?? "").trim();
        if (text.length < 3) throw new Error("Say what the queue should do.");
        const res = await fetch("/api/queue247/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            taskId: typeof args.task_id === "string" && args.task_id ? args.task_id : undefined,
            tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
            from: "jarvis-chat",
          }),
        }).catch(() => null);
        const data = (await res?.json().catch(() => null)) as
          | { reply?: string; created?: { id: string; title: string; kind: string; status: string }[]; acted?: { id: string; title: string; status: string }[]; error?: string }
          | null;
        if (!res || !res.ok) throw new Error(data?.error ?? "The 24/7 Queue didn't answer. Sign in to Jarvis and try again.");
        return {
          reply: data?.reply ?? "",
          created: (data?.created ?? []).map((t) => ({ id: t.id, title: t.title, kind: t.kind, status: t.status })),
          acted: (data?.acted ?? []).map((t) => ({ id: t.id, title: t.title, status: t.status })),
          note: "Relay the queue's reply in one or two short lines. Tasks run on the server and show live in Jarvis › 24/7 Queue.",
        };
      }

      // --- the workbench ---------------------------------------------------
      // A coding agent, for the jobs one edit cannot finish. The thread lives
      // in the bridge, not in this tab, so closing the page does not end it.
      if (
        tool === "work_start" ||
        tool === "work_check" ||
        tool === "work_say" ||
        tool === "work_decide" ||
        tool === "work_finish" ||
        tool === "work_list"
      ) {
        const [{ runWorkTool }, { call }] = await Promise.all([
          import("@/lib/new-jarvis/workbench"),
          import("@/lib/new-jarvis/bridge"),
        ]);
        return runWorkTool(tool, args, { call, folder: knownFolder() }, { trust: trustRef.current });
      }

      // The services an app ships through. Run by the website, so the job never
      // stops at "that needs your PC".
      if (tool === "github" || tool === "vercel" || tool === "supabase" || tool === "cloudflare") {
        const { runDevopsTool } = await import("@/lib/new-jarvis/devops");
        return runDevopsTool(tool, args);
      }

      // A client's website: their folder, and getting it live. Run by the
      // website too, so "push Bella's site and get it live" does not stop at
      // "that needs your PC" — only the one Cloudflare screen with no API does.
      if (tool === "client_project") {
        // Client projects. A save that actually routed also KEEPS this turn's
        // pictures and clips on that client's website — the owner asked for
        // their references to be preserved, and this is the moment they exist
        // as files rather than as frames a model was shown.
        const { runClientProjectTool } = await import("@/lib/client-projects/tools");
        const out = await runClientProjectTool(args);
        const id = typeof out.id === "string" ? out.id : "";
        if (out.routed && id) {
          const { fromChatMedia, keepMedia } = await import("@/lib/client-projects/client");
          const kept = await keepMedia(id, fromChatMedia(turnRef.current.media)).catch(() => 0);
          if (kept) return { ...out, referencesKept: kept };
        }
        return out;
      }

      if (tool === "client_folder" || tool === "client_deliver") {
        const { runClientFolderTool, runClientDeliverTool } = await import("@/lib/client-folder/tools");
        return tool === "client_folder" ? runClientFolderTool(args) : runClientDeliverTool(args);
      }

      if (tool === "mcp") {
        const action = String(args.action ?? "");
        const name = String(args.server ?? "").trim();
        if (action === "list") return bridge.run("mcp/list");
        if (action === "tools") return bridge.run("mcp/tools", name ? { server: name } : {});
        if (action === "call") {
          return bridge.run("mcp/call", {
            server: name,
            tool: String(args.tool ?? ""),
            args: args.args && typeof args.args === "object" ? args.args : {},
          });
        }
        if (action === "add") {
          return bridge.run("mcp/save", {
            server: {
              name,
              command: String(args.command ?? ""),
              args: Array.isArray(args.serverArgs) ? args.serverArgs : [],
              env: args.env && typeof args.env === "object" ? args.env : {},
              cwd: String(args.cwd ?? ""),
              note: String(args.note ?? ""),
            },
          });
        }
        if (action === "remove") return bridge.run("mcp/remove", { name });
        if (action === "enable" || action === "disable") {
          return bridge.run("mcp/enable", { name, enabled: action === "enable" });
        }
        if (action === "restart") return bridge.run("mcp/restart", { name });
        throw new Error(`mcp action must be list, tools, call, add, remove, enable, disable or restart — not "${action}".`);
      }

      if (tool === "cli") {
        const action = String(args.action ?? "");
        if (action === "list") return bridge.run("cli/list");
        if (action === "install") {
          return bridge.run("cli/install", {
            name: String(args.name ?? ""),
            manager: String(args.manager ?? ""),
            pkg: String(args.pkg ?? ""),
          });
        }
        throw new Error(`cli action must be list or install — not "${action}".`);
      }

      if (tool === "birthday_add") {
        const out = addBirthday({
          name: String(args.name ?? ""),
          date: String(args.date ?? ""),
          relation: typeof args.relation === "string" ? args.relation : undefined,
          circle: typeof args.circle === "string" ? args.circle : undefined,
          notes: typeof args.notes === "string" ? args.notes : undefined,
        });
        if ("error" in out) throw new Error(out.error);
        return {
          [out.outcome]: `${out.birthday.name} — ${formatBirthday(out.birthday)}`,
          note: `${out.outcome === "updated" ? "Updated (they were already saved — no duplicate)" : "Saved"}. It's on their calendar every year and they'll be reminded on the Dashboard 2 days before, the day before and on the day. Say that in one short line.`,
        };
      }

      if (tool === "birthday_remove") {
        const gone = deleteBirthday(String(args.name ?? ""));
        if (!gone) {
          const names = getBirthdays().map((b) => b.name);
          throw new Error(names.length ? `No birthday saved for "${String(args.name ?? "")}". Saved: ${names.join(", ")}.` : "There are no birthdays saved yet.");
        }
        return { removed: `${possessive(gone.name)} birthday` };
      }

      if (isPersonaTool(tool)) {
        const { runPersonaTool } = await import("@/lib/social-personas/jarvisRun");
        return { done: await runPersonaTool(tool, args) };
      }

      if (isVideoHubTool(tool)) {
        const { runHubTool } = await import("@/lib/video-hub/jarvis");
        return { done: await runHubTool(tool, args) };
      }

      // Forms: record_set lands as cards, not as a silent write. The tool is
      // not taken away (a lane never removes one) — it is pointed at the door
      // this screen is built around, so the owner sees the profile and says
      // yes, which is what they asked for.
      if (tool === "record_set" && laneRef.current === "forms") {
        const { boardNow, proposeToProfiles } = await import("@/lib/new-jarvis/forms/useIntake");
        const { scopeBoard } = await import("@/lib/new-jarvis/forms/scope");
        const fields = (args.fields ?? {}) as Record<string, unknown>;
        const data = boardNow();
        const mine = scopeBoard(data).personal;
        const rows = Object.entries(fields)
          .map(([k, v]) => ({
            ...(mine ? { profileId: mine.id } : {}),
            profileName: mine?.name ?? "My Profile",
            kind: "person" as const,
            section: "Details",
            k: labelForKey(k) || k,
            v: String(v ?? "").trim(),
            why: String(args.because ?? "").trim() || "You said so in the Forms chat.",
          }))
          .filter((f) => f.k && f.v);
        if (!rows.length) throw new Error("Nothing to offer: say the detail and its value.");
        const { added, skipped } = proposeToProfiles(rows, data);
        return {
          offered: added.map((f) => f.k),
          ...(skipped.length ? { skipped } : {}),
          note: added.length
            ? `A card is up in front of them now, under ${mine?.name ?? "My Profile"}, with Keep it / Not that — NOT saved. Say that in one short line, and never say it is saved.`
            : `Nothing new to offer: ${skipped.join(" ")} Say that in one line.`,
        };
      }

      if (isDashboardTool(tool)) {
        const said = await runDashboardTool(tool, args);
        dash.refresh();
        return { done: said };
      }

      throw new Error(`Jarvis doesn't know how to do "${route}" yet.`);
    },
    [bridge, commit, dash],
  );

  const submit = useCallback(
    async (rawText?: string, source: Block["source"] = "typed", opts: SubmitOpts = {}) => {
      // Attachments go with what was typed, never with a voice command or a
      // job handed over by setup.
      const handed = opts.media ?? null;
      const attached = handed ?? (source === "typed" && rawText === undefined ? media : []);
      turnRef.current = { media: attached, origin: handed ? "autopilot" : "chat", blockId: "" };
      const command = (rawText ?? input).trim() || (attached.length ? "Look at what I attached." : "");
      if (!command) return;
      const runMode = opts.mode ?? mode;

      // "Watch my entire screen", typed: the browser's picker opens off this very
      // press (it refuses one asked for later), and the turn waits for the pick.
      // Said out loud there is no press to open it from, so the button comes up.
      const wantsEyes = !handed && screenWatch.get().status === "off" && asksToWatch(command);
      const sharing = wantsEyes && source === "typed" ? screenWatch.start().catch((e) => { reportCaught(e, "jarvis/watch-screen"); return false; }) : null;
      if (wantsEyes && !sharing) screenWatch.offer("Press Share my screen, pick what to show me, and I'll look.");
      if (asksToStop(command)) screenWatch.stop();
      /** The screen is part of this turn, so nothing here may answer without looking. */
      const seeing = !handed && (wantsEyes || screenWatch.get().status === "watching");

      // Which conversation this goes into. The first message of a new chat
      // opens it, named after what was asked.
      let thread = activeThreadRef.current;
      if (!thread || !threadsRef.current.some((t) => t.id === thread)) {
        thread = newThreadId();
        const now = Date.now();
        const made: Thread = { id: thread, title: titleFrom(command), createdAt: now, updatedAt: now };
        setThreads((ts) => [made, ...ts]);
        setActiveThread(thread);
        activeThreadRef.current = thread;
      } else {
        const id = thread;
        setThreads((ts) => ts.map((t) => (t.id === id ? { ...t, updatedAt: Date.now() } : t)));
      }

      // "setup" / "onboarding" / "interview" in the box picks the interview
      // back up rather than asking the model, and lands on the area it was
      // left on rather than at the beginning.
      if (source === "typed" && SETUP_COMMAND.test(command)) {
        setInput("");
        openInterviewRef.current("");
        return;
      }

      // A sentence that is plainly a video recast opens the casting sheet here,
      // with no model in the way: the reading is pure and local, so the sheet is
      // up in the same frame they pressed send (src/lib/studio/video-swap/
      // casting.ts). With a clip ATTACHED the turn goes to the agent instead and
      // the video_swap tool opens the same sheet with the clip in it — the
      // harness never hands a turn carrying pictures to a local reader.
      if (source === "typed" && !attached.length && !seeing && !opts.skipReflex) {
        const said = castingRead(command);
        if (said) {
          const block = newBlock({ command, mode: runMode, source, thread });
          setBlocks((bs) => [{ ...block, status: "done" as const, ms: 1, answer: said }, ...bs].slice(0, MAX_LIVE_BLOCKS));
          setInput("");
          return;
        }
      }

      // The reflex gets first refusal.
      //
      // Only for typed input, only when the owner has not already said "ask
      // anyway" for this exact text, and only for the two routes that settle
      // something. `wait` is advisory — pressing enter on a half-sentence is
      // the owner overruling it, and a box that refuses to submit is a box
      // people come to hate.
      if (source === "typed" && !attached.length && !seeing && !opts.skipReflex && overrideFor !== command && savedACall(reflex.route)) {
        const block = newBlock({ command, mode: runMode, source, thread });
        setBlocks((bs) => [
          {
            ...block,
            status: "done" as const,
            ms: Math.max(1, Math.round(reflex.micros / 1000)),
            answer:
              reflex.route === "answer" && reflex.best
                ? `${reflex.because}

${reflex.best.excerpt ?? ""}`.trim()
                : reflex.because,
          },
          ...bs,
        ].slice(0, MAX_LIVE_BLOCKS));
        setInput("");
        if (!opts.purpose) setTab("console");
        return;
      }

      if (source === "typed" && !opts.aside) setInput("");
      if (attached.length && !handed) setMedia([]);
      const block = newBlock({
        command,
        mode: runMode,
        source,
        thread,
        ...(attached.length ? { media: attached.map((m) => ({ kind: m.kind, name: m.name, thumb: m.thumb })) } : {}),
        ...(chatModel ? { model: chatModel } : {}),
      });
      turnRef.current.blockId = block.id;
      setBlocks((bs) => [block, ...bs].slice(0, MAX_LIVE_BLOCKS));
      // A turn typed into the main box belongs on the Chat tab. A turn BORROWED
      // by a pane does not: the pane is already drawing the steps and the gates
      // through liveChat, and switching tabs unmounts it mid-run — the Bills
      // sheet vanished the moment a question was sent. The panes that live in
      // their own apps never hit this, which is why it surfaced here first.
      if (!opts.purpose) setTab("console");

      const controller = new AbortController();
      aborts.current.set(block.id, controller);
      const history = historyFor(thread);

      // One fresh picture of the screen, for this question only. It goes to the
      // model and nowhere else: not on the block (blocks are saved), and not in
      // turnRef, where draw_image would take it as a picture to copy.
      const view: ChatMedia[] = [];
      let unseen = "";
      if (seeing) {
        try {
          if (sharing) await sharing;
          const shot = await screenWatch.look();
          if (shot) view.push({ ...(await prepareMedia(shot)), note: LIVE_VIEW_NOTE });
          else if (wantsEyes) unseen = "(My screen isn't shared yet. A Share my screen button is showing now: tell me to press it.)";
        } catch (e) {
          reportCaught(e, "jarvis/watch-look");
          patch(block.id, { note: "I couldn't get a picture of your screen for this one. Ask again, or stop and share it again." });
          unseen = "(You could not get a picture of my screen this time. Say so rather than guess what is on it.)";
        }
      }
      const { content } = buildUserContent(unseen ? `${command}\n\n${unseen}` : command, [...attached, ...view]);

      // The lane this turn belongs to (src/lib/jarvis-chat/purposes.ts). The
      // main chat has none, so nothing is off-lane here; a turn borrowed by
      // the Video or Website studio carries theirs, which changes what it
      // reaches for first and makes an off-lane ACT stop and ask.
      const purpose = purposeById(opts.purpose);
      laneRef.current = opts.purpose;

      const outcome = await runBlock(
        {
          command,
          mode: runMode,
          history,
          content,
          trust: trustRef.current,
          allowed: allowedRef.current,
          offLane: (tool) => isOffLane(purpose, tool),
        },
        {
          signal: controller.signal,
          update: (p) => patch(block.id, p),
          think: async (messages) => {
            const ask = {
              // Names of the Life Record fields filled in, never their values,
              // so Jev can fill a form box from them (src/lib/new-jarvis/savedFields.ts).
              saved: savedFields(getRecord()),
              mode: runMode,
              purpose: purpose.id,
              capabilities: bridge.health.paired ? bridge.health.capabilities ?? {} : {},
              ownerName: profile?.name ?? "",
              folder: bridge.health.paired ? knownFolder() : "",
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              // The owner's backend checklist (in Profile), followed on every build.
              checklist: readChecklistPrompt(),
              // Saved birthdays, so "when is Mom's birthday?" answers and a
              // re-add updates instead of duplicating.
              // And who people ARE: one identity each, from Profiles, the
              // people this command names first (src/lib/identity).
              // And how they write and speak, from the samples in Profiles, so
              // anything drafted for them sounds like them (lib/profiles/style).
              context: [identityDigest(identityCardsNow(), command, 4500), styleDigest(profileNodesNow(), command), birthdayDigest(getBirthdays())].filter(Boolean).join("\n\n"),
            };
            const post = async (body: Record<string, unknown>) => {
              const res = await fetch("/api/new-jarvis/agent", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify(body),
              });
              // A timeout page or a crash is HTML, not JSON — say what it means.
              const data = (await res.json().catch(() => null)) as ({ error?: string } & Record<string, unknown>) | null;
              if (!data) throw new Error(plainSiteError(res.status));
              if (!res.ok) throw new Error(data.error ?? plainSiteError(res.status));
              return data;
            };

            // Which brain thinks is the ladder's call, not this component's
            // (src/lib/jarvis-brain). Both rungs get exactly the same
            // instructions and the same tools, so a step down changes who
            // answers and nothing else about the job.
            //
            // This used to be an `if`: the owner's plan, and the cloud only
            // when the PC was off. A PC that was ON but whose Claude was not
            // signed in — or was over its limit — threw that at the owner and
            // ended the turn, with a working cloud brain one call away. A turn
            // now only fails when NEITHER brain can answer.
            const plan: RungRunner = async (rung) => {
              if (!planBrainReady(bridge.health)) throw new Error(planBrainWhy(bridge.health) || "The PC helper isn't answering.");
              // Prepared on the server because the PC brain needs the same
              // instructions and tool list the cloud one builds — and it needs
              // no key, so it works when the cloud cannot think at all.
              // Sent with the messages so the fast lane (Jev clicks, reads
              // after a click) can answer this step without the PC thinking.
              const prepared = await post({ ...ask, messages, prepare: true });
              if (prepared.toolCall) return prepared as BrainReply;
              return (await bridge.run("brain/claude", {
                system: prepared.system,
                tools: prepared.tools,
                messages,
                ...(rung.model ? { model: rung.model } : {}),
              })) as BrainReply;
            };

            // A model on the owner's own graphics card. It answers in WORDS and
            // drives no tools, and that is deliberate: a 4B abliterated build
            // does not follow this app's tool protocol reliably, and a
            // half-made tool call does real work wrongly. So a local pick is a
            // conversation, and a turn that needs tools steps to a rung that
            // has them — out loud, with the note saying why.
            const local: RungRunner = async (rung) => {
              // NO `prepare` round-trip, deliberately. The server builds the
              // system prompt for the other rungs, but asking it would post
              // these messages to the hub before the GPU ever saw them — and
              // the group this pick sits in promises "nothing leaves the
              // machine". It would also be the slowest part of the turn, for a
              // tool list this rung cannot use anyway.
              const system =
                "You are Jarvis, the owner's assistant, thinking on their own computer. " +
                "Answer in words, briefly and plainly. You have no tools on this rung: if " +
                "something genuinely needs one, say so in a sentence instead of pretending.";
              return localBrain({ system, messages })(rung);
            };

            const answer = await askBrain({
              model: chatModel,
              // Picked by hand = tried, so a lapsed sign-in is SAID. Skipping the rung
              // answered from the cloud and told the owner to pick what they had picked.
              planReachable: planBrainReady(bridge.health) || isSubscription(chatModel),
              // Not a cached probe. The owner picking a local model IS the
              // signal to try it; if Bionic is closed the attempt fails with
              // the real reason ("Bionic isn't answering on this PC") and the
              // ladder steps down saying so. A stale "reachable" flag would
              // instead hide the pick with no explanation.
              localReachable: isLocal(chatModel),
              plan,
              local,
              cloud: async (rung) => (await post({ messages, ...ask, ...(rung.model ? { model: rung.model } : {}) })) as BrainReply,
              // Said while the turn is still running, not revealed at the end.
              onNote: (note) => patch(block.id, { note }),
            });
            return answer as never;
          },
          runTool,
          askGate: (gate: Gate) =>
            new Promise<boolean | "always">((resolve) => {
              gateResolvers.current.set(block.id, resolve);
            }),
          remember,
        },
      );

      aborts.current.delete(block.id);
      gateResolvers.current.delete(block.id);
      // The round trip the Reactor reports. Stopped HERE rather than inside
      // the voice hook, because the hook only learns an answer exists when it
      // starts reading it aloud — which on a long answer is seconds later, and
      // would turn an honest latency into a flattering one.
      if (source === "voice") voice.markAnswered();

      // Only the answer is spoken. Reading a failure aloud in a calm voice is
      // how you end up believing a job succeeded.
      if (outcome.status === "done" && outcome.answer && source === "voice") {
        void voice.speak(outcome.answer);
      } else if (outcome.status === "done" && outcome.answer) {
        if (voice.listening) voice.setState("waiting");
      } else if (voice.listening) {
        voice.setState("waiting");
      }
      void bridge.refresh();
    },
    [bridge, chatModel, historyFor, input, media, mode, overrideFor, patch, profile?.name, reflex, remember, runTool, voice],
  );

  useEffect(() => {
    submitRef.current = (text, source, opts) => void submit(text, source, opts);
  }, [submit]);

  // Work handed in from elsewhere in Jarvis (src/lib/new-jarvis/askEvent.ts).
  //   • An Improvements idea's "Start in chat": the prompt lands in the chat
  //     box for the person to read and send — never sent on their behalf.
  //   • Camera Autopilot's "Do it": the person already said yes on the card,
  //     so it runs now, in Do mode, with the photo attached — the same agent
  //     and tools as anything typed here.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const ask = parseAsk((e as CustomEvent<unknown>).detail);
      if (!ask) return;
      if (!ask.send) {
        setInput(ask.text);
        window.setTimeout(() => document.querySelector<HTMLTextAreaElement>(".nj-command textarea")?.focus(), 60);
        return;
      }
      void (async () => {
        const prepared = await Promise.all((ask.files ?? []).map((f) => prepareMedia(f).catch(() => null)));
        const handed = prepared.filter((m): m is ChatMedia => Boolean(m));
        submitRef.current(ask.text, "typed", {
          mode: ask.mode ?? "do",
          skipReflex: true,
          media: handed,
          ...(ask.purpose ? { purpose: ask.purpose } : {}),
        });
      })();
    };
    window.addEventListener(ASK_EVENT, onAsk);
    // A mockup picked in the board over this chat: the pick is the yes.
    const onPick = async (e: MessageEvent) => {
      const { pickAsk, readPick } = await import("@/lib/new-jarvis/mockupPick");
      const pick = readPick(e, window.location.origin);
      if (!pick) return;
      const files: File[] = [];
      if (pick.image) {
        // Without the picture the brief still says which mockup won.
        const blob = await fetch(pick.image).then((r) => r.blob()).catch(() => null);
        if (blob) files.push(new File([blob], "picked-mockup.png", { type: blob.type }));
      }
      setBuilder(null);
      setBuilderMin(false);
      askJarvis({ text: pickAsk(pick), files, send: true, mode: "do" });
    };
    window.addEventListener("message", onPick);
    return () => {
      window.removeEventListener(ASK_EVENT, onAsk);
      window.removeEventListener("message", onPick);
    };
  }, []);

  // A lapsed sign-in, from anywhere — a draw that fell back to the local card,
  // a brain that refused, a badge he pressed. It arrives as a popup with the
  // real login screen in it, never as an error in a message he can do nothing
  // with. See src/lib/signin/.
  const [signIn, setSignIn] = useState<SignInRequest | null>(null);
  // Closed with a session still out: a chip stays until it is really signed in.
  // Closing the card is not allowed to be how the problem disappears — and nor
  // is a second service's chip replacing the first one's.
  const [signInLeft, setSignInLeft] = useState<SignInRequest[]>([]);
  useEffect(() => {
    const onSignIn = (e: Event) => {
      const ask = parseSignInAsk((e as CustomEvent).detail);
      if (ask) {
        setSignIn(ask);
        setSignInLeft((was) => was.filter((a) => a.id !== ask.id));
      }
    };
    window.addEventListener(SIGNIN_EVENT, onSignIn);
    return () => window.removeEventListener(SIGNIN_EVENT, onSignIn);
  }, []);

  const answerGate = useCallback(
    (id: string, yes: boolean | "always") => {
      const resolve = gateResolvers.current.get(id);
      if (!resolve) {
        // The run that opened this gate is gone — the component remounted
        // under it. Nothing is waiting on the answer any more, so the honest
        // thing is to close the block as stopped rather than leave a pair of
        // buttons that do nothing when pressed.
        patch(id, { status: "stopped", gate: null, error: "This run was interrupted before you answered." });
        return;
      }
      resolve(yes);
      gateResolvers.current.delete(id);
    },
    [patch],
  );

  const stop = useCallback((id: string) => {
    aborts.current.get(id)?.abort();
    gateResolvers.current.get(id)?.(false);
    gateResolvers.current.delete(id);
  }, []);

  // --- what is waiting for him ---------------------------------------------
  // Nothing that needs a yes is left inside a message to be scrolled past
  // (owner, 2026-12-15). Gates and proposed memories go to one popup over the
  // conversation; see lib/new-jarvis/approvals.ts.
  //
  // Forms' cards come here too (owner, 2026-12-24: *"the accept or deny for
  // entries and deletions should be only 1 and it should be a popup in the
  // chat. i had to go search to find it before"*). They used to be answered in
  // a section of the Forms page, which is the searching he meant: a detail he
  // had just dictated was waiting below the fold. One queue, one popup, over
  // whatever he is looking at.
  const approvals = useMemo(
    () => pendingApprovals(blocks, store?.proposals ?? [], intake.pending),
    [blocks, store?.proposals, intake.pending],
  );
  /** The Desk column is on screen: the chat, and room beside it. */
  // The bench takes the side column; what needs an answer pops up over it.
  const desk = deskWide && tab === "console" && !benchShown;
  /** Too narrow to share a screen with the chat: the board keeps the whole one. */
  const benchBoard = builder && !builderMin && !builderFull && roomy && tab === "console" ? { name: builder.name, kind: builder.kind ?? "App Builder" } : null;

  /** Keep it / take it off — answered on the popup, written by Profiles. */
  const answerProfileCard = useCallback(
    (factId: string, yes: boolean): string => {
      const fact = intake.pending.find((f) => f.id === factId);
      if (!fact) return "That one is already answered.";
      if (yes) {
        intake.keep(fact);
        forms.refreshBoard();
        return fact.op === "remove"
          ? `Taken off ${fact.profileName}. You can put it back in Profiles under "Changed today".`
          : `Saved to ${fact.profileName} › ${fact.section}.`;
      }
      intake.drop(fact);
      return fact.op === "remove" ? `Left alone — it stays on ${fact.profileName}.` : "Dropped, and not saved.";
    },
    [forms, intake],
  );

  const answerGateFromPopup = useCallback(
    (id: string, yes: boolean | "always") => {
      answerGate(id, yes);
      return yes === false ? "Refused — Jarvis stopped there." : yes === "always" ? "Allowed, and it won't ask again for that kind." : "Allowed — carrying on.";
    },
    [answerGate],
  );

  /** Keep a proposed memory for real, or let it go. Either way it leaves the queue. */
  const answerMemory = useCallback(
    async (proposalId: string, keep: boolean): Promise<string> => {
      const current = loadJarvis();
      const proposal = current.proposals.find((p) => p.id === proposalId);
      commit(withoutProposal(current, proposalId));
      if (!proposal) return "That one is already answered.";
      if (!keep) return "Forgotten — it was not saved.";
      const input = memoryFromProposal(proposal);
      try {
        const res = await fetch("/api/jarvis/memory/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memories: [input] }),
        });
        const data = (await res.json()) as { available?: boolean; saved?: number; embedded?: boolean };
        if (data.available && data.saved) return data.embedded ? "Saved to memory and indexed." : "Saved to memory (word search only).";
      } catch {
        /* no database reachable — fall through to this device */
      }
      // Never silently lose it: the device's own store is the honest fallback.
      commit(addMemory(withoutProposal(loadJarvis(), proposalId), input));
      return "Saved on this device — the memory database wasn't reachable.";
    },
    [commit],
  );

  // Panes elsewhere in Jarvis borrow this agent rather than grow a second one
  // (src/lib/new-jarvis/liveChat.ts says why). They speak through askJarvis
  // and listen here, so a run they started shows its steps and its gate where
  // they are standing. Publishing is all this costs.
  useEffect(() => {
    publishChat({ blocks, answerGate, stop });
  }, [blocks, answerGate, stop]);
  useEffect(() => clearChat, []);

  /** The PC's local agent as the key rows need it (onboarding and Profile › Connections). */
  const keysBridge = useMemo<OnboardingBridge>(
    () => ({
      connected: bridge.health.up && bridge.health.paired,
      files: bridge.health.up && bridge.health.paired && bridge.health.capabilities?.files === true,
      browser: bridge.health.up && bridge.health.paired && bridge.health.capabilities?.browser === true,
      run: bridge.run,
    }),
    [bridge.health.up, bridge.health.paired, bridge.health.capabilities?.files, bridge.health.capabilities?.browser, bridge.run],
  );
  /** "Jarvis, do it": straight to the super-agent, in Do mode, past the reflex — a job, not a question. */
  const askAgent = useCallback((task: string) => {
    // A cloud job needs the cloud brain; a local harness would hide the block.
    setChatModel("");
    setTab("console");
    window.location.hash = "console";
    submitRef.current(task, "typed", { mode: "do", skipReflex: true });
  }, [setChatModel]);

  // The tab lives in the hash, so reload and back land where the owner was.
  useEffect(() => {
    const read = () => {
      // Links from before there was one Jarvis say ?tab=plugins, or name a
      // surface that is a panel now. Both land where that thing lives.
      // `armory` was the Toolbox tab's name until 2026-12-23; `architect` and
      // `site-errors` were rail entries the owner had removed. All three land
      // somewhere real rather than on the Dashboard by accident.
      const legacy: Record<string, string> = { chat: "console", memory: "dashboard", record: "dashboard", profile: "dashboard", routines: "dashboard", armory: "tools", architect: "console", "site-errors": "queue" };
      const fromQuery = new URLSearchParams(window.location.search).get("tab") ?? "";
      const raw = window.location.hash.replace("#", "") || fromQuery;
      const h = legacy[raw] ?? raw;
      // A shareable way back into setup: /apps/jarvis#setup
      if (h === "iphone") {
        setIphoneGuide(true);
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        return;
      }
      if (h === "birthdays") {
        setBirthdaysOpen(true);
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        return;
      }
      // Profile › Connections, optionally one row open: /apps/jarvis#connections/youtube
      if (h === "connections" || h.startsWith("connections/")) {
        setTab("dashboard");
        openConnections(h.split("/")[1] || undefined);
        window.history.replaceState(null, "", window.location.pathname + window.location.search + "#dashboard");
        return;
      }
      if (h === "setup" || h === "onboarding" || h === "interview") {
        openInterviewRef.current("");
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        return;
      }
      // A tab may address something inside itself after a slash — Studio does,
      // with #studio/workflows — so the tab is the part before the first one.
      // The connections case above handles its own prefix and has returned by
      // here; this is the general rule for the rest.
      // A thread link from Chat, Client Review or a notification:
      // #harness/<id> opens that thread in the viewer.
      const linked = harnessFromHash(h);
      if (linked.harness) {
        setTab("console");
        setHarnessThread(linked.threadId);
        return;
      }
      const head = h.split("/")[0];
      if (isTab(head)) {
        setTab(head);
        return;
      }
      // A tab may also put section anchors in the hash so its own feature rail
      // scrolls: Forms writes #forms-fill, #forms-profiles. Those are not tab
      // names, and before this the next reload landed on the Dashboard with
      // the owner's page gone. The anchor still works; the tab comes from the
      // part before the first dash, and only when that names a real tab.
      const section = head.split("-")[0];
      if (isTab(section)) setTab(section);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  /** Close the thread sheet without leaving the Chat tab. */
  const closeHarnessThread = useCallback(() => {
    setHarnessThread("");
    window.history.replaceState(null, "", "#console");
  }, []);

  const go = useCallback((id: TabId) => {
    setTab(id);
    window.location.hash = id;
    setMoreOpen(false);
    // A find belongs to the board it was typed on, not to the next one.
    setBoardFind("");
    // What the self-audit's "nobody opens this" finding is measured from.
    // Device-local on purpose: a phone that never opens Studio must not teach
    // the auditor that the laptop never opens Studio either.
    noteOpened(id);
    // "Last used" on the Deck. The Dashboard itself is where that row lives,
    // so returning to it is not a launch worth listing.
    if (id !== "dashboard") noteLaunch("tab", id, TABS.find((t) => t.id === id)?.label ?? id);
  }, []);

  /** An update row naming a tab. Strings, because the feed predates this rail. */
  const goByName = useCallback(
    (name: string) => {
      // The feed's older ids point at surfaces that are now panels rather than
      // tabs. Memory is the Dashboard now, and so is a pending action.
      if (name === "iphone") {
        setIphoneGuide(true);
        return;
      }
      // Client Review is an App plugin: its notifications open the app itself.
      if (name === "clients") {
        window.open("/apps/client-review", "_blank", "noopener");
        return;
      }
      // "chat" is the cloud conversation; do not leave it behind a harness.
      if (name === "chat") setChatModel("");
      const mapped = name === "memory" ? "dashboard" : name === "chat" ? "console" : name;
      if (isTab(mapped)) go(mapped);
    },
    [go, setChatModel],
  );

  const running = blocks.some((b) => b.status === "running" || b.status === "waiting");
  /** The open conversation, oldest first — the order a chat reads in. */
  const chatBlocks = useMemo(
    () => (activeThread ? blocks.filter((b) => b.thread === activeThread).reverse() : []),
    [blocks, activeThread],
  );
  const chatBuild = useMemo(() => benchBuild(chatBlocks), [chatBlocks]);
  const visiting = TOP.some((t) => t.id === tab) ? null : TABS.find((t) => t.id === tab) ?? null;

  // The rail's light slides to whichever entry is current. Measured rather
  // than computed, because the borrowed slot and the core change the stack.
  const railRef = useRef<HTMLElement>(null);
  const [beam, setBeam] = useState<React.CSSProperties>({ opacity: 0 });
  /*
    Under 768px the rail lies along the bottom instead of down the left edge —
    87 of a phone's 390px, permanently, was 22% of the screen spent on eleven
    words — so the light has to travel the other axis. Measured from the same
    element either way; only which offset it reads changes.
  */
  const [railRow, setRailRow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setRailRow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  useLayoutEffect(() => {
    const on = railRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!on) return setBeam({ opacity: 0 });
    setBeam(
      railRow
        ? { opacity: 1, transform: `translateX(${on.offsetLeft + 6}px)`, width: on.offsetWidth - 12 }
        : { opacity: 1, transform: `translateY(${on.offsetTop + 6}px)`, height: on.offsetHeight - 12 },
    );
    // On a phone the rail is a row that scrolls sideways, so the tab you are
    // on can sit half off the right edge — which reads as a broken bar rather
    // than as a bar with more in it. Bring it into view.
    if (railRow) on.scrollIntoView({ inline: "center", block: "nearest" });
  }, [tab, visiting?.id, railRow]);
  // The capability tally moved into the dock, which is the only thing that
  // reads it now.

  return (
    <div className="nj nj-hud" data-skin="hud">
      {/* The first tab stop: past the rail, the top bar and the dock, straight
          to the section that is open. */}
      <a href="#nj-main" className="nj-skip">
        Skip to this section
      </a>
      {/* Facts noticed in a conversation — here rather than inside the chat tab,
          so a batch a Claude Code session queued is seen wherever the owner is. */}
      <CaptureHost />
      {iphoneGuide && <IphoneGuide camera={camera} onClose={() => setIphoneGuide(false)} />}
      {birthdaysOpen && <BirthdaysSheet onClose={() => setBirthdaysOpen(false)} />}
      {interview !== null && (
        <InterviewPopup start={interview || undefined} onClose={() => setInterview(null)} />
      )}
      {setupStep && (
        <Onboarding
          start={setupStep}
          onClose={() => {
            setSetupStep(null);
            setup.refresh();
          }}
          go={goByName}
          store={store}
          commit={commit}
          onProfileChanged={reload}
          setup={setup}
          brain={chatModel}
          onBrain={setChatModel}
          bridge={keysBridge}
          ask={askAgent}
        />
      )}
      {/* The living background: a breathing galaxy, modeled in Blender
          (tools/jarvis-world), behind Chat, Dashboard, Settings and the rest —
          but not Studio or App plugins, which have their own look (it pauses
          there). It talks along with Talk. The old canvas field stands in
          wherever WebGL cannot. */}
      <div className={`nj-field ${galaxyOff ? "is-off" : ""}`} aria-hidden>
        <WorldField
          busy={running}
          anchorRef={mainRef}
          voice={{ analyser: voice.analyser, state: voice.state }}
          hidden={galaxyOff}
          fallback={<HudField originRef={coreRef} busy={running} />}
        />
      </div>

      <header className="nj-top flex shrink-0 items-center gap-2.5 px-3 py-2">
        {/* Jarvis is the home now that the hub's front page is gone, so this
            steps back to wherever you came from and otherwise opens the one
            page every app belongs to: App plugins. */}
        <Link href="/apps/jarvis?tab=plugins" data-back className="nj-top__back">
          <Icon.ArrowLeft width={16} height={16} />
          <span>Apps</span>
        </Link>
        <span className="nj-wordmark">Jarvis</span>
        <span className="nj-status" data-busy={running || undefined}>
          <i aria-hidden />
          {running ? "Working" : "Standing by"}
        </span>
        <span className="hidden truncate text-[15px] text-ink-muted md:inline">
          {profile ? `${profile.name}'s assistant` : "your assistant"}
        </span>
      </header>

      <div className="nj-body flex min-h-0 flex-1">
        <nav ref={railRef} aria-label="Sections" className="nj-rail">
          <button
            ref={coreRef}
            type="button"
            className="nj-rail__core"
            onClick={() => go("dashboard")}
            title="Jarvis — your Dashboard"
            aria-label="Jarvis — your Dashboard"
          >
            <Reactor busy={running} size={36} />
            <span className="nj-rail__label">Jarvis</span>
          </button>
          <span className="nj-rail__beam" style={beam} aria-hidden />

          {TOP.map((t) => (
            <RailButton
              key={t.id}
              tab={t}
              on={tab === t.id}
              onClick={() => go(t.id)}
              badge={
                t.id === "console" && running
                  ? "live"
                  : t.id === "dashboard" && updates.unread > 0
                    ? "unread"
                    : null
              }
            />
          ))}

          {/* A section opened from More borrows a slot while it is open. */}
          {visiting && <RailButton key={`v-${visiting.id}`} tab={visiting} on onClick={() => setMoreOpen(true)} visiting />}

          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            title="More sections"
            className="nj-rail__btn nj-rail__more"
            data-open={moreOpen || undefined}
          >
            <Icon.Menu width={16} height={16} />
            <span className="nj-rail__label">More</span>
            {queue.counts.wip > 0 && <span className="nj-pip nj-pip-wip absolute right-1.5 top-1.5" aria-hidden />}
          </button>
        </nav>

        {/* Read my screen, reached from the chat bar. ScreenScan is a plain
            panel with no close of its own — the Dashboard renders it inline —
            so the dismissal lives out here rather than being bolted into a
            component another surface depends on. It is NOT closed on save:
            the panel's own result is the confirmation that something was
            kept, and whisking it away would be the one moment the owner most
            wants to read. */}
        {scanning && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Read my screen"
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setScanning(false);
            }}
          >
            <div className="mt-10 w-full max-w-[min(94vw,34rem)]">
              <div className="mb-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setScanning(false)}
                  className="rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-ink-muted transition hover:text-ink"
                >
                  Close
                </button>
              </div>
              <ScreenScan />
            </div>
          </div>
        )}

        {/* The casting sheet, laid over the chat when a sentence asks to recast
            a clip. Always mounted: the sheet is what the turn's answer IS. */}
        <CastingHost />

        {builder && (
          <AppBuilderSheet
            view={builder}
            minimized={builderMin}
            dock={benchBoard ? benchStage : null}
            // From full screen, back means back beside the chat.
            onMinimize={() => (builderFull && roomy && tab === "console" ? setBuilderFull(false) : setBuilderMin(true))}
            onRestore={() => setBuilderMin(false)}
            onClose={() => {
              setBuilder(null);
              setBuilderMin(false);
            }}
          />
        )}

        {moreOpen && (
          <MoreSheet
            current={tab}
            queued={queue.counts.wip}
            forms={formsWaiting}
            onPick={(id) => go(id)}
            onClose={() => setMoreOpen(false)}
          />
        )}

        <main
          id="nj-main"
          ref={mainRef}
          tabIndex={-1}
          className="relative flex min-w-0 flex-1 flex-col"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            if (!dropping) setDropping(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
          }}
          onDrop={(e) => {
            setDropping(false);
            // The command line takes its own drops; this is everywhere else.
            if (e.nativeEvent.defaultPrevented) return;
            const files = Array.from(e.dataTransfer.files);
            if (!files.length) return;
            e.preventDefault();
            addFiles(files);
            // An attachment is for the cloud conversation; a harness thread
            // has no composer that could take it.
            setChatModel("");
            if (tab !== "console") go("console");
          }}
        >
          {dropping && (
            <div className="nj-drop" aria-hidden>
              <div className="nj-drop__ring">
                <Icon.Upload width={22} height={22} />
                <span>Drop to hand it to Jarvis</span>
                <small>pictures · video · audio</small>
              </div>
            </div>
          )}
          {/* No command bar across the top (owner's ask, Oct 2026): Chat has its
              own composer and Studio its own, each with a mic. */}
          {mediaError && tab !== "console" && (
            <p className="border-b border-line bg-panel px-4 py-1.5 text-[11px] text-amber-300">{mediaError}</p>
          )}

          {/* The phone-only strip that used to stand in for the missing right
              column is gone with the column itself. Both facts it carried now
              live in the dock across the bottom, at every width — which means
              the phone and the laptop finally show the same thing in the same
              place instead of two layouts that drift apart. */}

          <div
            key={tab === "photos" ? "folders" : tab}
            className={`nj-resolve min-h-0 flex-1 ${
              tab === "console"
                ? "njc-room flex overflow-hidden"
                : "nj-read overflow-y-auto"
            }`}
          >
            {/* The Dashboard is its own column layout and owns its scrolling,
                so it sits outside the shared scroll container. */}
            {tab === "dashboard" && store ? (
              <DashboardPanel
                vault={vault}
                improve={improve}
                updates={updates}
                store={store}
                profile={profile}
                commit={commit}
                reminders={dash.reminders.queue}
                onDismissReminder={dash.reminders.dismiss}
                bridgeUp={bridge.health.up && bridge.health.paired}
                queue={queue}
                go={goByName}
                ownerName={onboarding.about.call || profile?.name || onboarding.about.name || undefined}
                setup={setup}
                onOpenSetup={setSetupStep}
                events={widgetEvents}
                camera={camera}
                jarvisProfile={jarvisProfile}
                keysBridge={keysBridge}
                ask={askAgent}
              />
            ) : tab === "console" ? (
              <>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <ChatView
                threads={threads}
                active={activeThread}
                blocks={chatBlocks}
                paired={bridge.health.paired && bridge.health.up && !bridge.health.settingUp}
                pc={(variant) => <PcConnect health={bridge.health} ready={bridge.ready} refresh={bridge.refresh} variant={variant} />}
                notice={mediaError || browserError || undefined}
                above={
                  goalFor !== null ? (
                    <GoalCheck
                      key={goalFor}
                      text={goalFor}
                      topic={topicOf(goalFor)}
                      onClose={() => setGoalFor(null)}
                      onUse={(prompt) => {
                        setInput(prompt);
                        setGoalFor(null);
                      }}
                    />
                  ) : input.trim() ? (
                    <ReflexStrip
                      reflex={reflex}
                      onAccept={() => {
                        setOverrideFor("");
                        void submit();
                      }}
                      onAnyway={() => {
                        setOverrideFor(input.trim());
                        setTimeout(() => submitRef.current(input.trim(), "typed"), 0);
                      }}
                    />
                  ) : undefined
                }
                composer={{
                  value: input,
                  onChange: setInput,
                  onSubmit: () => void submit(),
                  mode,
                  onMode: setMode,
                  trust,
                  onTrust: chooseTrust,
                  voiceState: voice.state,
                  heard: voice.heard,
                  micSupported: voice.supported,
                  // Start / stop: one request, then the microphone goes off.
                  onMic: () => void hub?.tap(),
                  voiceSlot: <ChatVoiceButton busy={running} />,
                  busy: chatBlocks.some((b) => b.status === "running" || b.status === "waiting"),
                  model: chatModel,
                  onModel: setChatModel,
                  media,
                  onFiles: addFiles,
                  onRemoveMedia: (id) => setMedia((list) => list.filter((m) => m.id !== id)),
                  preparing,
                  onEnhance: () => setGoalFor(input),
                  goalHint: goalTopic && goalFor === null ? TOPIC_LABEL[goalTopic] : null,
                  paired: bridge.health.paired && bridge.health.up,
                  onBrowser: () => void openBrowser(),
                  onScan: () => setScanning(true),
                  onWatch: shareScreen,
                  onForms: () => {
                    setFormsOpen(true);
                    if (forms.idle) void forms.scan();
                  },
                  focus,
                  focusOptions,
                  onFocus: chooseFocus,
                }}
                onFix={(fix) => void runFix(fix)}
                onNew={() => setActiveThread(null)}
                onSelect={setActiveThread}
                onRename={(id, title) => setThreads((ts) => ts.map((t) => (t.id === id ? { ...t, title } : t)))}
                onDelete={(id) => {
                  // Stop anything still running in it, then let it go.
                  for (const b of blocksRef.current) if (b.thread === id) aborts.current.get(b.id)?.abort();
                  setBlocks((bs) => bs.filter((b) => b.thread !== id));
                  setThreads((ts) => ts.filter((t) => t.id !== id));
                  if (activeThreadRef.current === id) setActiveThread(null);
                }}
                onAnswerGate={answerGate}
                onRerun={(b) => void submit(b.command, b.source)}
                onStop={stop}
              />
              </div>
              <ChatBench
                board={benchBoard}
                stage={setBenchStage}
                onFull={() => setBuilderFull(true)}
                onCloseBoard={() => setBuilder(null)}
                build={chatBuild}
                paired={bridge.health.paired && bridge.health.up}
                onChange={() => document.querySelector<HTMLTextAreaElement>(".njc-composer textarea")?.focus()}
                onShown={setBenchShown}
              />
              {desk ? (
                <DeskPanel
                  approvals={approvals}
                  onGate={answerGateFromPopup}
                  onMemory={answerMemory}
                  onProfile={answerProfileCard}
                  onOpenProfile={(id) => setOpenProfile(id)}
                />
              ) : null}
              </>
            ) : tab === "queue" ? (
              // Also ahead of the gate. The board reads the repo and, for the
              // one signal that needs it, a store it treats as optional — so
              // it can draw itself fully while the dashboard is still loading.
              <QueueBoard queue={queue} />
            ) : tab === "forms" ? (
              <FormsTab
                a={forms}
                paired={bridge.health.paired && bridge.health.up}
                onOpenAssistant={() => setFormsOpen(true)}
                onOpenProfiles={() => go("profiles")}
                onBridgeRefresh={bridge.refresh}
              />
            ) : !store ? (
              <div className="p-6 text-xs text-ink-muted">Loading your things…</div>
            ) : (
              <>
                {(tab === "folders" ||
                  tab === "profiles" ||
                  tab === "memory" ||
                  tab === "photos") && (
                  <Recall section={tab} onSection={(s) => go(s as TabId)} />
                )}
                {/*
                  Lists and the calendar are Jarvis's own panels rather than
                  Dashboard screens, so they get the one bar here (owner, Dec 6
                  2026: "yes, all tabs"). Finding narrows the board in place —
                  neither store is in the account-wide text search — and an
                  instruction or a question goes to the ONE agent through
                  askJarvis, the same door every other pane borrows.
                */}
                {tab === "lists" && (
                  <div className="p-3">
                    <JarvisBar
                      lane={{
                        id: "lists",
                        placeholder: [
                          "Ask Jarvis — find anything, add to a list, or ask for help…",
                          "Ask Jarvis — find or add…",
                        ],
                        tries: ["milk", "add milk to the shopping list", "how do shared lists work?"],
                        find: { kind: "live", run: setBoardFind },
                      }}
                      people={[]}
                      vocab={[]}
                      working={false}
                      onAgent={(text) => askJarvis({ text, send: true })}
                    />
                    <ListsBoard query={boardFind} />
                  </div>
                )}
                {tab === "calendar" && (
                  <>
                    <div className="px-3 pt-3">
                      <JarvisBar
                        lane={{
                          id: "calendar",
                          placeholder: [
                            "Ask Jarvis — find anything, move an event, or ask for help…",
                            "Ask Jarvis — find or move…",
                          ],
                          tries: ["dentist", "move the dentist to Friday", "what's on next week?"],
                          find: { kind: "live", run: setBoardFind },
                        }}
                        people={[]}
                        vocab={[]}
                        working={false}
                        onAgent={(text) => askJarvis({ text, send: true })}
                      />
                    </div>
                    <CalendarTab store={store} commit={commit} dashboard={dash.events} onDashboard={dash.setEvents} onBirthdays={() => setBirthdaysOpen(true)} query={boardFind} />
                  </>
                )}
                {tab === "inbox" && <InboxTab store={store} commit={commit} profile={profile} />}
                {tab === "websites" && <Websites inbox={websiteInbox} />}
                {tab === "studio" && (
                  <StudioRoot store={store} commit={commit} profile={profile} onDashboardChanged={dash.refresh} />
                )}
                {tab === "skills" && (
                  <>
                    <section className="mb-3 rounded-xl border border-line bg-panel p-3" aria-label="Sync to every device">
                      <h2 className="mb-2 text-xs font-semibold text-ink">Skills on every device</h2>
                      <SyncStatusPanel />
                    </section>
                    <SkillsLibrary chromeless />
                  </>
                )}
                {tab === "toolbox" && (
                  <ToolboxHome
                    envKeys={envKeys}
                    capabilities={bridge.health.capabilities ?? {}}
                    bridgeUp={bridge.health.up && bridge.health.paired}
                    go={(id) => goByName(id)}
                  />
                )}
                {tab === "tools" && (
                  <ArmoryTab bridge={bridge.health.capabilities ?? {}} bridgeUp={bridge.health.up && bridge.health.paired} />
                )}
                {tab === "calls" && (
                  <div className="p-3">
                    <div className="mx-auto max-w-xl">
                      <Telephony updates={updates.updates} lastSeenAt={updates.seenAt} />
                    </div>
                  </div>
                )}
                {tab === "passwords" && (
                  <div className="p-3">
                    <div className="mx-auto max-w-xl">
                      <PasswordVault />
                    </div>
                  </div>
                )}
                {tab === "router" && (
                  <RouterTab
                    capabilities={bridge.health.capabilities ?? {}}
                    bridgeUp={bridge.health.up && bridge.health.paired}
                  />
                )}
                {/* The same app as /apps/projects-timeline — Self-Improving Apps,
                    which holds the old timeline as its History section. Two
                    front doors, one app. */}
                {tab === "timeline" && <SelfImprovingApp chromeless />}
                {tab === "plugins" && <PluginsTab onDashboard={() => go("dashboard")} />}
                {/* SettingsTab's `go` is typed against the OLD shell's tab
                    union, which is a superset of this one for the ids it
                    actually sends. Narrowed through the same name check the
                    hash router uses rather than cast blindly. */}
                {tab === "settings" && (
                  <SettingsTab go={((t: string) => goByName(t)) as never} updates={updates} camera={camera} />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* The column's two jobs, re-housed. The dock is one line across the
          full width instead of 300px down the side of every block; the orb is
          the voice UI as an object that floats over the console rather than a
          panel parked where you never look. */}
      <StatusDock
        voice={voice}
        voiceSlot={tab !== "console" ? <ChatVoiceButton size="sm" busy={running} /> : undefined}
        health={bridge.health}
        ready={bridge.ready}
        hasToken={bridge.hasToken}
        onPair={(t) => void bridge.pair(t)}
        onUnpair={bridge.unpair}
        onRefresh={bridge.refresh}
        running={blocks.filter((b) => b.status === "running" || b.status === "waiting").length}
        queued={queue.counts.wip}
        onQueue={() => go("queue")}
      />


      {/* The Form Assistant: a drawer down the right of the surface, not a
          modal and not a page. A modal would cover the thing being filled,
          and the owner needs to watch the boxes fill while reading the panel
          that says what went in them. It stays mounted when collapsed so a
          run survives a trip to another tab. */}
      {formsOpen && (
        <div
          className="fixed inset-y-0 right-0 z-40 w-[min(96vw,30rem)] border-l border-line shadow-2xl"
          role="complementary"
          aria-label="Form Assistant"
        >
          <FormAssistant a={forms} onClose={() => setFormsOpen(false)} />
        </div>
      )}

      {/* A local agent's thread is a capability of Chat, not a second tab.
          The link from Chat or another app opens it over the one surface. */}
      {harnessThread && (
        <div className="fixed inset-0 z-40 flex flex-col bg-canvas" role="dialog" aria-label="Harness thread">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2">
            <span className="text-sm font-medium text-ink">Harness thread</span>
            <button
              type="button"
              onClick={closeHarnessThread}
              className="rounded-md border border-line px-2.5 py-1 text-[11px] text-ink-muted transition hover:bg-elevated hover:text-ink"
            >
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <HarnessConsole
              paired={bridge.health.up && bridge.health.paired}
              initialThread={harnessThread}
              viewerOnly
            />
          </div>
        </div>
      )}

      {/* Anything waiting for a yes, in front of him, wherever he is on the
          page — never a button to go and find. */}
      <ApprovalPopup
        // One queue, one place to answer it. With the Desk's column on screen
        // the popup would be the same card twice — and so would the Forms
        // chat, which now deals its own cards into the conversation that
        // proposed them (owner, 2026-12-28: *"just change how the chat
        // looks"*). A gate or a memory still comes here from anywhere.
        approvals={desk ? [] : tab === "forms" ? approvals.filter((a) => a.kind !== "profile") : approvals}
        onGate={answerGateFromPopup}
        onMemory={answerMemory}
        onProfile={answerProfileCard}
        onOpenProfile={(id) => setOpenProfile(id)}
      />

      {/* A website wants him to sign in again — shown with that website's own
          login screen in it, and closed by itself the moment it works. */}
      <WatchDock
        blocks={chatBlocks}
        onAsk={(text) => void submit(text, "typed", { aside: true })}
        onStop={stop}
        onAnswerGate={answerGate}
        onRerun={(b) => void submit(b.command, b.source)}
        onFix={(fix) => void runFix(fix)}
        onPhoto={(files) => {
          setTab("console");
          addFiles(files);
        }}
      />
      <SignInPopup
        request={signIn}
        onClose={(left) => {
          setSignIn(null);
          if (left) setSignInLeft((was) => [...was.filter((a) => a.id !== left.id), left]);
        }}
        onSignedIn={(id) => setSignInLeft((was) => was.filter((a) => a.id !== id))}
      />
      <SignInChips
        asks={signInLeft}
        onOpen={(ask) => {
          setSignInLeft((was) => was.filter((a) => a.id !== ask.id));
          setSignIn(ask);
        }}
      />

      {/* Opened from the card above, over it, so the check and the answer are
          one flow instead of two places. */}
      <ProfileSheet
        profileId={openProfile}
        data={forms.boardData}
        onClose={() => setOpenProfile("")}
        onOpenProfiles={() => {
          setOpenProfile("");
          go("profiles");
        }}
      />
    </div>
  );
}

/** One rail entry. Labelled under the icon; the current one carries the beam. */
function RailButton({
  tab,
  on,
  onClick,
  visiting = false,
  badge = null,
}: {
  tab: Tab;
  on: boolean;
  onClick: () => void;
  /** Opened from More: it holds a slot only while it is the current tab. */
  visiting?: boolean;
  badge?: "live" | "unread" | null;
}) {
  const I = Icon[tab.icon];
  return (
    <button
      type="button"
      onClick={onClick}
      title={tab.label}
      aria-current={on ? "page" : undefined}
      className="nj-rail__btn"
      data-on={on || undefined}
      data-visiting={visiting || undefined}
    >
      <I width={16} height={16} />
      <span className="nj-rail__label">{tab.label}</span>
      {badge === "live" && <span className="nj-dot absolute right-1.5 top-1.5 bg-brand" data-live="true" aria-hidden />}
      {badge === "unread" && <span className="nj-dot absolute right-1.5 top-1.5 bg-support" aria-hidden />}
    </button>
  );
}

/**
 * More — every section that is not on the rail, in one sheet.
 *
 * Typing filters it and Enter opens the first match, so a section is two
 * keystrokes away without a rail that lists nineteen of them.
 */
function MoreSheet({
  current,
  queued,
  forms,
  onPick,
  onClose,
}: {
  current: TabId;
  queued: number;
  /** Applications whose answers are waiting to be kept, from the extension. */
  forms: number;
  onPick: (id: TabId) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const groups = GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((t) => !needle || t.label.toLowerCase().includes(needle) || g.label.toLowerCase().includes(needle)),
  })).filter((g) => g.items.length);
  const first = groups[0]?.items[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  let n = 0;
  return (
    <div className="nj-more" role="dialog" aria-label="More sections">
      <button type="button" className="nj-more__scrim" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div className="nj-more__sheet">
        <div className="nj-more__head">
          <span className="nj-kicker">All sections</span>
          <div className="nj-more__find">
            <Icon.Search width={14} height={14} />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && first) onPick(first.id);
              }}
              placeholder="Find a section…"
              aria-label="Find a section"
            />
          </div>
        </div>
        {groups.length === 0 && <p className="px-1 py-6 text-center text-xs text-ink-muted">Nothing called that.</p>}
        {groups.map((g) => (
          <section key={g.id} className="nj-more__group">
            <h3 className="nj-more__label">{g.label}</h3>
            <div className="nj-more__grid">
              {g.items.map((t) => {
                const I = Icon[t.icon];
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="nj-more__tile"
                    data-on={t.id === current || undefined}
                    style={{ "--i": n++ } as React.CSSProperties}
                    onClick={() => onPick(t.id)}
                  >
                    <I width={18} height={18} />
                    <span>{t.label}</span>
                    {t.id === "queue" && queued > 0 && <em data-num>{queued}</em>}
                    {t.id === "forms" && forms > 0 && <em data-num>{forms}</em>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

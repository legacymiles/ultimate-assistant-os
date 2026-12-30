"use client";

// ---------------------------------------------------------------------------
// Content Creator Studio — the shell. (Grew out of Social Personas; same data key, so
// every persona made before the rename is still here.)
//
// It owns the screens and the platform logins' round trip. The board, and the
// two things that keep it up to date without a button (checklist A1), are in
// useBoard.ts, which Video Studio runs on too:
//   - connected accounts re-sync on open when their last sync is old, which is
//     also what records each video's progress over time;
//   - the posting queue is polled every minute while the page is open (and
//     asked to send anything due), and each job's outcome is folded back into
//     its draft.
//
// `embedded` drops the page chrome so the same Studio can live inside the
// Jarvis Dashboard as its Personas tab.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { removePersona, upsertPersona } from "@/lib/social-personas/store";
import { runStudioTurn } from "@/lib/social-personas/jarvisRun";
import { uid } from "@/lib/social-personas/logic";
import { PLATFORM_NAME, type ConnectablePlatform, type Draft, type Persona, type SocialPlatform } from "@/lib/social-personas/types";
import { api, type Status } from "./api";
import { useBoard } from "./useBoard";
import { StudioHome } from "./StudioHome";
import { JarvisChatDock } from "../jarvis-chat/JarvisChatDock";
import { CastingHost } from "../jarvis/video-swap/CastingHost";
import { castingRead } from "@/lib/studio/video-swap/chatRead";
import { ConnectSetup } from "./ConnectSetup";
import { PersonaForm } from "./PersonaForm";
import { Workspace, type TabId } from "./Workspace";

export type { Mutate } from "./useBoard";

export function PersonasStudio({ embedded = false }: { embedded?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openTab, setOpenTab] = useState<TabId>("overview");
  const [form, setForm] = useState<{ persona?: Persona } | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  /** Connect setup is open (for this platform, from this persona when there is one). */
  const [setup, setSetup] = useState<{ platform?: ConnectablePlatform; personaId?: string; tab?: string } | null>(null);
  const reloadStatus = useCallback(() => void api.status().then((r) => r.ok && setStatus(r.data)), []);

  useEffect(() => {
    void api.status().then((r) => r.ok && setStatus(r.data));
  }, []);

  /** What this page's own chat has said so far, so "plan it for them too" knows
   *  which channel. Only the last few turns travel; the thread itself is the
   *  pane's. */
  const chatHistory = useRef<{ role: "user" | "assistant"; content: string }[]>([]);

  const toastTimer = useRef<number | undefined>(undefined);
  const flash = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const { board, loaded, boardRef, commit, mutate, rederive, syncAccount, applyJobs } = useBoard(flash);

  // Back from a platform login: attach the connection and run the first sync.
  useEffect(() => {
    if (!loaded) return;
    const q = new URLSearchParams(window.location.search);
    const personaId = q.get("persona");
    const connected = q.get("connected");
    const replaced = q.get("replaced");
    const posting = q.get("posting") === "1";
    const postingRefused = q.get("postingRefused") === "1";
    const inbox = q.get("inbox") === "1";
    const inboxRefused = q.get("inboxRefused") === "1";
    const backTab: TabId = q.get("tab") === "inbox" ? "inbox" : "overview";
    const platform = q.get("platform") as SocialPlatform | null;
    const oauthError = q.get("oauthError");
    if (personaId && boardRef.current.personas.some((p) => p.id === personaId)) {
      setOpenId(personaId);
      setOpenTab(backTab);
    }
    if (oauthError) {
      if (oauthError.startsWith("not-configured:")) {
        const pl = oauthError.slice("not-configured:".length) as ConnectablePlatform;
        setSetup({ platform: pl, personaId: personaId ?? undefined, tab: backTab });
      } else flash(`Connect didn't finish: ${oauthError}`, true);
    }
    if (personaId && connected && platform) {
      let accId = uid("a_");
      mutate(personaId, (p) => {
        const existing = p.accounts.find((a) => (replaced && a.connectionId === replaced) || (a.platform === platform && !a.connectionId));
        if (existing) accId = existing.id;
        const accounts = existing
          ? p.accounts.map((a) => (a === existing ? { ...a, connectionId: connected, canPost: posting || undefined, canInbox: inbox || undefined } : a))
          : [...p.accounts, { id: accId, platform, handle: "", url: "", connectionId: connected, canPost: posting || undefined, canInbox: inbox || undefined }];
        return { ...p, accounts };
      });
      const parts = [posting && "scheduled posts go out on their own", inbox && "messages and comments show in the Message inbox"].filter(Boolean);
      if (inboxRefused && backTab === "inbox") flash(`${PLATFORM_NAME[platform]} connected, but the inbox is waiting on one switch in the developer app — the inbox shows which.`, true);
      else if (postingRefused && backTab !== "inbox") flash(`${PLATFORM_NAME[platform]} connected for syncing. Auto-post is waiting on one switch in the developer app — the account shows which.`, true);
      else flash(`${PLATFORM_NAME[platform]} connected${parts.length ? ` — ${parts.join(", and ")}` : ""}.`);
      void syncAccount(personaId, accId);
    }
    if (personaId || oauthError || connected) window.history.replaceState(null, "", window.location.pathname);
  }, [loaded, flash, mutate, syncAccount]);

  const open = board.personas.find((p) => p.id === openId) ?? null;
  const openPersona = (id: string, tab: TabId = "overview") => {
    setOpenTab(tab);
    setOpenId(id);
  };

  return (
    <div className={"ps-app flex flex-col " + (embedded ? "h-full min-h-0" : "min-h-dvh bg-canvas")}>
      <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-2.5 sm:px-4">
        {!embedded && (
          <Link
            href="/" data-back
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-line px-3 text-[15px] font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink"
            aria-label="Back"
          >
            <Icon.ArrowLeft width={18} height={18} />
            <span className="hidden sm:inline">Back</span>
          </Link>
        )}
        <button onClick={() => setOpenId(null)} className="ml-1 inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap px-1 text-[15px] font-semibold text-ink hover:text-brand" aria-label="Content Creator Studio home">
          <span className="ps-mark" aria-hidden />
          <span className={open ? "hidden sm:inline" : ""}>Content Creator Studio</span>
        </button>
        {open && (
          <>
            <span className="text-ink-faint">/</span>
            <span className="min-w-0 truncate text-[15px] text-ink-muted">{open.name}</span>
          </>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] text-ink-faint">
          {embedded && (
            <a href="/apps/personas-studio" target="_blank" rel="noreferrer" className="hidden items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-panel-2 hover:text-ink sm:inline-flex" title="Open full screen in its own tab">
              <Icon.Launch width={12} height={12} /> Full screen
            </a>
          )}
          {status && (
            <span className={"rounded-full border px-2 py-0.5 " + (status.ai ? "border-emerald-500/40 text-emerald-400" : "border-amber-500/40 text-amber-400")}>
              {status.ai ? "AI on" : (
                <>
                  AI off<span className="hidden sm:inline"> — offline ideas</span>
                </>
              )}
            </span>
          )}
        </span>
      </div>

      <div className={embedded ? "min-h-0 flex-1 overflow-auto" : "flex min-h-0 flex-1 flex-col"}>
        {open ? (
          <Workspace
            onRederive={rederive}
            key={open.id}
            persona={open}
            status={status}
            initialTab={openTab}
            mutate={mutate}
            flash={flash}
            syncAccount={syncAccount}
            applyJobs={applyJobs}
            onEdit={() => setForm({ persona: open })}
            openSetup={(platform, from) => setSetup({ platform, personaId: open.id, tab: from })}
            onDelete={() => {
              for (const a of open.accounts) if (a.connectionId) void api.disconnect(a.connectionId);
              for (const d of open.drafts) void api.unschedule(d.id);
              commit(removePersona(boardRef.current, open.id));
              setOpenId(null);
            }}
          />
        ) : (
          <StudioHome
            personas={board.personas}
            nicknameOrder={board.nicknameOrder ?? []}
            loaded={loaded}
            onOpen={openPersona}
            onNew={() => setForm({})}
            onSetup={() => setSetup({})}
            ready={{ tiktok: status?.platforms.tiktok.configured, instagram: status?.platforms.instagram.configured, facebook: status?.platforms.facebook.configured, youtube: status?.platforms.youtube?.configured }}
          />
        )}
      </div>

      {/* The studio's own agent. One harness, one lane: it reaches first for
          channels, personas, ideas, the plan and the calendar, and it still
          holds every other power Jarvis has (src/lib/jarvis-chat/purposes.ts).
          Inside Jarvis it borrows the one agent and really does the work.

          On its OWN page there is no agent to borrow, and until now that meant
          the pane could only TALK about the plan (owner, 2026-12-29: "so i can
          talk to the chat harness and tell it what to do … planning ideas and
          posting schedules, what to change, what to post"). onJob is the hands:
          the model picks the tools on the server and runStudioTurn runs them
          HERE, through the same functions the buttons call, against this same
          board. A change to the app itself is filed in In Queue instead, and
          nothing in that list can post — Approve stays a button.
          Never a second chat loop — npm run check:chats. */}
      <JarvisChatDock
        purpose="content"
        queueFolder="app:personas-studio"
        accent="#a78bfa"
        brainWhenAlone
        read={castingRead}
        label="Ask Jarvis — channels, ideas, the plan"
        hint="Tell me what to do: “start a channel for my barber shop”, “plan next week for Barry”, “pillars: teach, show, sell”. I change the studio as we talk. Posting still waits for your Approve."
        onJob={async ({ text, files }) => {
          // A picture is material to work from, not an instruction: it goes to
          // In Queue the way it always did, so it can be opened on the PC.
          if (files.length) return null;
          const said = await runStudioTurn(text, chatHistory.current);
          if (said) {
            // The board is one shared store and every tool wrote through it
            // (commitBoard / mutatePersona), so every open screen already shows
            // the change — there is nothing to refresh here.
            chatHistory.current = [...chatHistory.current, { role: "user" as const, content: text }, { role: "assistant" as const, content: said }].slice(-10);
          }
          return said;
        }}
      />
      {/* A persona recast into a clip is this studio's own job, so the casting
          sheet opens here too — with the persona they named already in. */}
      <CastingHost queueFolder="app:personas-studio" />

      {form && (
        <PersonaForm
          initial={form.persona}
          ai={status?.ai ?? false}
          onClose={() => setForm(null)}
          onSave={(p) => {
            commit(upsertPersona(boardRef.current, p));
            setForm(null);
            openPersona(p.id, form.persona ? openTab : "overview");
          }}
        />
      )}

      {setup && (
        <ConnectSetup
          initial={setup.platform}
          onClose={() => setSetup(null)}
          onReady={reloadStatus}
          onConnect={
            setup.personaId
              ? (platform) => {
                  window.location.href = `/api/social-personas/oauth/${platform}/start?${new URLSearchParams({ persona: setup.personaId!, ...(setup.tab === "inbox" ? { tab: "inbox" } : {}) })}`;
                }
              : undefined
          }
        />
      )}

      {toast && (
        <div
          role="status"
          className={
            "fixed bottom-4 left-1/2 z-[1000] max-w-[92vw] -translate-x-1/2 rounded-xl border px-4 py-2.5 text-[15px] shadow-2xl " +
            (toast.bad ? "border-rose-500/40 bg-panel text-rose-300" : "border-line bg-panel text-ink")
          }
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

/** The old name, kept so anything still importing it keeps working. */
export const SocialPersonas = PersonasStudio;

export type { Draft };

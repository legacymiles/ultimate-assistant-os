"use client";

import { useState } from "react";

import { Icon } from "../icons";
import { scorePosts } from "@/lib/social-personas/learn";
import { PLATFORM_NAME, type Persona } from "@/lib/social-personas/types";
import { AboutMeTab } from "./AboutMe";
import { Accounts } from "./Accounts";
import { LearningTab } from "./Learning";
import { QueueTab } from "./Queue";
import { compact } from "./Shelf";
import type { Status } from "./api";
import { Avatar, Btn, PlatformDot } from "./bits";
import type { Mutate } from "./SocialPersonas";
import { BrainstormTab, ContentTab, TodayTab } from "./tabs";

const TABS = [
  { id: "today", label: "Ideas", icon: Icon.Bulb },
  { id: "queue", label: "Queue", icon: Icon.Send },
  { id: "learning", label: "Learning", icon: Icon.Target },
  { id: "character", label: "Character", icon: Icon.Note },
  { id: "content", label: "Posts", icon: Icon.Film },
  { id: "brainstorm", label: "Brainstorm", icon: Icon.Sparkles },
] as const;
type Tab = (typeof TABS)[number]["id"];

export interface TabProps {
  persona: Persona;
  mutate: Mutate;
  flash: (t: string, bad?: boolean) => void;
  ai: boolean;
}

export function Workspace({
  persona,
  status,
  mutate,
  flash,
  syncAccount,
  onEdit,
  onDelete,
  onRederive,
}: {
  persona: Persona;
  status: Status | null;
  mutate: Mutate;
  flash: (t: string, bad?: boolean) => void;
  syncAccount: (personaId: string, accountId: string) => Promise<void>;
  onEdit: () => void;
  onDelete: () => void;
  onRederive: () => void;
}) {
  const [tab, setTab] = useState<Tab>("today");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [seed, setSeed] = useState("");
  const props: TabProps = { persona, mutate, flash, ai: status?.ai ?? false };

  const followers = persona.accounts.reduce((s, a) => s + (a.followers ?? 0), 0);
  const head = persona.lessonLog[0];
  const { scored, maturing } = scorePosts(persona.posts, persona.nickname, persona.learn);
  const pending = persona.queue.filter((q) => q.status === "draft" || q.status === "approved").length;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <aside className="order-2 w-full shrink-0 space-y-3 border-t border-line bg-panel/50 p-3 lg:order-1 lg:w-72 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:border-t-0">
        <h2 className="font-mono text-[10.5px] uppercase tracking-wide text-ink-muted lg:hidden">profile &amp; accounts</h2>
        {/* --- the profile, as a profile reads ----------------------------- */}
        <div className="flex items-start gap-2.5">
          <Avatar name={persona.name} hue={persona.hue} size={48} src={persona.avatar} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold leading-tight text-ink">{persona.name}</div>
            {persona.username && (
              <div className="truncate font-mono text-[11px] leading-tight text-ink-muted">@{persona.username}</div>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-ink-faint">
              {persona.accounts.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1">
                  <PlatformDot platform={a.platform} />
                  {PLATFORM_NAME[a.platform]}
                </span>
              ))}
              {followers > 0 && <span>{compact(followers)} followers</span>}
            </div>
          </div>
          <button
            onClick={onEdit}
            className="rounded-md p-1.5 text-ink-faint transition hover:bg-elevated hover:text-ink"
            title="Edit this persona"
          >
            <Icon.Edit width={13} height={13} />
          </button>
        </div>

        <p className="text-[12px] leading-relaxed text-ink-muted">{persona.niche || "No niche set"}</p>

        {/* --- the agent's own state, in machine type ---------------------- */}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-y border-line-soft py-2 font-mono text-[10.5px]">
          <Fact k="rules" v={head ? `v${head.version}` : "none yet"} />
          <Fact k="voice" v={`v${persona.aboutMeVersion}`} />
          <Fact k="scored" v={`${scored.length}/${persona.posts.length}`} />
          <Fact k="maturing" v={String(maturing.length)} />
        </dl>

        <dl className="space-y-1 text-[12px]">
          {persona.contentTypes.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {persona.contentTypes.map((t) => (
                <span key={t} className="rounded-sm bg-panel-2 px-1.5 py-0.5 text-[10.5px] text-ink-muted">
                  {t}
                </span>
              ))}
            </div>
          )}
          <Row k="Audience" v={persona.audience} />
          <Row k="Tone" v={persona.tone} />
          <Row k="Goals" v={persona.goals} />
          <Row k="Avoid" v={persona.avoid} />
        </dl>

        <Accounts persona={persona} status={status} mutate={mutate} flash={flash} syncAccount={syncAccount} />

        <div className="border-t border-line pt-3">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-muted">
              Delete {persona.name} and everything it has learned?
              <Btn className="!border-[var(--color-state-failed)]/50 !text-[var(--color-state-failed-ink)]" onClick={onDelete}>
                Delete
              </Btn>
              <Btn onClick={() => setConfirmDelete(false)}>Keep</Btn>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} className="text-[10.5px] text-ink-faint transition hover:text-[var(--color-state-failed-ink)]">
              Delete persona
            </button>
          )}
        </div>
      </aside>

      <main className="order-1 flex min-w-0 flex-1 flex-col lg:order-2 lg:min-h-0">
        {/* Phone only: the sidebar's identity block has moved below, so the
            answer to "whose agent is this" rides above the tabs instead. */}
        <div className="flex items-center gap-2 border-b border-line-soft px-3 py-2 lg:hidden">
          <Avatar name={persona.name} hue={persona.hue} size={30} src={persona.avatar} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold leading-tight text-ink">{persona.name}</span>
            {persona.username && (
              <span className="block truncate font-mono text-[10.5px] leading-tight text-ink-muted">@{persona.username}</span>
            )}
          </span>
          <span className="shrink-0 font-mono text-[10.5px] text-ink-faint">
            rules v{head?.version ?? 0} · {scored.length}/{persona.posts.length}
          </span>
        </div>
        <nav
          className="sticky top-0 z-10 flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-canvas px-2 pt-2"
          aria-label="Persona sections"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
              className={
                "inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2 text-[13px] font-medium transition "
                + (tab === t.id ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink")
              }
            >
              <t.icon width={13} height={13} />
              {t.label}
              {t.id === "content" && <span className="font-mono text-[10.5px] text-ink-faint">{persona.posts.length}</span>}
              {t.id === "queue" && pending > 0 && (
                <span className="rounded-sm bg-brand-2 px-1 font-mono text-[10px] text-white">{pending}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="p-3 sm:p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {tab === "today" && (
            <TodayTab
              {...props}
              onBrainstorm={(s) => {
                setSeed(s);
                setTab("brainstorm");
              }}
            />
          )}
          {tab === "queue" && <QueueTab {...props} />}
          {tab === "learning" && <LearningTab {...props} onRederive={onRederive} />}
          {tab === "character" && <AboutMeTab {...props} />}
          {tab === "content" && <ContentTab {...props} />}
          {tab === "brainstorm" && <BrainstormTab {...props} seed={seed} clearSeed={() => setSeed("")} />}
        </div>
      </main>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-ink-faint">{k}</dt>
      <dd className="text-ink">{v}</dd>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  if (!v) return null;
  return (
    <div className="flex gap-2">
      <dt className="w-16 shrink-0 text-ink-faint">{k}</dt>
      <dd className="min-w-0 text-ink-muted">{v}</dd>
    </div>
  );
}

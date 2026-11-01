"use client";

import { useMemo, useState } from "react";

import { Icon } from "../icons";
import { localDay } from "@/lib/social-personas/logic";
import { nicknameGroups, type NicknameGroup } from "@/lib/social-personas/store";
import type { Board, Persona } from "@/lib/social-personas/types";
import { Avatar, PlatformDot, inputCls } from "./bits";

/**
 * The shelf: nicknames first, personas underneath.
 *
 * Rows, not cards. The house design rejects the card grid as a way of browsing
 * records — it was tried once in the AI Rankings app and had to be rebuilt as a
 * table — and a nickname holding several personas is a hierarchy, which a grid
 * of equal tiles cannot show at all.
 *
 * Nicknames expand in place rather than opening a page of their own. A nickname
 * with one persona under it is the common case, and a page containing a single
 * row is a click that costs the owner something and gives nothing back.
 */
export function Shelf({
  board,
  loaded,
  onOpen,
  onNew,
}: {
  board: Board;
  loaded: boolean;
  onOpen: (id: string) => void;
  onNew: (nickname?: string) => void;
}) {
  const today = localDay();
  const groups = useMemo(() => nicknameGroups(board, today), [board, today]);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        personas: g.personas.filter((p) =>
          [g.nickname, p.name, p.username, p.niche, p.audience].join(" ").toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.personas.length || g.nickname.toLowerCase().includes(q));
  }, [groups, q]);

  const totalPersonas = board.personas.length;

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-5 sm:px-5 sm:py-7">
      <div className="mb-4 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-0 flex-1">
          <h1 className="text-[14px] font-semibold text-ink">Social Personas</h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
            Posting agents, filed under the job they do. Each one holds its own character document, reads its own
            engagement and rewrites what it believes before it writes tomorrow&rsquo;s posts.
          </p>
        </div>
        <button
          onClick={() => onNew()}
          className="inline-flex items-center gap-1.5 rounded-md bg-brand-2 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[color-mix(in_oklab,var(--color-brand-2)_82%,black)]"
        >
          <Icon.Plus width={14} height={14} /> New persona
        </button>
      </div>

      {totalPersonas > 4 && (
        <label className="mb-3 flex items-center gap-2">
          <span className="sr-only">Search personas</span>
          <Icon.Search width={13} height={13} className="shrink-0 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search nicknames, names, handles…"
            className={inputCls + " !text-[16px] sm:!text-[13px]"}
          />
        </label>
      )}

      {loaded && !filtered.length ? (
        q ? (
          <p className="rounded-[10px] border border-dashed border-line px-4 py-10 text-center text-[13px] text-ink-muted">
            Nothing matches &ldquo;{query}&rdquo;.
          </p>
        ) : (
          <button
            onClick={() => onNew()}
            className="flex w-full flex-col items-center gap-2 rounded-[10px] border border-dashed border-line px-6 py-14 text-center transition hover:border-brand hover:bg-panel"
          >
            <Icon.Users width={24} height={24} className="text-ink-faint" />
            <span className="text-[13px] font-semibold text-ink">Make your first posting agent</span>
            <span className="max-w-md text-[12px] leading-relaxed text-ink-muted">
              A nickname is the job — trolling agent, fitness influencer, street interviewer. Under it sits one or
              more characters, each with its own handle, picture and voice.
            </span>
          </button>
        )
      ) : (
        <div className="divide-y divide-line-soft overflow-hidden rounded-[10px] border border-line">
          {filtered.map((g) => (
            <GroupRow
              key={g.nickname}
              group={g}
              open={!collapsed.has(g.nickname)}
              onToggle={() =>
                setCollapsed((prev) => {
                  const next = new Set(prev);
                  if (next.has(g.nickname)) next.delete(g.nickname);
                  else next.add(g.nickname);
                  return next;
                })
              }
              onOpen={onOpen}
              onNew={() => onNew(g.nickname)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function GroupRow({
  group,
  open,
  onToggle,
  onOpen,
  onNew,
}: {
  group: NicknameGroup;
  open: boolean;
  onToggle: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const platforms = [...new Set(group.personas.flatMap((p) => p.accounts.map((a) => a.platform)))];
  return (
    <div className="bg-panel">
      <div className="flex items-center gap-2 px-2.5 py-2">
        <button
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <Icon.Chevron
            width={13}
            height={13}
            className={"shrink-0 text-ink-faint transition-transform duration-[160ms] " + (open ? "rotate-90" : "")}
            style={{ transitionTimingFunction: "cubic-bezier(0.16,1,0.3,1)" }}
          />
          <span className="truncate text-[14px] font-semibold text-ink">{group.nickname}</span>
          <span className="shrink-0 font-mono text-[11px] text-ink-faint">
            {group.personas.length} {group.personas.length === 1 ? "persona" : "personas"}
          </span>
          <span className="flex shrink-0 gap-1">
            {platforms.map((pl) => (
              <PlatformDot key={pl} platform={pl} />
            ))}
          </span>
        </button>
        <dl className="hidden shrink-0 items-center gap-3 font-mono text-[11px] sm:flex">
          <Metric label="followers" value={compact(group.followers)} />
          <Metric label="posts" value={String(group.posts)} />
          <Metric label={group.provenRules === 1 ? "proven rule" : "proven rules"} value={String(group.provenRules)} />
          {group.ideasToday > 0 && (
            <span className="rounded-sm bg-brand-2 px-1.5 py-0.5 text-[10.5px] font-medium text-white" title="New ideas waiting today">
              {group.ideasToday} new
            </span>
          )}
        </dl>
        <button
          onClick={onNew}
          title={`Add a persona under ${group.nickname}`}
          className="shrink-0 rounded-md p-1.5 text-ink-faint transition hover:bg-elevated hover:text-ink"
        >
          <Icon.Plus width={13} height={13} />
        </button>
      </div>

      {open && (
        <ul className="border-t border-line-soft bg-canvas">
          {group.personas.map((p) => (
            <li key={p.id}>
              <PersonaRow persona={p} onOpen={() => onOpen(p.id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PersonaRow({ persona: p, onOpen }: { persona: Persona; onOpen: () => void }) {
  const today = localDay();
  const fresh = p.ideaDays.find((d) => d.date === today)?.ideas.filter((i) => i.status === "new").length ?? 0;
  const head = p.lessonLog[0];
  const proven = head?.lessons.filter((l) => l.tier === "proven").length ?? 0;
  const followers = p.accounts.reduce((s, a) => s + (a.followers ?? 0), 0);
  const pending = p.queue.filter((q) => q.status === "draft" || q.status === "approved").length;

  return (
    <button
      onClick={onOpen}
      className="group flex w-full flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-line-soft px-2.5 py-2 text-left transition last:border-b-0 hover:bg-panel"
    >
      <Avatar name={p.name} hue={p.hue} size={34} src={p.avatar} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate text-[13px] font-semibold text-ink">{p.name}</span>
          {p.username && <span className="truncate font-mono text-[11px] text-ink-faint">@{p.username}</span>}
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-ink-muted">{p.niche || "No niche set"}</span>
      </span>
      {/* On a phone the figures take their own line under the name; on a wide
          row they sit inline and the chevron keeps the end. One DOM order,
          two readings. */}
      <span className="order-last flex w-full flex-wrap items-center gap-x-3 gap-y-1 pl-[44px] font-mono text-[11px] sm:order-none sm:w-auto sm:flex-nowrap sm:pl-0">
        {followers > 0 && <Metric label="followers" value={compact(followers)} />}
        <Metric label="posts" value={String(p.posts.length)} />
        <Metric label={proven === 1 ? "proven rule" : "proven rules"} value={String(proven)} />
        {pending > 0 && (
          <span className="rounded-sm border border-[var(--color-state-waiting)]/45 px-1.5 py-0.5 text-[10.5px] text-[var(--color-state-waiting)]">
            {pending} to approve
          </span>
        )}
        {fresh > 0 && <span className="rounded-sm bg-brand-2 px-1.5 py-0.5 text-[10.5px] text-white">{fresh} new</span>}
      </span>
      <Icon.Chevron width={13} height={13} className="shrink-0 text-ink-faint transition group-hover:text-ink" />
    </button>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-ink">{value}</span> <span className="text-ink-faint">{label}</span>
    </span>
  );
}

export function compact(n: number): string {
  return Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

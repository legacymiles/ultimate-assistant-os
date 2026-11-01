"use client";

import { useState } from "react";

import { Icon } from "../icons";
import { localDay, uid } from "@/lib/social-personas/logic";
import { nextSlot } from "@/lib/social-personas/learn";
import { PLATFORM_NAME, type Persona, type QueuedPost, type QueueStatus } from "@/lib/social-personas/types";
import { api } from "./api";
import { Btn, inputCls } from "./bits";
import type { TabProps } from "./Workspace";

/**
 * The posting queue.
 *
 * Everything in this app reads and drafts freely; this is the one screen with
 * an effect outside it, and it is built on the house rule that those are
 * confirmed. So: a draft is never posted by the act of writing it, approving is
 * a separate step from publishing, and publishing shows the exact text one last
 * time and waits for a second click. Auto-publish exists, ships off, and asks
 * once more before it is turned on — because the owner turning it on is the
 * confirmation for every post it will then make unattended.
 */
export function QueueTab({ persona, mutate, flash }: TabProps) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);

  const account = persona.accounts.find((a) => a.platform === "facebook") ?? persona.accounts[0];
  const connected = Boolean(account?.connectionId);
  const queue = [...persona.queue].sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor));
  const pending = queue.filter((q) => q.status === "draft" || q.status === "approved");
  const done = queue.filter((q) => q.status === "posted" || q.status === "failed");

  const today = persona.ideaDays.find((d) => d.date === localDay());
  const draftable = (today?.ideas ?? []).filter((i) => !i.blockedReason && (i.caption || i.hook) && i.status !== "skipped");

  const setQueue = (fn: (q: QueuedPost[]) => QueuedPost[]) => mutate(persona.id, (p) => ({ ...p, queue: fn(p.queue) }));

  const draftFromIdeas = () => {
    const alreadyQueued = new Set(persona.queue.map((q) => q.fromIdeaId).filter(Boolean));
    const fresh = draftable.filter((i) => !alreadyQueued.has(i.id));
    if (!fresh.length) return flash("Today's ideas are already in the queue.", true);
    let from = new Date();
    const made: QueuedPost[] = fresh.slice(0, persona.autopilot.postsPerDay || 2).map((i) => {
      const slot = nextSlot({ ...persona, queue: [...persona.queue] }, from);
      from = new Date(Date.parse(slot) + 1000);
      return {
        id: uid("q_"),
        platform: i.platform === "any" ? (account?.platform ?? "facebook") : i.platform,
        message: (i.caption || i.hook).trim(),
        firstComment: i.firstComment,
        scheduledFor: slot,
        status: "draft" as QueueStatus,
        fromIdeaId: i.id,
        leverKeys: i.leverKeys ?? [],
        basedOnLessonVersion: i.basedOnLessonVersion,
        aboutMeVersion: i.aboutMeVersion,
        createdAt: new Date().toISOString(),
      };
    });
    setQueue((q) => [...q, ...made]);
    flash(`${made.length} ${made.length === 1 ? "draft" : "drafts"} written. Nothing is posted until you approve it.`);
  };

  const publish = async (item: QueuedPost) => {
    if (!account?.connectionId) return flash("Connect the Facebook Page under Accounts first.", true);
    setBusy(item.id);
    setConfirming(null);
    const r = await api.publish({
      connectionId: account.connectionId,
      message: item.message,
      firstComment: item.firstComment,
      avoid: persona.avoid,
    });
    setBusy(null);
    if (!r.ok) {
      setQueue((q) => q.map((x) => (x.id === item.id ? { ...x, status: "failed", error: r.error } : x)));
      return flash(r.error, true);
    }
    const postedAt = new Date().toISOString();
    mutate(persona.id, (p) => ({
      ...p,
      queue: p.queue.map((x) =>
        x.id === item.id
          ? { ...x, status: "posted", externalId: r.data.externalId, permalink: r.data.permalink, postedAt, error: undefined }
          : x,
      ),
      // The post joins the history immediately, carrying the levers it was
      // built on — that stamp is what lets the next review attribute whatever
      // happens next to the decision being tested here.
      posts: [
        {
          id: uid("po_"),
          externalId: r.data.externalId,
          platform: item.platform,
          url: r.data.permalink,
          caption: item.message,
          thumbnail: null,
          postedAt,
          addedAt: postedAt,
          stats: {},
          source: "agent" as const,
          hook: item.message.split("\n")[0]?.slice(0, 200),
          fromIdeaId: item.fromIdeaId,
          leverKeys: item.leverKeys,
          basedOnLessonVersion: item.basedOnLessonVersion,
          aboutMeVersion: item.aboutMeVersion,
        },
        ...p.posts,
      ],
      ideaDays: p.ideaDays.map((d) => ({
        ...d,
        ideas: d.ideas.map((i) => (i.id === item.fromIdeaId ? { ...i, status: "made" as const } : i)),
      })),
    }));
    flash(r.data.warning ?? "Posted. It will start scoring once it has had two days and some reach.");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Autopilot persona={persona} mutate={mutate} flash={flash} connected={connected} />

      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-[14px] font-semibold text-ink">
          Queue
          <span className="ml-1.5 font-mono text-[11px] font-normal text-ink-faint">
            {pending.length} waiting · {done.filter((d) => d.status === "posted").length} posted
          </span>
        </h3>
        <Btn onClick={draftFromIdeas} disabled={!draftable.length}>
          <Icon.Plus width={12} height={12} /> Draft from today&rsquo;s ideas
        </Btn>
      </div>

      {!connected && (
        <p className="rounded-md border border-[var(--color-state-waiting)]/40 bg-panel px-2.5 py-2 text-[12px] leading-relaxed text-ink-muted">
          No Facebook Page is connected, so nothing can go out yet. Drafting and the whole learning loop work without
          it — connect the Page under <span className="text-ink">Accounts</span> when you want the agent to post.
        </p>
      )}

      {pending.length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-ink-muted">
          Nothing waiting.{" "}
          {draftable.length
            ? "Draft from today's ideas and they will land here for approval."
            : "Today's ideas arrive on their own — drafts are made from those."}
        </p>
      ) : (
        <ul className="divide-y divide-line-soft overflow-hidden rounded-[10px] border border-line bg-panel">
          {pending.map((item) => (
            <li key={item.id} className="px-3 py-2.5">
              <div className="flex items-start gap-2">
                <span className="mt-[2px] w-[86px] shrink-0 font-mono text-[10.5px] text-ink-faint">
                  {new Date(item.scheduledFor).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
                <div className="min-w-0 flex-1">
                  {edit === item.id ? (
                    <textarea
                      autoFocus
                      value={item.message}
                      onChange={(e) => setQueue((q) => q.map((x) => (x.id === item.id ? { ...x, message: e.target.value } : x)))}
                      rows={4}
                      className={inputCls + " !text-[16px] sm:!text-[13px]"}
                    />
                  ) : (
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{item.message}</p>
                  )}
                  {item.firstComment && (
                    <p className="mt-1.5 border-l border-line pl-2 text-[12px] leading-relaxed text-ink-muted">
                      <span className="font-mono text-[10.5px] uppercase tracking-wide text-ink-faint">first comment </span>
                      {item.firstComment}
                    </p>
                  )}
                  <p className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1 font-mono text-[10.5px] text-ink-faint">
                    <span>{PLATFORM_NAME[item.platform]}</span>
                    {item.leverKeys.map((k) => (
                      <span key={k} className="rounded-sm bg-panel-2 px-1">{k}</span>
                    ))}
                    {item.basedOnLessonVersion !== undefined && <span>rules v{item.basedOnLessonVersion}</span>}
                    {item.aboutMeVersion !== undefined && <span>voice v{item.aboutMeVersion}</span>}
                  </p>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Btn onClick={() => setEdit(edit === item.id ? null : item.id)}>
                  <Icon.Edit width={12} height={12} /> {edit === item.id ? "Done" : "Edit"}
                </Btn>
                {item.status === "draft" ? (
                  <Btn onClick={() => setQueue((q) => q.map((x) => (x.id === item.id ? { ...x, status: "approved" } : x)))}>
                    <Icon.Check width={12} height={12} /> Approve
                  </Btn>
                ) : (
                  <span className="font-mono text-[10.5px] uppercase tracking-wide text-brand">approved</span>
                )}
                {confirming === item.id ? (
                  <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-muted">
                    Post this to @{account?.handle || "the Page"} now?
                    <Btn primary onClick={() => void publish(item)} disabled={busy === item.id}>
                      {busy === item.id ? "Posting…" : "Yes, post it"}
                    </Btn>
                    <Btn onClick={() => setConfirming(null)}>Cancel</Btn>
                  </span>
                ) : (
                  <Btn
                    primary
                    disabled={!connected || item.status !== "approved" || busy === item.id}
                    onClick={() => setConfirming(item.id)}
                    title={!connected ? "Connect the Page first" : item.status !== "approved" ? "Approve it first" : "Post it now"}
                  >
                    <Icon.Send width={12} height={12} /> Post now
                  </Btn>
                )}
                <button
                  onClick={() => setQueue((q) => q.filter((x) => x.id !== item.id))}
                  className="ml-auto rounded-md p-1.5 text-ink-faint transition hover:bg-elevated hover:text-[var(--color-state-failed-ink)]"
                  title="Discard this draft"
                >
                  <Icon.Trash width={12} height={12} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 && (
        <section>
          <h4 className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wide text-ink-muted">already handled</h4>
          <ul className="divide-y divide-line-soft overflow-hidden rounded-[10px] border border-line bg-panel">
            {done.slice(0, 20).map((item) => (
              <li key={item.id} className="flex items-start gap-2 px-3 py-2">
                <span
                  className={
                    "mt-[2px] w-14 shrink-0 font-mono text-[10.5px] uppercase tracking-wide "
                    + (item.status === "posted" ? "text-[var(--color-core)]" : "text-[var(--color-state-failed-ink)]")
                  }
                >
                  {item.status}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] text-ink-muted">{item.message}</p>
                  {item.error && <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--color-state-failed-ink)]">{item.error}</p>}
                </div>
                {item.permalink && (
                  <a
                    href={item.permalink}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="shrink-0 rounded-md p-1.5 text-ink-faint transition hover:bg-elevated hover:text-ink"
                    title="Open the post on Facebook"
                  >
                    <Icon.Launch width={12} height={12} />
                  </a>
                )}
                {item.status === "failed" && (
                  <Btn onClick={() => setQueue((q) => q.map((x) => (x.id === item.id ? { ...x, status: "approved", error: undefined } : x)))}>
                    Try again
                  </Btn>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// --- autopilot ---------------------------------------------------------------

function Autopilot({
  persona,
  mutate,
  flash,
  connected,
}: Pick<TabProps, "persona" | "mutate" | "flash"> & { connected: boolean }) {
  const [askAuto, setAskAuto] = useState(false);
  const a = persona.autopilot;
  const set = (patch: Partial<typeof a>) => mutate(persona.id, (p) => ({ ...p, autopilot: { ...p.autopilot, ...patch } }));

  return (
    <section className="overflow-hidden rounded-[10px] border border-line bg-panel">
      <h3 className="border-b border-line-soft bg-panel-2 px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-wide text-ink-muted">
        what it does on its own
      </h3>
      <ul className="divide-y divide-line-soft">
        <Toggle
          on={a.dailyIdeas}
          onChange={(v) => set({ dailyIdeas: v })}
          label="Write today's ideas"
          hint="Once per day, when the app is opened. No button press."
        />
        <Toggle
          on={a.learnFromEngagement}
          onChange={(v) => set({ learnFromEngagement: v })}
          label="Re-read engagement and rewrite its rules"
          hint="After every sync and on each new day. Pure arithmetic — it runs with no AI key."
        />
        <Toggle
          on={a.draftPosts}
          onChange={(v) => set({ draftPosts: v })}
          label="Turn the day's best ideas into drafts"
          hint="Drafts only. Nothing leaves the app from this."
        />
        <li className="px-3 py-2">
          <div className="flex items-start gap-2.5">
            <input
              id="autopublish"
              type="checkbox"
              checked={a.autoPublish}
              disabled={!connected}
              onChange={(e) => {
                if (e.target.checked) setAskAuto(true);
                else set({ autoPublish: false });
              }}
              className="mt-[3px] h-3.5 w-3.5 shrink-0 accent-[var(--color-brand-2)]"
            />
            <label htmlFor="autopublish" className="min-w-0 flex-1">
              <span className="block text-[13px] text-ink">Post approved drafts without asking again</span>
              <span className="mt-0.5 block text-[12px] leading-relaxed text-ink-muted">
                {connected
                  ? "Off by default. Only ever applies to drafts you have already approved."
                  : "Needs a connected Page before it can be turned on."}
              </span>
            </label>
          </div>
          {askAuto && (
            <div className="mt-2 rounded-md border border-[var(--color-state-waiting)]/45 bg-canvas px-2.5 py-2">
              <p className="text-[12px] leading-relaxed text-ink-muted">
                With this on, a draft you have approved goes out to the Page at its scheduled time with no further
                prompt. You can turn it off at any point, but anything already posted stays posted.
              </p>
              <div className="mt-2 flex gap-1.5">
                <Btn
                  primary
                  onClick={() => {
                    set({ autoPublish: true });
                    setAskAuto(false);
                    flash("Auto-posting is on for approved drafts only.");
                  }}
                >
                  Turn it on
                </Btn>
                <Btn onClick={() => setAskAuto(false)}>Keep it off</Btn>
              </div>
            </div>
          )}
        </li>
        <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
          <label className="flex items-center gap-2 text-[12px] text-ink-muted">
            Posts a day
            <input
              type="number"
              min={1}
              max={6}
              value={a.postsPerDay}
              onChange={(e) => set({ postsPerDay: Math.min(6, Math.max(1, Number(e.target.value) || 1)) })}
              className="w-14 rounded-sm border border-line bg-canvas px-1.5 py-0.5 text-center font-mono text-[16px] text-ink outline-none focus:border-brand sm:text-[11.5px]"
            />
          </label>
          <label className="flex min-w-0 flex-1 items-center gap-2 text-[12px] text-ink-muted">
            Slots
            <input
              value={a.slots.join(", ")}
              onChange={(e) =>
                set({
                  slots: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter((s) => /^\d{1,2}:\d{2}$/.test(s))
                    .slice(0, 6),
                })
              }
              placeholder="08:30, 19:00"
              className="min-w-0 flex-1 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[16px] text-ink outline-none focus:border-brand sm:text-[11.5px]"
            />
          </label>
        </li>
      </ul>
    </section>
  );
}

function Toggle({
  on,
  onChange,
  label,
  hint,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
}) {
  const id = label.replace(/\W+/g, "-").toLowerCase();
  return (
    <li className="px-3 py-2">
      <div className="flex items-start gap-2.5">
        <input
          id={id}
          type="checkbox"
          checked={on}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-[3px] h-3.5 w-3.5 shrink-0 accent-[var(--color-brand-2)]"
        />
        <label htmlFor={id} className="min-w-0 flex-1">
          <span className="block text-[13px] text-ink">{label}</span>
          <span className="mt-0.5 block text-[12px] leading-relaxed text-ink-muted">{hint}</span>
        </label>
      </div>
    </li>
  );
}

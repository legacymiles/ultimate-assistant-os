"use client";

// ---------------------------------------------------------------------------
// Community — the resources board, the people, and adding something yourself.
//
// Three jobs on one page because they are the same job: the part of this app
// that is other people. Resources first, because a food pantry's opening hours
// are the most useful and the most perishable thing in the whole database.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { get, post } from "@/lib/discovery/client";
import { categoryHue, categoryLabel } from "@/lib/discovery/categories";
import type { CategoryId, Place, Profile, Submission } from "@/lib/discovery/types";
import type { LocationScopeId } from "@/lib/discovery/scope";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import { Badge, Empty, Icon, Note, Reveal, Sheet } from "./parts";
import { ShineBorder } from "@/components/magicui/shine-border";

interface ResourceRow {
  place: Place;
  distanceMi?: number;
  badge: { text: string; hue: number };
  origin: string;
  warning: string | null;
}

interface CommunityResponse {
  signedIn: boolean;
  profile: Profile | null;
  resources: ResourceRow[];
  people: { id: string; handle: string; displayName: string; bio: string; city: string; avatarUrl?: string; interests: string[] }[];
  following: string[];
  submissions: Submission[];
  scopes: { id: LocationScopeId; label: string }[];
  summary: string;
  kinds: { id: string; label: string; hint: string }[];
  categories: { id: string; label: string }[];
  moderationNote: string;
}

const STATUS_WORDS: Record<string, { text: string; hue: number }> = {
  pending: { text: "Waiting to be checked", hue: 205 },
  approved: { text: "Published", hue: 150 },
  rejected: { text: "Not published", hue: 0 },
  duplicate: { text: "Already had it", hue: 42 },
};

export function CommunityView({ d }: { d: Discovery }) {
  const [data, setData] = useState<CommunityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState(false);
  const [sent, setSent] = useState("");

  // The submission form, kept flat because it is one short form and not a
  // wizard. A wizard here would be three screens to add a food pantry.
  const [kind, setKind] = useState("place");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("community");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [scheduleNote, setScheduleNote] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      const params = new URLSearchParams({ scope: d.scope });
      if (d.where.coords) {
        params.set("lat", String(d.where.coords.lat));
        params.set("lng", String(d.where.coords.lng));
      }
      setData(await get<CommunityResponse>(`/api/discovery/community?${params.toString()}`));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't load the community board.");
    } finally {
      setLoading(false);
    }
  }, [d.scope, d.where.coords]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    setSaving(true);
    setProblem("");
    try {
      const res = await post<{ message: string }>("/api/discovery", {
        action: "submit",
        kind,
        name,
        description,
        category,
        address,
        city: city || d.feed?.profile?.city,
        state: stateCode || d.feed?.profile?.state,
        scheduleNote,
        startsAt,
        sourceUrl,
        ...(d.where.coords && !address ? { coords: d.where.coords } : {}),
      });
      setSent(res.message);
      setAdding(false);
      setName("");
      setDescription("");
      setScheduleNote("");
      setStartsAt("");
      setSourceUrl("");
      await load();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That didn't send.");
    } finally {
      setSaving(false);
    }
  };

  const resources = data?.resources ?? [];
  const stale = resources.filter((r) => r.warning).length;

  return (
    <div className="flex flex-col gap-5">
      <Reveal>
        <header className="dsc-glass p-6 sm:p-8" data-standout="community-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
            Community
          </p>
          <h1 className="dsc-h1 mt-2">Help that&apos;s actually nearby</h1>
          <p className="dsc-lede mt-3">{data?.summary ?? "Looking…"}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="relative inline-flex overflow-hidden rounded-full">
              <ShineBorder
                dataComponent="magicui/shine-border"
                borderWidth={1.5}
                duration={10}
                shineColor={["hsl(178 90% 60%)", "hsl(258 90% 68%)"]}
                className="rounded-full"
              />
              <button className="dsc-btn relative" onClick={() => setAdding(true)}>
                <Icon name="plus" size={18} />
                Add something you know about
              </button>
            </span>
            {stale > 0 ? (
              <span className="dsc-chip" style={{ color: "var(--dsc-warn)" }}>
                {stale} listing{stale === 1 ? "" : "s"} needs re-checking
              </span>
            ) : null}
          </div>
        </header>
      </Reveal>

      {problem ? <Note tone="bad">{problem}</Note> : null}
      {sent ? <Note>{sent}</Note> : null}

      <section className="flex flex-col gap-3">
        <h2 className="dsc-h2">Resources and giveaways</h2>
        {loading && resources.length === 0 ? (
          <div className="dsc-glass dsc-empty">Looking…</div>
        ) : resources.length === 0 ? (
          <Empty
            title="No resources listed around here yet"
            body="Food pantries, clothing giveaways and toy drives are nearly always known locally before they are online. If you know one, add it — it goes in front of somebody who needs it."
            action={
              <button className="dsc-btn" onClick={() => setAdding(true)}>
                Add a resource
              </button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {resources.map((row, i) => (
              <Reveal key={row.place.id} delay={Math.min(i * 35, 200)}>
                <article
                  className="dsc-card flex h-full flex-col p-5"
                  style={{ ["--dsc-hue" as string]: String(categoryHue(row.place.category)) }}
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <span className="text-[12px] font-bold uppercase tracking-[0.1em]" style={{ color: "var(--dsc-dim)" }}>
                      {categoryLabel(row.place.category as CategoryId)}
                    </span>
                    <Badge text={row.badge.text} hue={row.badge.hue} title={`From ${row.origin}`} />
                  </div>
                  <h3 className="text-[18px] font-bold tracking-[-0.02em]">{row.place.name}</h3>
                  <p className="mt-1 text-[13px]" style={{ color: "var(--dsc-dim)" }}>
                    {row.place.where.address || row.place.where.city}
                    {typeof row.distanceMi === "number"
                      ? ` · ${row.distanceMi < 10 ? row.distanceMi.toFixed(1) : Math.round(row.distanceMi)} mi`
                      : ""}
                  </p>
                  {row.place.description ? (
                    <p className="mt-2 text-[13.5px] leading-relaxed">{row.place.description}</p>
                  ) : null}

                  {/* The loud one. Driving to a closed pantry is the failure
                      this whole provenance system exists to prevent.

                      A div rather than a paragraph: Note renders a paragraph
                      of its own, and a paragraph inside a paragraph is invalid
                      HTML — React reported it as a hydration error on this
                      exact card. */}
                  {row.warning ? (
                    <div className="mt-3">
                      <Note tone="warn">{row.warning}</Note>
                    </div>
                  ) : null}

                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    {row.place.phone ? (
                      <a className="dsc-chip" href={`tel:${row.place.phone}`}>
                        Call first
                      </a>
                    ) : null}
                    {row.place.website ? (
                      <a className="dsc-chip" href={row.place.website} target="_blank" rel="noreferrer noopener">
                        Their page
                      </a>
                    ) : null}
                    <button className="dsc-chip" onClick={() => void d.save("place", row.place.id)}>
                      <Icon name="bookmark" size={14} />
                      Save
                    </button>
                    <button
                      className="dsc-chip"
                      onClick={async () => {
                        const r = await post<{ ok: boolean }>("/api/discovery", {
                          action: "report",
                          kind: "place",
                          targetId: row.place.id,
                          reason: "outdated",
                        }).catch(() => null);
                        d.setFlash(r ? "Thanks — flagged for a re-check." : "Couldn't flag that.");
                      }}
                    >
                      <Icon name="flag" size={14} />
                      Out of date
                    </button>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        )}
      </section>

      {(data?.people ?? []).length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="dsc-h2">People worth following</h2>
          <p className="text-[13.5px]" style={{ color: "var(--dsc-dim)" }}>
            Following somebody puts what they save into your Discover feed, marked as theirs.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.people ?? []).map((p) => {
              const followed = (data?.following ?? []).includes(p.id);
              return (
                <article key={p.id} className="dsc-card flex items-center gap-3 p-4">
                  <span
                    className="grid h-12 w-12 flex-none place-items-center rounded-full text-[17px] font-bold"
                    style={{ background: "color-mix(in oklab, var(--dsc-accent) 20%, transparent)", color: "var(--dsc-accent)" }}
                  >
                    {(p.displayName || p.handle).slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{p.displayName || p.handle}</p>
                    <p className="truncate text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
                      {p.city || "Somewhere nearby"}
                      {p.interests.length ? ` · ${p.interests.slice(0, 2).join(", ")}` : ""}
                    </p>
                  </div>
                  <button
                    className="dsc-chip"
                    aria-pressed={followed}
                    onClick={async () => {
                      await d.follow("user", p.id);
                      await load();
                    }}
                  >
                    {followed ? "Following" : "Follow"}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {(data?.submissions ?? []).length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="dsc-h2">What you&apos;ve sent in</h2>
          <div className="dsc-glass overflow-x-auto">
            <table className="dsc-table">
              <thead>
                <tr>
                  <th>What</th>
                  <th>Kind</th>
                  <th>Sent</th>
                  <th>Where it got to</th>
                </tr>
              </thead>
              <tbody>
                {(data?.submissions ?? []).map((s) => {
                  const words = STATUS_WORDS[s.status] ?? STATUS_WORDS.pending;
                  return (
                    <tr key={s.id}>
                      <td className="font-bold">{String(s.payload.name ?? "—")}</td>
                      <td>{s.kind}</td>
                      <td className="whitespace-nowrap">{new Date(s.createdAt).toLocaleDateString()}</td>
                      <td>
                        <Badge text={words.text} hue={words.hue} />
                        {s.reviewerNote ? (
                          <span className="mt-1 block text-[11.5px]" style={{ color: "var(--dsc-dim)" }}>
                            {s.reviewerNote}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {adding ? (
        <Sheet title="Add something" onClose={() => setAdding(false)}>
          {data?.moderationNote ? <Note>{data.moderationNote}</Note> : null}

          <div className="mt-4 dsc-scroll-x" role="group" aria-label="What kind of thing">
            {(data?.kinds ?? []).map((k) => (
              <button key={k.id} className="dsc-chip" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
                {k.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
            {data?.kinds.find((k) => k.id === kind)?.hint}
          </p>

          <label className="mt-4 flex flex-col gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
              Name
            </span>
            <input className="dsc-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </label>

          <label className="mt-3 flex flex-col gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
              What it is
            </span>
            <textarea
              className="dsc-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="A sentence is plenty."
            />
          </label>

          <label className="mt-3 flex flex-col gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
              Category
            </span>
            <select className="dsc-input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {(data?.categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 sm:col-span-3">
              <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                Address
              </span>
              <input className="dsc-input" value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                Town
              </span>
              <input className="dsc-input" value={city} onChange={(e) => setCity(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                State
              </span>
              <input className="dsc-input" value={stateCode} onChange={(e) => setStateCode(e.target.value)} maxLength={2} />
            </label>
          </div>

          {kind === "event" || kind === "resource" ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                  Date and time (if it has one)
                </span>
                <input className="dsc-input" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                  Or when it repeats
                </span>
                <input
                  className="dsc-input"
                  value={scheduleNote}
                  onChange={(e) => setScheduleNote(e.target.value)}
                  placeholder="Every Saturday 9am–1pm"
                />
              </label>
            </div>
          ) : null}

          <label className="mt-3 flex flex-col gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
              A link that proves it (optional, but it gets you checked faster)
            </span>
            <input
              className="dsc-input"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://"
              inputMode="url"
            />
          </label>

          <button className="dsc-btn mt-5 w-full" onClick={() => void submit()} disabled={saving || !name.trim()}>
            {saving ? "Sending…" : "Send it in"}
          </button>
        </Sheet>
      ) : null}
    </div>
  );
}

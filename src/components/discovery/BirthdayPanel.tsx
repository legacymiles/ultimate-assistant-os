"use client";

// ---------------------------------------------------------------------------
// Birthday freebies.
//
// Every offer is backed by a link to the merchant's own page — the server
// refuses to store one that isn't — and the list is sorted by what you must
// DO, not alphabetically. "Sign up today or miss it" sits above "claimable
// now", because the claimable one will keep until tomorrow and the closing
// sign-up window will not.
//
// Your birthday is month and day only. The year is the part that identifies a
// person and this feature has no use for it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { get, post, type BirthdayResponse } from "@/lib/discovery/client";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import { Badge, Empty, Icon, Note, Reveal, Sheet } from "./parts";
import { AnimatedCircularProgressBar } from "@/components/magicui/animated-circular-progress-bar";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const STATE_STYLE: Record<string, { hue: number; label: string }> = {
  "signup-now": { hue: 32, label: "Sign up now" },
  claimable: { hue: 150, label: "Claim it" },
  later: { hue: 205, label: "Waiting" },
  missed: { hue: 0, label: "Closed" },
};

export function BirthdayPanel({ d }: { d: Discovery }) {
  const [data, setData] = useState<BirthdayResponse | null>(null);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [editing, setEditing] = useState(false);
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      const res = await get<BirthdayResponse>(`/api/discovery/birthday?filter=${filter}`);
      setData(res);
      if (res.birthday) {
        setMonth(res.birthday.month);
        setDay(res.birthday.day);
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't load the birthday offers.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveBirthday = async () => {
    const ok = await d.saveProfile({ birthMonth: month, birthDay: day });
    if (ok) {
      setEditing(false);
      await load();
    }
  };

  const mark = async (offerId: string, redeemed: boolean) => {
    try {
      await post("/api/discovery/birthday", { action: redeemed ? "redeem" : "unredeem", offerId });
      await load();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't mark that.");
    }
  };

  const rows = data?.offers ?? [];

  return (
    <div className="flex flex-col gap-5">
      <Reveal>
        <section className="dsc-glass p-5 sm:p-7" data-standout="birthday-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-warn)" }}>
            Birthday freebies
          </p>
          <div className="mt-2 flex items-center gap-5">
            <h2 className="dsc-h1">
              {data?.daysUntil === 0
                ? "Happy birthday"
                : data?.daysUntil != null
                  ? `${data.daysUntil} days to go`
                  : "Free on your birthday"}
            </h2>
            {/* The year as a ring. Several offers need you to have joined their
                club weeks ahead, so "how far round the year am I" is the thing
                that decides whether an offer is still reachable at all. */}
            {data?.daysUntil != null ? (
              <AnimatedCircularProgressBar
                dataComponent="magicui/animated-circular-progress-bar"
                value={Math.max(0, 365 - data.daysUntil)}
                min={0}
                max={365}
                gaugePrimaryColor="hsl(38 95% 62%)"
                gaugeSecondaryColor="rgba(255,255,255,.10)"
                className="size-[88px] shrink-0 text-[20px]"
                label={`${data.daysUntil}d`}
              />
            ) : null}
          </div>
          <p className="dsc-lede mt-3">{data?.summary ?? "Loading…"}</p>

          <div className="mt-5 flex flex-wrap gap-2">
            <button className="dsc-btn" onClick={() => setEditing(true)}>
              <Icon name="cake" size={18} />
              {data?.birthday ? `${MONTHS[data.birthday.month - 1]} ${data.birthday.day}` : "Add your birthday"}
            </button>
            {data?.birthday ? (
              <span className="dsc-chip">Private — only the month and day are stored</span>
            ) : null}
          </div>
        </section>
      </Reveal>

      {problem ? <Note tone="bad">{problem}</Note> : null}
      {data?.sourceNote ? <Note>{data.sourceNote}</Note> : null}

      <div className="dsc-scroll-x" role="group" aria-label="Kind of offer">
        {(data?.filters ?? []).map((f) => (
          <button key={f.id} className="dsc-chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {loading && rows.length === 0 ? (
        <div className="dsc-glass dsc-empty">Looking up what&apos;s free…</div>
      ) : rows.length === 0 ? (
        <Empty
          title="Nothing in this filter"
          body="Offers are only listed when we have the merchant's own page to point at. Pick another filter, or ask the owner to add one you know about."
          action={
            <button className="dsc-chip" onClick={() => setFilter("all")}>
              Show everything
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row, i) => {
            const style = STATE_STYLE[row.status.state] ?? STATE_STYLE.later;
            const used = data?.birthdayYear ? row.redeemedYears.includes(data.birthdayYear) : false;
            return (
              <Reveal key={row.offer.id} delay={Math.min(i * 35, 200)}>
                <article className="dsc-card flex h-full flex-col p-5" style={{ ["--dsc-hue" as string]: String(style.hue) }}>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <span
                      className="rounded-full px-3 py-1 text-[11.5px] font-bold"
                      style={{ background: `hsl(${style.hue} 75% 52% / .18)`, color: `hsl(${style.hue} 80% 76%)` }}
                    >
                      {style.label}
                    </span>
                    <Badge text={row.badge.text} hue={row.badge.hue} />
                  </div>

                  <h3 className="text-[19px] font-bold tracking-[-0.02em]">{row.offer.merchant}</h3>
                  <p className="mt-1 text-[14.5px] leading-snug">{row.offer.whatYouGet}</p>

                  <p className="mt-3 text-[13px] leading-relaxed" style={{ color: `hsl(${style.hue} 70% 78%)` }}>
                    {row.status.note}
                  </p>

                  <dl className="mt-3 flex flex-col gap-1 text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
                    {row.offer.loyaltyRequired ? (
                      <div className="flex gap-1.5">
                        <dt className="font-semibold">Needs:</dt>
                        <dd>
                          {row.offer.loyaltyName || "their rewards club"}
                          {row.offer.signupLeadDays > 0 ? `, joined ${row.offer.signupLeadDays} days ahead` : ""}
                        </dd>
                      </div>
                    ) : null}
                    {row.offer.validNote ? (
                      <div className="flex gap-1.5">
                        <dt className="font-semibold">Window:</dt>
                        <dd>{row.offer.validNote}</dd>
                      </div>
                    ) : null}
                    <div className="flex gap-1.5">
                      <dt className="font-semibold">Ends:</dt>
                      <dd>{row.expiry}</dd>
                    </div>
                  </dl>

                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    {row.offer.signupUrl ? (
                      <a className="dsc-chip" href={row.offer.signupUrl} target="_blank" rel="noreferrer noopener">
                        Join their club
                      </a>
                    ) : null}
                    <a className="dsc-chip" href={row.offer.source.url} target="_blank" rel="noreferrer noopener">
                      Check the offer
                    </a>
                    <button className="dsc-chip" onClick={() => void mark(row.offer.id, !used)} aria-pressed={used}>
                      <Icon name="check" size={14} />
                      {used ? "Used this year" : "Mark used"}
                    </button>
                    <button className="dsc-chip" onClick={() => void d.save("birthday", row.offer.id)}>
                      <Icon name="bookmark" size={14} />
                      Save
                    </button>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      )}

      {editing ? (
        <Sheet title="Your birthday" onClose={() => setEditing(false)}>
          <p className="dsc-lede mb-5">
            Month and day only — we don&apos;t ask for the year and there is nowhere to store it. It is never shown on
            your profile.
          </p>
          <div className="mb-5 grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                Month
              </span>
              <select className="dsc-input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                Day
              </span>
              <select className="dsc-input" value={day} onChange={(e) => setDay(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button className="dsc-btn w-full" onClick={() => void saveBirthday()} disabled={d.busy === "profile"}>
            {d.busy === "profile" ? "Saving…" : "Save it"}
          </button>
        </Sheet>
      ) : null}
    </div>
  );
}

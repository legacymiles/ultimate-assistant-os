"use client";

// ---------------------------------------------------------------------------
// The owner's desk: the moderation queue, what's flagged, source health and
// what is actually switched on.
//
// Approve and Verify are deliberately two different buttons. Approve means
// "worth showing" and publishes it as community-reported; Verify means "I have
// checked this myself" and is what every badge in the app reads. Rolling them
// into one is how unverified information ends up presented as confirmed.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { get, post, type AdminResponse } from "@/lib/discovery/client";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import { Badge, Empty, Icon, Note, Reveal, Stat } from "./parts";
import { NumberTicker } from "@/components/magicui/number-ticker";

/** What a scout run reports back. Mirrors ScoutResult on the server. */
interface ScoutAnswer {
  found: number;
  kept: number;
  bySource: { id: string; label: string; found: number; error: string }[];
  feedsDiscovered: number;
  note: string;
}

const QUEUES = [
  { id: "pending", label: "Waiting" },
  { id: "duplicate", label: "Possible duplicates" },
  { id: "approved", label: "Published" },
  { id: "rejected", label: "Turned down" },
];

export function AdminView({ d }: { d: Discovery }) {
  const [data, setData] = useState<AdminResponse | null>(null);
  const [status, setStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [working, setWorking] = useState("");
  const [scout, setScout] = useState<ScoutAnswer | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      setData(await get<AdminResponse>(`/api/discovery/admin?status=${status}`));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't open the desk.");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (body: Record<string, unknown>, key: string) => {
    setWorking(key);
    setProblem("");
    try {
      const res = await post<{ message?: string }>("/api/discovery/admin", body);
      if (res.message) d.setFlash(res.message);
      await load();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setWorking("");
    }
  };

  if (problem && !data) {
    return <Empty title="Owner only" body={problem} />;
  }

  const counts = data?.counts ?? {};
  const wiring = Object.entries(data?.wiring ?? {});

  return (
    <div className="flex flex-col gap-5">
      <Reveal>
        <header className="dsc-glass p-6 sm:p-8" data-standout="admin-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
            Owner
          </p>
          <h1 className="dsc-h1 mt-2">The desk</h1>
          <p className="dsc-lede mt-3">
            {counts.pending ? (
              <>
                <NumberTicker value={counts.pending} className="dsc-h1 align-baseline" data-component="magicui/number-ticker" />{" "}
                waiting to be checked.
              </>
            ) : (
              "Nothing waiting."
            )}{" "}
            {data?.reports.length ? `${data.reports.length} flagged by somebody.` : ""}
          </p>
        </header>
      </Reveal>

      {problem ? <Note tone="bad">{problem}</Note> : null}

      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Stat label="Places" value={String(counts.places ?? 0)} />
        <Stat label="Events" value={String(counts.events ?? 0)} />
        <Stat label="Deals" value={String(counts.deals ?? 0)} />
        <Stat label="Birthday offers" value={String(counts.birthdayOffers ?? 0)} hint="All source-backed" />
        <Stat label="Fuel reports" value={String(counts.fuelReports ?? 0)} hint={`${counts.stations ?? 0} stations mapped`} />
        <Stat label="People" value={String(counts.people ?? 0)} />
        <Stat label="Saves" value={String(counts.saves ?? 0)} />
      </div>

      {/* What is on and what is not, in plain words rather than env-var names. */}
      <section className="flex flex-col gap-3">
        <h2 className="dsc-h2">What&apos;s switched on</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {wiring.map(([key, w]) => (
            <article
              key={key}
              className="dsc-card p-4"
              style={{ ["--dsc-hue" as string]: w.on ? "150" : "38" }}
            >
              <span className="flex items-center gap-2 text-[14.5px] font-bold">
                <Icon name={w.on ? "check" : "shield"} size={17} />
                {key === "fuelAverages" ? "Fuel averages" : key[0].toUpperCase() + key.slice(1)}
              </span>
              <p className="mt-1.5 text-[12.5px] leading-relaxed" style={{ color: "var(--dsc-dim)" }}>
                {w.note}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="dsc-h2">Submissions</h2>
        <div className="dsc-scroll-x" role="group" aria-label="Which queue">
          {QUEUES.map((q) => (
            <button key={q.id} className="dsc-chip" aria-pressed={status === q.id} onClick={() => setStatus(q.id)}>
              {q.label}
            </button>
          ))}
        </div>

        {loading && !data ? (
          <div className="dsc-glass dsc-empty">Loading the queue…</div>
        ) : (data?.submissions ?? []).length === 0 ? (
          <Empty title="Nothing in this queue" body="Community submissions land here before anything goes live." />
        ) : (
          <div className="dsc-glass overflow-x-auto">
            <table className="dsc-table">
              <thead>
                <tr>
                  <th>What</th>
                  <th>Kind</th>
                  <th>Where</th>
                  <th>Sent</th>
                  <th>Note</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(data?.submissions ?? []).map((s) => (
                  <tr key={s.id}>
                    <td>
                      <span className="block font-bold">{String(s.payload.name ?? "—")}</span>
                      <span className="block max-w-[34ch] truncate text-[12px]" style={{ color: "var(--dsc-dim)" }}>
                        {String(s.payload.description ?? "")}
                      </span>
                    </td>
                    <td>{s.kind}</td>
                    <td>{String(s.payload.city ?? "—")}</td>
                    <td className="whitespace-nowrap">{new Date(s.createdAt).toLocaleDateString()}</td>
                    <td className="max-w-[26ch] text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
                      {s.reviewerNote || (s.duplicateOf ? "Looks like one we have" : "")}
                    </td>
                    <td className="whitespace-nowrap">
                      {s.status === "approved" ? (
                        <Badge text="Published" hue={150} />
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            className="dsc-chip"
                            disabled={working === `ap:${s.id}`}
                            onClick={() => void run({ action: "approve", id: s.id }, `ap:${s.id}`)}
                          >
                            Publish
                          </button>
                          <button
                            className="dsc-chip"
                            disabled={working === `apv:${s.id}`}
                            onClick={() => void run({ action: "approve", id: s.id, alsoVerify: true }, `apv:${s.id}`)}
                            title="Publish it AND record that you checked it yourself"
                          >
                            Publish + I checked it
                          </button>
                          <button
                            className="dsc-chip"
                            disabled={working === `rj:${s.id}`}
                            onClick={() => void run({ action: "reject", id: s.id }, `rj:${s.id}`)}
                          >
                            Turn down
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(data?.reports ?? []).length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="dsc-h2">Flagged by somebody</h2>
          <div className="dsc-glass overflow-x-auto">
            <table className="dsc-table">
              <thead>
                <tr>
                  <th>What</th>
                  <th>Why</th>
                  <th>When</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(data?.reports ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="font-mono text-[12px]">
                      {r.kind}/{r.targetId}
                    </td>
                    <td>
                      {r.reason}
                      {r.note ? (
                        <span className="block text-[12px]" style={{ color: "var(--dsc-dim)" }}>
                          {r.note}
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap">{new Date(r.createdAt).toLocaleDateString()}</td>
                    <td className="whitespace-nowrap">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          className="dsc-chip"
                          onClick={() => void run({ action: "verify", kind: r.kind, id: r.targetId }, `v:${r.id}`)}
                        >
                          I checked it — it&apos;s fine
                        </button>
                        <button
                          className="dsc-chip"
                          onClick={() => void run({ action: "remove", kind: r.kind, id: r.targetId }, `rm:${r.id}`)}
                        >
                          Hide it
                        </button>
                        <button
                          className="dsc-chip"
                          onClick={() => void run({ action: "resolve-report", id: r.id, outcome: "dismissed" }, `d:${r.id}`)}
                        >
                          Nothing wrong
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* The Event Scout. Owner-pressed, never on a timer: a sweep reads a lot
          of other people's calendars, and what it brings back needs a person
          to look at it before anybody drives anywhere on it. */}
      <section className="dsc-glass flex flex-col gap-3 p-5 sm:p-7">
        <h2 className="dsc-h2">Go and find events</h2>
        <p className="dsc-lede">
          Reads calendars that venues around {d.where.label || "a town"} publish themselves — libraries, parks,
          churches, breweries, universities — plus Ticketmaster when its key is set. Nothing it finds is marked
          confirmed; it lands as &ldquo;found automatically&rdquo; for you to check.
        </p>
        {scout ? <Note tone={scout.kept > 0 ? "info" : "warn"}>{scout.note}</Note> : null}
        {scout && scout.bySource.length > 0 ? (
          <ul className="flex flex-col gap-1 text-[13px]" style={{ color: "var(--dsc-dim)" }}>
            {scout.bySource.map((row) => (
              <li key={row.id}>
                <strong style={{ color: "var(--dsc-ink)" }}>{row.label}</strong>: {row.found} found
                {row.error ? ` — ${row.error}` : ""}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button
            className="dsc-btn"
            disabled={working === "scout" || !d.where.coords}
            onClick={async () => {
              if (!d.where.coords) return;
              setWorking("scout");
              setProblem("");
              try {
                setScout(
                  await post<ScoutAnswer>("/api/discovery/admin", {
                    action: "scout",
                    lat: d.where.coords.lat,
                    lng: d.where.coords.lng,
                    radiusMi: 25,
                  }),
                );
                await load();
              } catch (e) {
                setProblem(e instanceof Error ? e.message : "The sweep didn't finish.");
              } finally {
                setWorking("");
              }
            }}
          >
            <Icon name="calendar" size={18} />
            {working === "scout" ? "Reading calendars…" : "Sweep for events near here"}
          </button>
          {!d.where.coords ? (
            <span className="dsc-chip" style={{ color: "var(--dsc-warn)" }}>
              Set a location first — the scout needs somewhere to look
            </span>
          ) : null}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="dsc-h2">Where the data comes from</h2>
        <div className="dsc-glass overflow-x-auto">
          <table className="dsc-table">
            <thead>
              <tr>
                <th>Source</th>
                <th>State</th>
                <th>Last run</th>
                <th>Brought back</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {(data?.sources ?? []).map((s) => (
                <tr key={s.id}>
                  <td className="font-bold">{s.label}</td>
                  <td>
                    <Badge
                      text={s.ok ? "Working" : "Needs setting up"}
                      hue={s.ok ? 150 : 38}
                    />
                  </td>
                  <td className="whitespace-nowrap text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
                    {s.lastRunAt ? new Date(s.lastRunAt).toLocaleString() : "Never"}
                  </td>
                  <td className="tabular-nums">{s.lastCount}</td>
                  <td className="max-w-[40ch] text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
                    {s.lastError || s.reason}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

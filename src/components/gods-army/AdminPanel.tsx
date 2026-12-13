"use client";

// ---------------------------------------------------------------------------
// God's Army — the owner's dashboard.
//
// Shown on the Feature Rail only when /api/gods-army/me says the caller is an
// owner. That is a convenience, not the lock: /api/gods-army/admin checks the
// owner on the server and answers a player with 403 (route.test.ts proves it).
//
// One dense table of players (the owner reads screens as databases), the
// totals over it, and one player's whole record with Reset and the role switch.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { NumberTicker } from "@/components/ui/number-ticker";
import { PanelHead } from "./Panels";
import { kd, winRate, type Profile } from "@/lib/gods-army/profile";
import { SHOP_BY_ID } from "@/lib/gods-army/economy";
import { fighter } from "@/lib/gods-army/roster";
import type { DashboardTotals, PlayerRow } from "@/lib/gods-army/account";

interface Overview {
  players: PlayerRow[];
  totals: DashboardTotals;
  switches: { mail: boolean; billing: boolean; serverKey: boolean };
}

function ago(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const m = Math.round(ms / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export default function AdminPanel({ calm, myEmail }: { calm: boolean; myEmail: string | null }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/gods-army/admin", { cache: "no-store" });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error ?? `The dashboard answered ${res.status}.`);
      setData(out as Overview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the dashboard.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = data?.players ?? [];
    return q ? all.filter((p) => p.handle.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)) : all;
  }, [data, query]);

  const t = data?.totals;
  const tiles: { label: string; value: number; sub: string }[] = t
    ? [
        { label: "Players", value: t.players, sub: `${t.newWeek} new this week` },
        { label: "Active this week", value: t.activeWeek, sub: "played or saved in 7 days" },
        { label: "Matches played", value: t.matches, sub: "by signed-in players" },
        { label: "Rooms opened", value: t.roomsOpened, sub: "online lobbies started" },
        { label: "Crew invites", value: t.invitesSent, sub: "emails sent" },
        { label: "Faith held", value: t.faithHeld, sub: "in players' pockets now" },
        { label: "Faith earned", value: t.faithEarned, sub: "from matches, all time" },
        { label: "Faith spent", value: t.faithSpent, sub: "in the shop, all time" },
      ]
    : [];

  return (
    <div className="ga-panel ga-admin" data-standout>
      <PanelHead
        title="Owner dashboard"
        sub="Every signed-in player, what they have played, and the Faith economy. Only owners can open this — the server checks."
      />

      {error && (
        <div className="ga-note" role="alert">
          {error}{" "}
          <button type="button" className="ga-ghost-btn" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      {data && (
        <p className="ga-admin-switches">
          <span className="ga-chip" data-on={data.switches.mail ? "1" : "0"}>
            Email: {data.switches.mail ? "on" : "off — no RESEND_API_KEY, nothing is sent"}
          </span>
          <span className="ga-chip">Billing: off — the game is free</span>
          {!data.switches.serverKey && <span className="ga-chip">Server key missing</span>}
        </p>
      )}

      {t && (
        <div className="ga-kpis" data-component="@magicui/number-ticker">
          {tiles.map((k) => (
            <div key={k.label} className="ga-kpi">
              <span className="ga-eyebrow">{k.label}</span>
              <strong className="ga-num">
                <NumberTicker value={k.value} startValue={calm ? k.value : 0} className="!text-inherit" />
              </strong>
              <small>{k.sub}</small>
            </div>
          ))}
        </div>
      )}

      {data && (
        <>
          <div className="ga-admin-bar">
            <label className="ga-sr" htmlFor="ga-admin-q">
              Find a player
            </label>
            <input
              id="ga-admin-q"
              type="search"
              placeholder="Find a player by handle or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="button" className="ga-ghost-btn" onClick={() => void load()}>
              Refresh
            </button>
          </div>

          {data.players.length === 0 ? (
            <div className="ga-note">
              <strong>No players yet.</strong> The first person to sign in on God&rsquo;s Army and play appears here
              with their record. Share <span className="ga-num">/apps/gods-army</span> to get them in.
            </div>
          ) : (
            <div className="ga-table-wrap">
              <table className="ga-table ga-admin-table">
                <thead>
                  <tr>
                    <th>Handle</th>
                    <th>Email</th>
                    <th>Rank</th>
                    <th className="ga-num">Matches</th>
                    <th className="ga-num">Wins</th>
                    <th className="ga-num">Kills</th>
                    <th className="ga-num">Faith</th>
                    <th>Role</th>
                    <th>Last saved</th>
                    <th>Record</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.userId} data-open={openId === p.userId ? "1" : "0"}>
                      <td>{p.handle}</td>
                      <td>{p.email || "—"}</td>
                      <td>{p.rank}</td>
                      <td className="ga-num">{p.matches}</td>
                      <td className="ga-num">{p.wins}</td>
                      <td className="ga-num">{p.kills}</td>
                      <td className="ga-num">{p.faith.toLocaleString()}</td>
                      <td>{p.role === "owner" ? "Owner" : "Player"}</td>
                      <td>{ago(p.updatedAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="ga-chip"
                          data-on={openId === p.userId ? "1" : "0"}
                          onClick={() => setOpenId(openId === p.userId ? null : p.userId)}
                        >
                          {openId === p.userId ? "Close" : "Open"}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={10}>Nobody matches &ldquo;{query}&rdquo;.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {openId && (
        <PlayerRecord
          key={openId}
          id={openId}
          self={data?.players.find((p) => p.userId === openId)?.email === myEmail}
          onChanged={() => void load()}
        />
      )}
    </div>
  );
}

function PlayerRecord({ id, self, onChanged }: { id: string; self: boolean; onChanged: () => void }) {
  const [rec, setRec] = useState<{ row: PlayerRow; profile: Profile } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/gods-army/admin?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error ?? String(res.status));
      setRec(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load that record.");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(body: Record<string, string>, done: string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/gods-army/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: id, ...body }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error ?? String(res.status));
      setNote(done);
      setArmed(false);
      await load();
      onChanged();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="ga-note">{error}</div>;
  if (!rec) return <p className="ga-empty">Opening the record…</p>;
  const { row, profile } = rec;
  const s = profile.stats;
  const items = profile.owned.map((i) => SHOP_BY_ID[i]?.name ?? i);

  return (
    <section className="ga-admin-record" aria-label={`${row.handle}'s record`}>
      <header>
        <span className="ga-eyebrow">Player record</span>
        <h3>
          {row.handle} <small>{row.callsign}</small>
        </h3>
        <p>
          {row.email} · joined {new Date(row.createdAt).toLocaleDateString()} · {row.role === "owner" ? "Owner" : "Player"} ·
          Plan: Free
        </p>
      </header>

      <div className="ga-admin-record-grid">
        <table className="ga-table ga-stats-table">
          <tbody>
            <tr><th>Faith</th><td className="ga-num">{profile.coins.toLocaleString()}</td></tr>
            <tr><th>Faith earned / spent</th><td className="ga-num">{row.economy.earned.toLocaleString()} / {row.economy.spent.toLocaleString()}</td></tr>
            <tr><th>Matches · win rate</th><td className="ga-num">{s.matches} · {winRate(s)}%</td></tr>
            <tr><th>Kills · deaths · K/D</th><td className="ga-num">{s.kills} · {s.deaths} · {kd(s)}</td></tr>
            <tr><th>MVPs · best streak</th><td className="ga-num">{s.mvps} · {s.bestStreak}</td></tr>
          </tbody>
        </table>
        <div>
          <span className="ga-eyebrow">Fighters ({profile.unlockedFighters.length})</span>
          <p>{profile.unlockedFighters.map((f) => fighter(f).name).join(", ")}</p>
          <span className="ga-eyebrow">Weapons and skins ({items.length})</span>
          <p>{items.length ? items.join(", ") : "None bought yet."}</p>
          <span className="ga-eyebrow">Squads</span>
          <p>{profile.squads.map((q) => `${q.name}: ${fighter(q.fighterId).name}`).join(" · ")}</p>
        </div>
      </div>

      <div className="ga-admin-actions">
        <div>
          <button
            type="button"
            className="ga-ghost-btn ga-danger"
            disabled={busy}
            onClick={() => (armed ? void act({ action: "reset" }, `${row.handle}'s record was reset.`) : setArmed(true))}
          >
            {armed ? `Yes — wipe ${row.handle}'s record` : "Reset record"}
          </button>
          <small>
            {armed
              ? "Press again to confirm. This cannot be undone."
              : "Puts their Faith, fighters, weapons, skins, squads and stats back to a new player's. Their handle and sign-in stay."}
          </small>
        </div>
        <div>
          <button
            type="button"
            className="ga-ghost-btn"
            disabled={busy || (self && row.role === "owner")}
            onClick={() =>
              void act(
                { action: "role", role: row.role === "owner" ? "player" : "owner" },
                row.role === "owner" ? `${row.handle} is a player again.` : `${row.handle} is now an owner.`,
              )
            }
          >
            {row.role === "owner" ? "Make a player" : "Make an owner"}
          </button>
          <small>
            {self && row.role === "owner"
              ? "That's you — another owner has to change your role."
              : row.role === "owner"
                ? "Takes away this dashboard. Owners set on the server stay owners."
                : "Gives them this dashboard: every player's record, and reset."}
          </small>
        </div>
      </div>
      {note && <p className="ga-account-msg" role="status">{note}</p>}
    </section>
  );
}

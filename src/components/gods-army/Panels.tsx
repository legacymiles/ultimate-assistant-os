"use client";

// ---------------------------------------------------------------------------
// Everything that is not the match: Gear Hub, Shop, Squad, Profile, Friends,
// Crew, your own music, and the room you share with the people you play.
//
// Dense tables over card grids, because that is how the owner reads a screen.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";
import { NumberTicker } from "@/components/ui/number-ticker";
import { BorderBeam } from "@/components/ui/border-beam";
import { ChatBox } from "./Chat";
import FighterPoster from "./FighterPoster";
import { MODE_HUE, ModeEmblem, NEW_MODES } from "./ModeEmblem";
import { abilityBlurb, abilityLabel } from "./DeployScreen";
import { hasTrack, playTrack, setTrack, setTrackVolume, stopTrack } from "./sound";
import type { ChatMsg, ChatScope } from "@/lib/gods-army/chat";
import { ROSTER, fighter, CALLSIGNS } from "@/lib/gods-army/roster";
import { MAPS } from "@/lib/gods-army/maps";
import { MODES, type ModeId } from "@/lib/gods-army/modes";
import { SHOP_BY_ID, SKINS, WEAPONS, fighterItems, type ShopItem } from "@/lib/gods-army/economy";
import {
  buy,
  hasFighter,
  kd,
  rankFor,
  setSquad,
  winRate,
  type Profile,
} from "@/lib/gods-army/profile";
import { isJoinable, joinBlockedBecause, type OpenGame, type StartVote } from "@/lib/gods-army/lobby";
import type { Member } from "@/lib/gods-army/net";
import { SIGN_IN_HREF, type Account } from "./useAccount";

export interface PanelProps {
  profile: Profile;
  setProfile: (p: Profile) => void;
}

export type InviteFn = (email: string, room: string | null) => Promise<{ ok: boolean; message: string }>;

/** Where this record lives, said plainly, with the one thing to do about it. */
function AccountCard({ account }: { account: Account }) {
  const signed = account.signedIn;
  const state =
    account.mode === "loading"
      ? "Checking your account…"
      : account.mode === "setup"
        ? "Accounts aren't set up on this server yet — your record is on this device."
        : !account.configured
          ? "Accounts are off on this server — your record lives on this device."
          : !signed
            ? "Playing as a guest — this record lives on this device only."
            : account.mode === "saving"
              ? "Saving to your account…"
              : account.mode === "offline"
                ? "Saved on this device — your account will catch up."
                : "Saved to your account. It follows you to any device you sign in on.";
  return (
    <div className="ga-account" data-mode={account.mode} aria-live="polite">
      <div className="ga-account-text">
        <span className="ga-eyebrow">Account</span>
        <strong>{signed ? account.email : "Guest"}</strong>
        <p>{state}</p>
        {account.message && <p className="ga-account-msg">{account.message}</p>}
      </div>
      <div className="ga-account-side">
        {signed ? (
          <>
            <span className="ga-chip" data-on={account.role === "owner" ? "1" : "0"}>
              {account.role === "owner" ? "Owner — the Admin tab is yours" : "Player"}
            </span>
            <span className="ga-chip">Plan: Free</span>
          </>
        ) : account.configured && account.mode !== "setup" ? (
          <>
            <a className="ga-primary ga-account-cta" href={SIGN_IN_HREF} data-primary>
              Sign in to keep your progress
            </a>
            <small>Your Faith, fighters and stats move to your account and follow you to any device.</small>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** "Your crew invited you" — one email with a link, and the room code if a room is open. */
function InviteForm({ account, invite, roomCode }: { account: Account; invite: InviteFn; roomCode: string | null }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  if (!account.signedIn) {
    return (
      <div className="ga-invite">
        <div>
          <strong>Invite your crew by email</strong>
          <p>
            Signed-in players can email a friend an invite.{" "}
            {account.configured ? <a href={SIGN_IN_HREF}>Sign in</a> : "Accounts are off on this server"} — or share
            your room link from Battle.
          </p>
        </div>
      </div>
    );
  }
  return (
    <form
      className="ga-invite"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setResult(await invite(email, roomCode));
        setBusy(false);
      }}
    >
      <div>
        <strong>Invite your crew by email</strong>
        <p>
          Sends one email from God&rsquo;s Army with a link to the game{roomCode ? ` and your room code ${roomCode}` : ""}. Ten a
          day; never to someone who turned invites off.
        </p>
      </div>
      <div className="ga-invite-row">
        <label className="ga-sr" htmlFor="ga-invite-email">
          Friend&rsquo;s email
        </label>
        <input
          id="ga-invite-email"
          type="email"
          name="email"
          autoComplete="off"
          placeholder="friend@example.com"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" className="ga-ghost-btn" disabled={busy || !email}>
          {busy ? "Sending…" : "Send invite"}
        </button>
      </div>
      {result && (
        <p className={result.ok ? "ga-account-msg" : "ga-warn"} role="status">
          {result.message}
        </p>
      )}
    </form>
  );
}

// --- Gear Hub ---------------------------------------------------------------

export function GearHub({ profile, setProfile }: PanelProps) {
  const [slot, setSlot] = useState(profile.activeSquad);
  const squad = profile.squads[slot];
  const f = fighter(squad.fighterId);
  const ownedWeapons = WEAPONS.filter((w) => profile.owned.includes(w.id));
  const ownedSkins = SKINS.filter((s) => profile.owned.includes(s.id));

  return (
    <div className="ga-panel ga-gear" data-standout>
      <PanelHead
        title="Gear Hub"
        sub="Three squads, saved. Switch between them without leaving the lobby."
      />

      <div className="ga-squad-tabs" role="tablist">
        {profile.squads.map((s, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={slot === i}
            data-on={slot === i ? "1" : "0"}
            onClick={() => setSlot(i)}
          >
            <strong>{s.name}</strong>
            <small>{fighter(s.fighterId).name}</small>
          </button>
        ))}
        <button
          type="button"
          className="ga-squad-active"
          data-on={profile.activeSquad === slot ? "1" : "0"}
          onClick={() => setProfile({ ...profile, activeSquad: slot })}
        >
          {profile.activeSquad === slot ? "Deploying with this" : "Deploy with this"}
        </button>
      </div>

      <div className="ga-gear-body">
        <div className="ga-gear-stage" data-component="@magicui/border-beam">
          <FighterPoster fighterId={squad.fighterId} side="holy" />
          <BorderBeam size={140} duration={9} colorFrom="#ffd25e" colorTo="#4fd3ff" />
          <div className="ga-gear-caption">
            <h3>{f.name}</h3>
            <span className="ga-callsign">{f.alias}</span>
            <p>
              <strong>{abilityLabel(f.ability)}</strong> — {abilityBlurb(f.ability)}
            </p>
          </div>
        </div>

        <div className="ga-gear-lists">
          <GearList
            label="Fighter"
            rows={ROSTER.filter((r) => hasFighter(profile, r.id)).map((r) => ({
              id: r.id,
              name: r.name,
              note: r.alias,
              thumb: r.id,
            }))}
            value={squad.fighterId}
            onPick={(id) => id && setProfile(setSquad(profile, slot, { fighterId: id }))}
          />
          <GearList
            label="Weapon"
            empty="Nothing bought yet — the Shop has five."
            allowNone="Standard issue"
            rows={ownedWeapons.map((w) => ({ id: w.id, name: w.name, note: w.blurb }))}
            value={squad.weaponId}
            onPick={(id) => setProfile(setSquad(profile, slot, { weaponId: id }))}
          />
          <GearList
            label="Skin"
            empty="Nothing bought yet — the Shop has six."
            allowNone="Default colours"
            rows={ownedSkins.map((s) => ({ id: s.id, name: s.name, note: s.blurb }))}
            value={squad.skinId}
            onPick={(id) => setProfile(setSquad(profile, slot, { skinId: id }))}
          />
        </div>
      </div>
    </div>
  );
}

function GearList({
  label,
  rows,
  value,
  onPick,
  empty,
  allowNone,
}: {
  label: string;
  rows: { id: string; name: string; note: string; thumb?: string }[];
  value: string | null;
  onPick: (id: string | null) => void;
  empty?: string;
  allowNone?: string;
}) {
  return (
    <section className="ga-gear-list">
      <span className="ga-eyebrow">{label}</span>
      {rows.length === 0 && empty ? (
        <p className="ga-empty">{empty}</p>
      ) : (
        <ul data-grid={rows.some((r) => r.thumb) ? "1" : "0"}>
          {allowNone && (
            <li>
              <button type="button" data-on={value === null ? "1" : "0"} onClick={() => onPick(null)}>
                <strong>{allowNone}</strong>
                <small>No modifier.</small>
              </button>
            </li>
          )}
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" data-on={value === r.id ? "1" : "0"} data-thumb={r.thumb ? "1" : "0"} onClick={() => onPick(r.id)}>
                {r.thumb && <FighterPoster fighterId={r.thumb} side="holy" size="thumb" lazy className="ga-row-thumb" />}
                <span>
                  <strong>{r.name}</strong>
                  <small>{r.note}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// --- Shop -------------------------------------------------------------------

export function Shop({ profile, setProfile }: PanelProps) {
  const [note, setNote] = useState<string | null>(null);
  const groups: { label: string; items: ShopItem[] }[] = [
    { label: "Fighters", items: fighterItems() },
    { label: "Weapons", items: WEAPONS },
    { label: "Skins", items: SKINS },
  ];

  const take = (item: ShopItem) => {
    const r = buy(profile, item.id);
    if (r.ok) {
      setProfile(r.profile);
      setNote(`${item.name} is yours.`);
    } else {
      setNote(r.reason ?? "No.");
    }
  };

  return (
    <div className="ga-panel" data-standout>
      <PanelHead
        title="Shop"
        sub="Everything here is earned by playing. No prices, no card, no paywall — the only currency is Faith."
      />
      <div className="ga-coins" data-component="@magicui/number-ticker">
        <span className="ga-eyebrow">Your Faith</span>
        <NumberTicker value={profile.coins} className="ga-ticker" />
      </div>
      {note && <p className="ga-note" role="status">{note}</p>}

      <section className="ga-shop-group">
        <h3>Fighters</h3>
        <ul className="ga-shop-cards">
          {fighterItems().map((i) => {
            const id = i.fighterId!;
            const owned = hasFighter(profile, id);
            const short = !owned && profile.coins < i.cost;
            const f = fighter(id);
            return (
              <li key={i.id} className="ga-shop-card" data-owned={owned ? "1" : "0"} data-short={short ? "1" : "0"}>
                <FighterPoster fighterId={id} side="holy" size="thumb" lazy />
                <FighterPoster fighterId={id} side="fallen" size="thumb" lazy className="ga-shop-card-flip" />
                <div className="ga-shop-card-body">
                  <strong>{f.name}</strong>
                  <small>{f.alias === abilityLabel(f.ability) ? f.alias : `${f.alias} · ${abilityLabel(f.ability)}`}</small>
                  <p>{i.blurb}</p>
                  <div className="ga-shop-card-foot">
                    <span className="ga-shop-cost">{owned ? "Yours" : `${i.cost.toLocaleString()} Faith`}</span>
                    <button type="button" className="ga-buy" disabled={owned || short} onClick={() => take(i)}>
                      {owned ? "Owned" : short ? `Need ${(i.cost - profile.coins).toLocaleString()}` : "Unlock"}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {groups.filter((g) => g.label !== "Fighters").map((g) => (
        <section key={g.label} className="ga-shop-group">
          <h3>{g.label}</h3>
          <table className="ga-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>What it does</th>
                <th>Cost</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {g.items.map((i) => {
                const owned =
                  i.kind === "fighter" && i.fighterId
                    ? hasFighter(profile, i.fighterId)
                    : profile.owned.includes(i.id);
                return (
                  <tr key={i.id} data-owned={owned ? "1" : "0"}>
                    <td>
                      <strong>{i.name}</strong>
                    </td>
                    <td>{i.blurb}</td>
                    <td className="ga-num">{i.cost.toLocaleString()}</td>
                    <td>
                      <button
                        type="button"
                        className="ga-buy"
                        disabled={owned || profile.coins < i.cost}
                        onClick={() => take(i)}
                      >
                        {owned ? "Owned" : profile.coins < i.cost ? `Need ${(i.cost - profile.coins).toLocaleString()}` : "Unlock"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

// --- Profile ----------------------------------------------------------------

export function ProfilePanel({ profile, setProfile, account }: PanelProps & { account: Account }) {
  const s = profile.stats;
  const rank = rankFor(s.kills);
  return (
    <div className="ga-panel" data-standout>
      <PanelHead title="Profile" sub="Who you are in the lobby, and what you have done in it." />

      {/* The player card: your squad's fighter, your name, your rank. */}
      <div className="ga-player-card" data-component="@magicui/border-beam">
        <FighterPoster fighterId={profile.squads[profile.activeSquad].fighterId} side="holy" className="ga-player-art" />
        <div className="ga-player-info">
          <span className="ga-eyebrow">{profile.callsign}</span>
          <strong className="ga-player-name">{profile.handle || "Recruit"}</strong>
          <span className="ga-player-rank">
            <small>Rank</small> {rank.name}
          </span>
          <div className="ga-rank-bar" role="progressbar" aria-label="Progress to the next rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rank.into * 100)}>
            <i style={{ transform: `scaleX(${rank.into})` }} />
          </div>
          <small>
            {rank.next === null ? "Nothing above this one." : `${rank.next - s.kills} eliminations to the next rank.`}
          </small>
          <ul className="ga-stat-tiles">
            <StatTile label="Matches" value={s.matches} />
            <StatTile label="Win rate" value={`${winRate(s)}%`} />
            <StatTile label="K/D" value={kd(s)} />
            <StatTile label="Eliminations" value={s.kills} />
            <StatTile label="MVPs" value={s.mvps} />
            <StatTile label="Best streak" value={s.bestStreak} />
          </ul>
        </div>
        <BorderBeam size={160} duration={10} colorFrom="#ffd25e" colorTo="#ff3b4d" />
      </div>

      <AccountCard account={account} />

      <div className="ga-profile-grid">
        <div className="ga-field">
          <label htmlFor="ga-handle">Handle</label>
          <input
            id="ga-handle"
            name="handle"
            autoComplete="nickname"
            value={profile.handle}
            maxLength={18}
            onChange={(e) => setProfile({ ...profile, handle: e.target.value })}
          />
          <small>What the kill feed calls you.</small>
        </div>
        <div className="ga-field">
          <label htmlFor="ga-callsign">Callsign</label>
          <select
            id="ga-callsign"
            value={profile.callsign}
            onChange={(e) => setProfile({ ...profile, callsign: e.target.value })}
          >
            {CALLSIGNS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <small>Sits under your handle on the deploy card.</small>
        </div>
        <div className="ga-field">
          <label htmlFor="ga-emblem">Emblem</label>
          <input
            id="ga-emblem"
            type="range"
            min={0}
            max={11}
            value={profile.emblem}
            onChange={(e) => setProfile({ ...profile, emblem: Number(e.target.value) })}
          />
          <div className="ga-emblem-row">
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className="ga-emblem" data-on={profile.emblem === i ? "1" : "0"} data-i={i} />
            ))}
          </div>
        </div>
        <div className="ga-field">
          <span className="ga-label">Invites</span>
          <button
            type="button"
            className="ga-toggle"
            role="switch"
            aria-checked={profile.invitesOpen}
            data-on={profile.invitesOpen ? "1" : "0"}
            onClick={() => setProfile({ ...profile, invitesOpen: !profile.invitesOpen })}
          >
            <i />
            <span>{profile.invitesOpen ? "Anyone can invite me" : "Friends only"}</span>
          </button>
          <small>Turn it off and only people on your list can pull you into a lobby.</small>
        </div>
      </div>

      <h3 className="ga-sub-head">Every number</h3>
      <table className="ga-table ga-stats-table">
        <tbody>
          <StatRow label="Wins" value={s.wins} />
          <StatRow label="Losses" value={s.losses} />
          <StatRow label="Plot Twists" value={s.ties} />
          <StatRow label="Deaths" value={s.deaths} />
          <StatRow label="Damage dealt" value={Math.round(s.damage).toLocaleString()} />
        </tbody>
      </table>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string | number }) {
  return (
    <li className="ga-stat-tile">
      <b>{value}</b>
      <span>{label}</span>
    </li>
  );
}

function StatRow({ label, value }: { label: string; value: string | number }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className="ga-num">{value}</td>
    </tr>
  );
}

// --- Friends and Crew -------------------------------------------------------

export function FriendsPanel({
  profile,
  setProfile,
  account,
  invite,
  roomCode,
}: PanelProps & { account: Account; invite: InviteFn; roomCode: string | null }) {
  const online = profile.friends.filter((f) => f.online);
  const offline = profile.friends.filter((f) => !f.online);
  const toggleCrew = (id: string) =>
    setProfile({
      ...profile,
      friends: profile.friends.map((f) => (f.id === id ? { ...f, crew: !f.crew } : f)),
    });

  return (
    <div className="ga-panel" data-standout>
      <PanelHead
        title="Friends & Crew"
        sub={
          profile.invitesOpen
            ? "Invites are open — anyone can pull you into a lobby."
            : "Invites are off. Only the people on this list can reach you."
        }
      />

      {profile.crew && (
        <div className="ga-crew-card" data-component="@magicui/border-beam">
          <span className="ga-crew-tag">{profile.crew.tag}</span>
          <div>
            <strong>{profile.crew.name}</strong>
            <p>{profile.crew.motto}</p>
            <small>{profile.friends.filter((f) => f.crew).length + 1} in the crew</small>
          </div>
          <BorderBeam size={80} duration={10} colorFrom="#4fd3ff" colorTo="#ffd25e" />
        </div>
      )}

      <InviteForm account={account} invite={invite} roomCode={roomCode} />

      <table className="ga-table">
        <thead>
          <tr>
            <th>Fighter</th>
            <th>Callsign</th>
            <th>Last seen</th>
            <th>Crew</th>
          </tr>
        </thead>
        <tbody>
          {[...online, ...offline].map((f) => (
            <tr key={f.id} data-online={f.online ? "1" : "0"}>
              <td>
                <span className="ga-dot" data-on={f.online ? "1" : "0"} />
                {f.name}
              </td>
              <td>{f.callsign}</td>
              <td className="ga-num">{f.online ? "in a match" : lastSeen(f.lastSeen)}</td>
              <td>
                <button
                  type="button"
                  className="ga-chip"
                  data-on={f.crew ? "1" : "0"}
                  onClick={() => toggleCrew(f.id)}
                >
                  {f.crew ? "In crew" : "Add"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function lastSeen(mins: number): string {
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / (60 * 24))}d ago`;
}

// --- Your own music ---------------------------------------------------------

export function MusicPanel({ profile, setProfile }: PanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [vol, setVol] = useState(50);
  const [playing, setPlaying] = useState(false);

  return (
    <div className="ga-panel" data-standout>
      <PanelHead
        title="Your music"
        sub="Drop in a track and it plays while you fight. It never leaves this device — nothing is uploaded."
      />

      <div className="ga-music">
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            const name = setTrack(file);
            setProfile({ ...profile, trackName: name });
            setPlaying(false);
          }}
        />
        <button type="button" className="ga-primary" onClick={() => fileRef.current?.click()}>
          Choose a track
        </button>

        <div className="ga-music-now">
          <span className="ga-eyebrow">Battle track</span>
          <strong>{profile.trackName ?? "None — the game plays its own."}</strong>
          {profile.trackName && !hasTrack() && (
            <small className="ga-warn">
              Pick it again — a track only lives for as long as the tab is open.
            </small>
          )}
        </div>

        <div className="ga-music-controls">
          <button
            type="button"
            className="ga-ghost-btn"
            disabled={!hasTrack()}
            onClick={() => {
              if (playing) {
                stopTrack();
                setPlaying(false);
              } else {
                playTrack();
                setPlaying(true);
              }
            }}
          >
            {playing ? "Stop" : "Preview"}
          </button>
          <label className="ga-field ga-vol">
            <span className="ga-label">Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={vol}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVol(v);
                setTrackVolume(v / 100);
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

// --- Play: modes, maps, rooms ----------------------------------------------

export interface PlayPanelProps {
  profile: Profile;
  modeId: ModeId;
  mapId: string;
  setModeId: (m: ModeId) => void;
  setMapId: (m: string) => void;
  onPlay: () => void;
  net: {
    available: boolean;
    code: string | null;
    status: "connecting" | "open" | "closed" | "offline" | null;
    members: Member[];
    isHost: boolean;
    create: () => void;
    join: (code: string) => void;
    leave: () => void;
    link: string | null;
    /** Open games anyone can join without a code, already sorted. */
    games: OpenGame[];
    /** Where the show of hands stands: "1 of 2 ready". */
    vote: StartVote;
    iVoted: boolean;
    /** Why the match cannot start yet, in plain words. "" when it can. */
    startBlocked: string;
    /** Fill the empty seats with bots. */
    bots: boolean;
    setBots: (on: boolean) => void;
    /** Only the host sets the room's bots choice. */
    canSetBots: boolean;
  };
  chat: {
    messages: ChatMsg[];
    me: string;
    team: number;
    onSay: (text: string, scope: ChatScope, quick?: boolean) => void;
  };
}

export function PlayPanel({
  chat,
  profile,
  modeId,
  mapId,
  setModeId,
  setMapId,
  onPlay,
  net,
}: PlayPanelProps) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);

  return (
    <div className="ga-panel ga-play" data-standout>
      <PanelHead title="Battle" sub="Pick the fight. Bots fill any seat nobody takes, so you never wait." />

      <section className="ga-choose">
        <span className="ga-eyebrow">Mode</span>
        <div className="ga-mode-grid">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className="ga-mode"
              data-on={modeId === m.id ? "1" : "0"}
              data-mode={m.id}
              style={{ "--mode-hue": MODE_HUE[m.id] ?? "#ffd25e" } as React.CSSProperties}
              onClick={() => setModeId(m.id)}
            >
              <span className="ga-mode-emblem">
                <ModeEmblem id={m.id} />
                {NEW_MODES.has(m.id) && <span className="ga-mode-new">New</span>}
              </span>
              <strong>{m.name}</strong>
              <em>{m.tagline}</em>
              <p>{m.blurb}</p>
              <small>
                {m.freeForAll ? "Everyone alone" : `${m.perTeam} a side`} ·{" "}
                {Math.round(m.duration / 60)} min ·{" "}
                {m.respawn === 0 ? "no respawn" : `${m.respawn}s respawn`}
              </small>
            </button>
          ))}
        </div>
      </section>

      <section className="ga-choose">
        <span className="ga-eyebrow">Map</span>
        <div className="ga-map-grid">
          {MAPS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="ga-map-card"
              data-on={mapId === m.id ? "1" : "0"}
              data-time={m.time}
              onClick={() => setMapId(m.id)}
              style={
                {
                  "--map-sky": m.palette.sky,
                  "--map-floor": m.palette.floor,
                  "--map-accent": m.palette.accent,
                } as React.CSSProperties
              }
            >
              <span className="ga-map-swatch" aria-hidden>
                {/* A real frame from a match on this map, HUD hidden. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/game-studio/assets/maps/${m.id}.webp`} alt="" width={640} height={360} loading="lazy" />
              </span>
              <strong>{m.name}</strong>
              <em>{m.tagline}</em>
              <p>{m.gimmickLine}</p>
              <small>{m.time === "dim" ? "Lights off" : m.time === "night" ? "Night" : "Day"}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="ga-choose ga-room">
        <span className="ga-eyebrow">Play with people</span>
        {!net.available ? (
          <p className="ga-empty">
            Online games are switched off on this server for now. Every mode and map still plays —
            matches fill with bots, and your Faith and unlocks are saved.
          </p>
        ) : net.code ? (
          <div className="ga-room-open">
            <div className="ga-room-code">
              <span className="ga-eyebrow">Your game · room code</span>
              <strong>{net.code}</strong>
              <small>{net.status === "open" ? "Open — anyone can find it in the list" : net.status}</small>
            </div>
            <div className="ga-room-actions">
              <button
                type="button"
                className="ga-ghost-btn"
                onClick={() => {
                  if (net.link) void navigator.clipboard?.writeText(net.link);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                }}
              >
                {copied ? "Link copied" : "Copy join link"}
              </button>
              <button type="button" className="ga-ghost-btn" onClick={net.leave}>
                Leave game
              </button>
            </div>
            <ul className="ga-room-members">
              {net.members.map((m) => (
                <li key={m.id} data-ready={m.ready ? "1" : "0"}>
                  <strong>{m.name}</strong>
                  <small>
                    {fighter(m.fighterId).name}
                    {m.host ? " · host" : ""}
                  </small>
                  <em>{m.ready ? "Ready" : "Not ready"}</em>
                </li>
              ))}
              {net.members.length === 0 && <li className="ga-empty">Connecting…</li>}
            </ul>
            <ChatBox
              messages={chat.messages}
              me={chat.me}
              team={chat.team}
              live={net.members.length > 1}
              onSay={chat.onSay}
            />
          </div>
        ) : (
          <div className="ga-room-join">
            <div className="ga-games">
              <span className="ga-eyebrow">Open games — tap one to join</span>
              <ul className="ga-game-list">
                {net.games.map((g) => {
                  const why = joinBlockedBecause(g);
                  return (
                    <li key={g.code}>
                      <button
                        type="button"
                        className="ga-game-row"
                        disabled={!isJoinable(g)}
                        onClick={() => net.join(g.code)}
                      >
                        <strong>{g.host}</strong>
                        <small>
                          {MODES.find((m) => m.id === g.modeId)?.name ?? g.modeId} ·{" "}
                          {MAPS.find((m) => m.id === g.mapId)?.name ?? g.mapId} ·{" "}
                          {g.bots ? "with bots" : "people only"}
                        </small>
                        <span className="ga-game-count">
                          {g.players} / {g.max}
                        </span>
                        <em>{why || "Join"}</em>
                      </button>
                    </li>
                  );
                })}
                {net.games.length === 0 && (
                  <li className="ga-empty">
                    No open games right now. Open one below and it shows up here for everyone else —
                    or play against bots on your own, straight away.
                  </li>
                )}
              </ul>
            </div>
            <div className="ga-room-open-row">
              <button type="button" className="ga-ghost-btn" data-big onClick={net.create}>
                Open a game people can join
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (code.trim().length >= 4) net.join(code.trim().toUpperCase());
                }}
              >
                <input
                  name="room"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="Room code"
                  maxLength={6}
                  aria-label="Room code"
                />
                <button type="submit" className="ga-ghost-btn" disabled={code.trim().length < 4}>
                  Join by code
                </button>
              </form>
            </div>
            {!profile.invitesOpen && (
              <small className="ga-warn">Invites are off in your profile — only friends can reach you.</small>
            )}
          </div>
        )}
      </section>

      <section className="ga-choose ga-who">
        <span className="ga-eyebrow">Who you play against</span>
        <div className="ga-who-pick" role="group" aria-label="Who you play against">
          <button
            type="button"
            className="ga-who-btn"
            data-on={net.bots ? "1" : "0"}
            disabled={!net.canSetBots}
            onClick={() => net.setBots(true)}
          >
            <strong>People and bots</strong>
            <small>Bots fill every empty seat, so a match starts the moment you want one.</small>
          </button>
          <button
            type="button"
            className="ga-who-btn"
            data-on={net.bots ? "0" : "1"}
            disabled={!net.canSetBots}
            onClick={() => net.setBots(false)}
          >
            <strong>People only</strong>
            <small>No bots. The teams are as big as the people in your game.</small>
          </button>
        </div>
        {!net.canSetBots && <small className="ga-warn">The host picks this for the game you joined.</small>}
      </section>

      <button
        type="button"
        className="ga-big-play"
        onClick={onPlay}
        data-primary
        data-voted={net.iVoted ? "1" : "0"}
        disabled={!!net.startBlocked}
        data-component="@magicui/border-beam"
      >
        <span>{net.code && net.members.length > 1 ? (net.iVoted ? "Ready" : "Start") : "Battle"}</span>
        <small>
          {net.startBlocked
            ? net.startBlocked
            : net.code && net.members.length > 1
              ? net.vote.line
              : `${MODES.find((m) => m.id === modeId)?.name} · ${MAPS.find((m) => m.id === mapId)?.name}`}
        </small>
        <BorderBeam size={160} duration={8} colorFrom="#ffd25e" colorTo="#ff3b4d" />
      </button>
    </div>
  );
}

// --- shared -----------------------------------------------------------------

export function PanelHead({ title, sub }: { title: string; sub: string }) {
  return (
    <header className="ga-panel-head">
      <h2>{title}</h2>
      <p>{sub}</p>
    </header>
  );
}

export function RosterPanel({ profile }: { profile: Profile }) {
  const [sel, setSel] = useState(ROSTER[0].id);
  const [side, setSide] = useState<"holy" | "fallen">("holy");
  const f = fighter(sel);
  return (
    <div className="ga-panel ga-rosterpanel" data-standout>
      <PanelHead
        title="Roster"
        sub="Flip the switch to see exactly what the other team sees. That is the whole game."
      />
      <div className="ga-roster-body">
        <div className="ga-roster-stage" data-side={side} data-component="@magicui/border-beam">
          <FighterPoster fighterId={sel} side={side} />
          <BorderBeam size={140} duration={9} colorFrom={side === "holy" ? "#ffd25e" : "#ff3b4d"} colorTo={side === "holy" ? "#4fd3ff" : "#b026ff"} />
          <div className="ga-side-switch" role="group" aria-label="Whose eyes">
            <button type="button" data-on={side === "holy" ? "1" : "0"} onClick={() => setSide("holy")}>
              Your side
            </button>
            <button type="button" data-on={side === "fallen" ? "1" : "0"} onClick={() => setSide("fallen")}>
              Their side
            </button>
          </div>
          <div className="ga-roster-caption">
            <h3>{side === "fallen" && f.fallenName ? f.fallenName : f.name}</h3>
            <span className="ga-callsign">{f.alias}</span>
            <p>{f.blurb}</p>
            <p>
              <strong>{abilityLabel(f.ability)}</strong> — {abilityBlurb(f.ability)}
            </p>
          </div>
        </div>
        <table className="ga-table">
          <thead>
            <tr>
              <th>Fighter</th>
              <th>HP</th>
              <th>DMG</th>
              <th>Speed</th>
              <th>Ability</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {ROSTER.map((r) => (
              <tr
                key={r.id}
                data-on={sel === r.id ? "1" : "0"}
                data-owned={hasFighter(profile, r.id) ? "1" : "0"}
                onClick={() => setSel(r.id)}
                tabIndex={0}
                aria-selected={sel === r.id}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSel(r.id);
                  }
                }}
              >
                <td className="ga-roster-who">
                  <FighterPoster fighterId={r.id} side={side} size="thumb" lazy className="ga-row-thumb" />
                  <span>
                    <strong>{side === "fallen" && r.fallenName ? r.fallenName : r.name}</strong>
                    <small>{r.alias}</small>
                  </span>
                </td>
                <td className="ga-num">{r.hp}</td>
                <td className="ga-num">{r.damage}</td>
                <td className="ga-num">{r.speed}</td>
                <td>{abilityLabel(r.ability)}</td>
                <td>
                  {hasFighter(profile, r.id) ? (
                    <span className="ga-chip" data-on="1">
                      Owned
                    </span>
                  ) : (
                    <span className="ga-chip">{SHOP_BY_ID[`f-${r.id}`]?.cost ?? r.unlock} Faith</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

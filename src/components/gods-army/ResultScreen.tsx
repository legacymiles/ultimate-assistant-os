"use client";

// ---------------------------------------------------------------------------
// How a match ends.
//
// Win and your beast goes up on the MVP podium. Lose and you get the feet —
// the client's own joke, drawn rather than photographed. A tie does not say
// "Round Draw", it says PLOT TWIST.
// ---------------------------------------------------------------------------

import { useEffect } from "react";
import { NumberTicker } from "@/components/ui/number-ticker";
import { BorderBeam } from "@/components/ui/border-beam";
import FighterPoster from "./FighterPoster";
import { sfx } from "./sound";
import { OUTCOME_COPY, type Outcome } from "@/lib/gods-army/killfeed";
import { nameFor, skinFor } from "@/lib/gods-army/vision";
import { standings, type MatchState } from "@/lib/gods-army/engine";
import type { Payout } from "@/lib/gods-army/economy";

export interface ResultScreenProps {
  state: MatchState;
  outcome: Outcome;
  viewerTeam: number;
  freeForAll: boolean;
  payout: Payout;
  onAgain: () => void;
  onHome: () => void;
}

export default function ResultScreen({
  state,
  outcome,
  viewerTeam,
  freeForAll,
  payout,
  onAgain,
  onHome,
}: ResultScreenProps) {
  const copy = OUTCOME_COPY[outcome];
  const rows = standings(state);
  const mvp = state.actors.find((a) => a.id === state.mvpId) ?? rows[0];
  const me = state.actors.find((a) => a.id === state.youId);
  const mvpSkin = skinFor(viewerTeam, mvp.team, freeForAll, state.youSide);

  useEffect(() => {
    if (outcome === "victory") sfx.victory();
    else if (outcome === "defeat") sfx.defeat();
    else sfx.twist();
  }, [outcome]);

  return (
    <section className="ga-result" data-outcome={outcome} data-standout>
      <div className="ga-result-head">
        <h1 style={{ color: copy.tone }}>{copy.title}</h1>
        <p>{copy.sub}</p>
      </div>

      <div className="ga-result-body">
        <div className="ga-podium">
          {outcome === "defeat" ? (
            <Feet />
          ) : (
            <>
              <div className="ga-podium-stage">
                <FighterPoster fighterId={mvp.fighterId} side={mvpSkin} />
              </div>
              <div className="ga-podium-plate">
                <span className="ga-eyebrow">MVP</span>
                <strong>{mvp.name}</strong>
                <small>
                  {nameFor(mvp.fighterId, mvpSkin)} · {mvp.kills} kills ·{" "}
                  {Math.round(mvp.damage).toLocaleString()} damage
                </small>
              </div>
            </>
          )}
        </div>

        <div className="ga-result-side">
          <div className="ga-payout" data-component="@magicui/border-beam">
            <span className="ga-eyebrow">Faith earned</span>
            <div className="ga-payout-total">
              +<NumberTicker value={payout.total} className="ga-ticker" data-component="@magicui/number-ticker" />
            </div>
            <ul>
              {payout.lines.map((l) => (
                <li key={l.label}>
                  <span>{l.label}</span>
                  <b>+{l.amount}</b>
                </li>
              ))}
            </ul>
            <BorderBeam size={120} duration={9} colorFrom="#ffd25e" colorTo="#b026ff" />
          </div>

          <table className="ga-result-board">
            <thead>
              <tr>
                <th>Fighter</th>
                <th>Beast</th>
                <th>K</th>
                <th>D</th>
                <th>Damage</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const skin = skinFor(viewerTeam, a.team, freeForAll, state.youSide);
                return (
                  <tr key={a.id} data-side={skin} data-you={a.you ? "1" : "0"}>
                    <td>
                      {a.name}
                      {a.id === state.mvpId && <em> MVP</em>}
                    </td>
                    <td>{nameFor(a.fighterId, skin)}</td>
                    <td>{a.kills}</td>
                    <td>{a.deaths}</td>
                    <td>{Math.round(a.damage).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <footer className="ga-result-foot">
        <p>
          You finished with <strong>{me?.kills ?? 0}</strong> eliminations and{" "}
          <strong>{Math.round(me?.damage ?? 0).toLocaleString()}</strong> damage.
        </p>
        <div className="ga-result-actions">
          <button type="button" className="ga-primary" onClick={onAgain}>
            Run it back
          </button>
          <button type="button" className="ga-ghost-btn" onClick={onHome}>
            Back to base
          </button>
        </div>
      </footer>
    </section>
  );
}

/** "When the game says Defeat, it will show an image of feet." */
function Feet() {
  return (
    <div className="ga-feet" role="img" aria-label="A pair of feet standing over you">
      <svg viewBox="0 0 200 150" aria-hidden>
        <defs>
          <linearGradient id="ga-feet-g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4a3f3a" />
            <stop offset="100%" stopColor="#1a1412" />
          </linearGradient>
        </defs>
        <ellipse cx="100" cy="132" rx="78" ry="12" fill="rgba(0,0,0,0.55)" />
        {[62, 138].map((cx, i) => (
          <g key={cx}>
            <path
              d={`M${cx - 20} 40 q${i ? -4 : 4} 46 2 66 q4 14 18 14 q14 0 18 -14 q6 -20 2 -66 z`}
              fill="url(#ga-feet-g)"
            />
            {[0, 1, 2, 3, 4].map((t) => (
              <ellipse
                key={t}
                cx={cx - 14 + t * 7}
                cy={118 - Math.abs(t - 1) * 2}
                rx={3.4 - t * 0.3}
                ry={4.2 - t * 0.3}
                fill="#5c4e46"
              />
            ))}
          </g>
        ))}
      </svg>
      <p>Under their feet. Again.</p>
    </div>
  );
}

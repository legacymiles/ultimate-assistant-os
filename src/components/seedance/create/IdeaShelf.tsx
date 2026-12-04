"use client";

// ---------------------------------------------------------------------------
// "Start from an idea" — the shelf under the chat.
//
// Each card plays its own clip where one exists (public/seedance/ideas/<id>.mp4,
// muted and looping, paused off-screen by the browser) and otherwise shows the
// frame its director's style was generated from. Pressing one fills the chat
// with that idea and sets its look and cut — it never sends anything.
// ---------------------------------------------------------------------------

import { IDEAS, type Idea } from "@/lib/seedance/create/ideas";
import { cutImage } from "@/lib/seedance/create/styles";

export function IdeaShelf({ onPick, clips }: { onPick: (idea: Idea) => void; clips?: Record<string, string> }) {
  return (
    <section className="mvc-ideas" aria-labelledby="mvc-ideas-h">
      <div className="mvc-ih">
        <h2 id="mvc-ideas-h">Start from an idea</h2>
        <span>press one and it fills the chat — change anything after</span>
      </div>
      <ul className="mvc-vids">
        {IDEAS.map((idea) => {
          const clip = clips?.[idea.id];
          return (
            <li key={idea.id}>
              <button type="button" className="mvc-v" onClick={() => onPick(idea)}>
                <figure>
                  {clip ? (
                    <video src={clip} muted loop autoPlay playsInline preload="none" poster={cutImage(idea.presetId)} aria-hidden="true" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cutImage(idea.presetId)} alt="" />
                  )}
                </figure>
                <span className="mvc-vtag">{idea.line.split(" · ")[0]}</span>
                <span className="mvc-vlbl">
                  <b>{idea.title}</b>
                  <s>{idea.line}</s>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

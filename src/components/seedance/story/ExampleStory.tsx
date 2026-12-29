"use client";

// What comes back when somebody asks for a story, shown before they have asked:
// one finished story told small, with its scenes as wide as they are long.

import type { Chapter } from "@/lib/seedance/treatment/story";
import type { PacingId } from "@/lib/seedance/direction/vfxBlocks";
import { PaceCurve } from "./StoryCard";

const SCENES: [picture: string, title: string, sec: number, pace: PacingId, strong: number][] = [
  ["home-room", "Singing to nobody", 26, "slow-burn", 0.3],
  ["school-hall", "Someone hears her", 22, "flow-state", 0.45],
  ["small-stage", "Four steps to the mic", 24, "pulse", 0.6],
  ["cloud-palace", "The room becomes hers", 38, "explosive", 0.95],
  ["golden-field", "She keeps singing", 20, "flow-state", 0.4],
];
const chapters = SCENES.map(([, title, durSec, pace, intensity], i): Chapter => {
  const startSec = SCENES.slice(0, i).reduce((a, x) => a + x[2], 0);
  return { id: `eg${i}`, title, type: "storyline", startSec, durSec, text: "", clips: [], pacing: pace, intensity, picked: false };
});

export function ExampleStory() {
  return (
    <figure className="sty eg" aria-label="An example of the story you get back">
      <div className="eg-pic">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/seedance/story/small-stage.webp" alt="" width={800} height={500} />
        <figcaption>What comes back</figcaption>
        <p className="sty-title">Louder Than Shy</p>
      </div>
      <div className="eg-in">
        <p>A girl who only sings when nobody is home finds out how big her voice is.</p>
        <p className="eg-from"><b>From one line:</b> &ldquo;a shy girl finds out she loves to sing&rdquo;</p>
        <div className="eg-strip" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {SCENES.map(([pic, , sec]) => <img key={pic} src={`/seedance/story/${pic}.webp`} alt="" style={{ flexGrow: sec }} loading="lazy" width={160} height={100} />)}
        </div>
        <PaceCurve chapters={chapters} />
        <p className="eg-names">Slow Burn, Flow State, Pulse, Explosive, then Flow State again</p>
        <p className="eg-soft">Five scenes in the order they play, and how hard each one hits. Change any of it before a frame is made.</p>
      </div>
    </figure>
  );
}

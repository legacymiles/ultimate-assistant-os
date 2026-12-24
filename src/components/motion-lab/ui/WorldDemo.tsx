"use client";

/**
 * The opening screen, as a world.
 *
 * The old opening film (DemoStage) runs the pre-worlds engine: balls on a
 * near-black void. Laid across the whole page that IS the "black basic boring
 * app" the owner described. So before a song this plays a real world film —
 * the same `buildFilm` + `MotionPlayer` a song gets, on one of the bench's own
 * synthetic songs — and it plays the world the owner has already chosen for
 * their next song (Surprise me / Type a world / a tile in World ▾), so a pick
 * on the empty screen changes the picture in front of them.
 *
 * Built after the first paint (the card and the bar are usable at once), at
 * half size and 20 fps on a phone, one still under reduced motion, and a
 * failure leaves the coloured field behind it — never a blank screen.
 */
import { useEffect, useRef, useState } from "react";

import { reportCaught } from "@/lib/site-errors/client";
import { benchSong } from "@/lib/motion-lab/bench";
import { defaultBrief } from "@/lib/motion-lab/choreograph";
import { buildFilm } from "@/lib/motion-lab/film";
import type { MotionPlayer } from "@/lib/motion-lab/player";
import type { Concept } from "@/lib/motion-lab/worlds/grammar";

const SONGS = ["edm", "hip-hop", "rock", "orchestral"] as const;

export function WorldDemo({ concept }: { concept: Concept }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<MotionPlayer | null>(null);
  const [failed, setFailed] = useState(false);
  /** Set once a frame has really been drawn — tests and screenshots wait for it. */
  const [ready, setReady] = useState(false);
  // One test song per visit, so the opening is not the same picture every time.
  const [song] = useState(() => SONGS[Math.floor(Math.random() * SONGS.length)]);
  const key = `${concept.world}·${concept.cast}·${concept.count}·${concept.camera}·${concept.palette}·${concept.turn ?? "-"}`;

  useEffect(() => {
    if (!canvas.current) return;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dead = false;
    let raf = 0;
    // In idle time after the first paint: the bar and the card come first, the world a beat later.
    const later = (fn: () => void) => {
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(fn, { timeout: 1200 });
        return () => window.cancelIdleCallback(id);
      }
      const id = window.setTimeout(fn, 60);
      return () => window.clearTimeout(id);
    };
    const cancel = later(() => {
      void (async () => {
        try {
          const a = benchSong(song, 7);
          const film = buildFilm(a, { ...defaultBrief(a, 7), aspect: "16:9", world: concept });
          const { MotionPlayer } = await import("@/lib/motion-lab/player");
          if (dead || !canvas.current) return;
          const small = window.innerWidth < 900;
          const minFrameMs = small ? 50 : 1000 / 30;
          if (!player.current) {
            player.current = new MotionPlayer({
              canvas: canvas.current,
              width: small ? 640 : 1280,
              height: small ? 360 : 720,
              quality: "low",
            });
          }
          player.current.setFilm(film);
          // Open where it is lit, not on the title's black.
          const from = Math.min(film.durationSec * 0.18, 6);
          if (still) {
            player.current.render(film.durationSec * 0.3);
            setReady(true);
            return;
          }
          const t0 = performance.now();
          let last = 0;
          const loop = Math.max(8, film.durationSec - from);
          const tick = (now: number) => {
            if (dead || !player.current) return;
            if (now - last >= minFrameMs) {
              last = now;
              player.current.render(from + (((now - t0) / 1000) % loop));
              setReady(true);
            }
            raf = requestAnimationFrame(tick);
          };
          raf = requestAnimationFrame(tick);
        } catch (e) {
          if (dead) return;
          reportCaught(e, "motion-lab/world-demo");
          setFailed(true);
        }
      })();
    });
    return () => {
      dead = true;
      cancel();
      cancelAnimationFrame(raf);
    };
    // `key` stands for the concept: a new world rebuilds, the same one does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, song]);

  // The renderer outlives a change of world; it goes when the screen does.
  useEffect(
    () => () => {
      player.current?.dispose();
      player.current = null;
    },
    [],
  );

  return (
    <div className="ml-stage" data-standout="motion-lab-stage" data-demo={failed ? "failed" : ready ? "ready" : "loading"}>
      {failed ? null : <canvas ref={canvas} className="ml-stage__canvas ml-stage__demo" aria-hidden="true" />}
    </div>
  );
}

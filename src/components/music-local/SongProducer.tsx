"use client";

// The Producer chat for the tools that make a song from words — Song Creator,
// Hook Creator and the Artist Persona studio. After a take, the owner says
// what to change; the same Jarvis harness (lane "music") turns that into a
// change to the style and lyrics, and the studio records the next take. Every
// take before it is kept.

import type { Project, SongRequest } from "@/lib/music-creator/types";
import type { ChangePatch, Recipe } from "@/lib/music-local/change";
import { genreById, NEW_VOICES } from "@/lib/music-local/genres";
import { useStudio } from "../music-creator/studio";
import { Producer, Room, type Msg, type Session } from "./parts";

/** The next request: the brain's patch applied to a song made from words. */
export function nextRequest(request: SongRequest, patch: ChangePatch): SongRequest {
  const parts: string[] = [];
  const g = patch.genre ? genreById(patch.genre) : undefined;
  if (g) parts.push(g.caption);
  parts.push(patch.caption !== undefined ? patch.caption : request.style);
  if (patch.captionAdd) parts.push(patch.captionAdd);
  if (patch.newVoice || patch.voice === "new") parts.push(`${NEW_VOICES.find((v) => v.id === patch.newVoice)?.label ?? "a new"} lead vocal`);
  if (patch.tempo && patch.tempo < 1) parts.push("slower tempo, more space");
  if (patch.tempo && patch.tempo > 1) parts.push("faster tempo, more drive");
  const style = parts.filter((p) => p && p.trim()).join(", ").slice(0, 1000);
  return { ...request, style, lyrics: patch.lyrics ?? request.lyrics, seed: Math.floor(Math.random() * 2 ** 31) };
}

export function SongProducer({ project, request, label = "Producer" }: { project: Project; request?: SongRequest; label?: string }) {
  const { render, running, patchProject } = useStudio();
  const req = request ?? project.request;
  const chat = ((project.data?.producerChat as Msg[] | undefined) ?? []).slice(-40);
  const ok = project.renders.filter((r) => !r.error);
  const recipe: Recipe = { mode: "song", caption: req.style, lyrics: req.lyrics };
  const s: Session = { recipe, takes: ok as unknown as Session["takes"], current: null, compare: null, chat, sources: {} };
  const busy = running?.projectId === project.id;

  const set: (fn: (cur: Session) => Partial<Session>) => void = (fn) =>
    patchProject(project.id, (cur) => {
      const prev: Session = { ...s, chat: ((cur.data?.producerChat as Msg[] | undefined) ?? []).slice(-40) };
      const out = fn(prev);
      return out.chat ? { data: { ...(cur.data ?? {}), producerChat: out.chat } } : {};
    });

  const onMake = (_next: Recipe, patch: ChangePatch) => {
    const r = nextRequest(req, patch);
    patchProject(project.id, () => ({ request: r }));
    void render(project.id, r, `Take ${project.renders.length + 1} · ${label}`);
  };

  return (
    <Room label="Producer chat" compact>
      <Producer s={s} set={set} onMake={onMake} busy={busy} canMake={ok.length > 0 || !!req.style.trim()} extraChips={["Make it a rap", "Catchier chorus"]}
        intro="Render a take above — or tell me here how it should sound and I'll make one. After each take, say what to change; every take stays."
      />
    </Room>
  );
}

"use client";

// ---------------------------------------------------------------------------
// The wires from the real Jarvis into the World Controller.
//
//   useWorldBlocks(blocks)   Jarvis chat: each turn's words, answer, live step
//                            and status → feed + honest activity + progress
//   useWorldMessages(msgs)   any other chat that keeps {role, text} messages
//   useWorldPage()           which app this page is (its catalog entry)
//   useComposerFeed(ref)     a chat box: what the owner sends from it, read
//                            off the box itself, so every chat that hosts the
//                            avatar feeds the world with no wiring of its own
// ---------------------------------------------------------------------------

import { usePathname } from "next/navigation";
import { useEffect, useRef, type RefObject } from "react";
import { activityFromBlock, progressFromBlock, type BlockLike } from "./activity";
import { worldStore } from "./store";

export function useWorldBlocks(blocks: BlockLike[]): void {
  const said = useRef(new Set<string>());
  const answered = useRef(new Set<string>());
  const latest = blocks[blocks.length - 1];

  // The conversation: every new command, and each finished answer once.
  useEffect(() => {
    for (const b of blocks.slice(-6)) {
      if (!said.current.has(b.id)) {
        said.current.add(b.id);
        worldStore.note("user", b.command);
      }
      if (b.status === "done" && b.answer && !answered.current.has(b.id)) {
        answered.current.add(b.id);
        worldStore.note("assistant", b.answer.slice(0, 500));
      }
    }
  }, [blocks]);

  // What it is doing, re-read while a turn runs and for a few seconds after.
  useEffect(() => {
    const sync = () => {
      const { activity, detail } = activityFromBlock(latest, Date.now());
      worldStore.setActivity(activity, detail, progressFromBlock(latest));
    };
    sync();
    if (!latest) return;
    const id = setInterval(sync, 1000);
    const stop = setTimeout(() => clearInterval(id), latest.status === "running" || latest.status === "waiting" ? 10 * 60_000 : 12_000);
    return () => {
      clearInterval(id);
      clearTimeout(stop);
    };
  }, [latest]);
}

export function useWorldMessages(messages: { role: string; text?: string; content?: unknown }[], busy?: boolean): void {
  const seen = useRef(0);
  useEffect(() => {
    for (const m of messages.slice(seen.current)) {
      const text = typeof m.text === "string" ? m.text : typeof m.content === "string" ? m.content : "";
      if (!text) continue;
      worldStore.note(m.role === "user" ? "user" : "assistant", text.slice(0, 500));
    }
    seen.current = messages.length;
  }, [messages]);
  useEffect(() => {
    if (busy) worldStore.setActivity("thinking");
    else if (worldStore.get().activity === "thinking") worldStore.setActivity("idle");
  }, [busy]);
}

/** The app this page is, by its `/apps/<slug>` route. */
export function useWorldPage(): void {
  const path = usePathname() ?? "";
  useEffect(() => {
    const slug = /^\/apps\/([^/?#]+)/.exec(path)?.[1] ?? (path === "/" ? "home" : "");
    if (!slug || slug === worldStore.get().page) return;
    let live = true;
    void import("@/lib/catalog")
      .then(({ getProject }) => {
        if (!live) return;
        const p = getProject(slug);
        worldStore.setPage(slug, p ? `${p.title}: ${p.overview.slice(0, 200)}` : "");
      })
      .catch(() => worldStore.setPage(slug));
    return () => {
      live = false;
    };
  }, [path]);
}

/**
 * Reads what the owner sends from the chat box around `ref`: Enter in its text
 * box, or a click on its send button. Captured before the box clears.
 */
export function useComposerFeed(ref: RefObject<HTMLElement | null>, on = true): void {
  useEffect(() => {
    const el = on ? ref.current : null;
    const box = el?.closest("form") ?? el?.parentElement?.closest("[class*='composer'], [class*='Composer'], [class*='chat'], [class*='input']") ?? null;
    if (!box) return;
    const field = () => box.querySelector<HTMLTextAreaElement | HTMLInputElement>("textarea, input[type='text'], input:not([type])");
    const take = () => {
      const v = field()?.value ?? "";
      if (v.trim()) worldStore.note("user", v);
    };
    const onKey = (e: Event) => {
      const k = e as KeyboardEvent;
      if (k.key === "Enter" && !k.shiftKey && (k.target as HTMLElement).matches("textarea, input")) take();
    };
    const onClick = (e: Event) => {
      const btn = (e.target as HTMLElement).closest("button");
      if (!btn || el?.contains(btn)) return;
      const name = `${btn.getAttribute("aria-label") ?? ""} ${btn.textContent ?? ""} ${btn.type}`.toLowerCase();
      if (/send|submit|ask|go\b|build|run|generate|start/.test(name)) take();
    };
    box.addEventListener("keydown", onKey, true);
    box.addEventListener("click", onClick, true);
    box.addEventListener("submit", take, true);
    return () => {
      box.removeEventListener("keydown", onKey, true);
      box.removeEventListener("click", onClick, true);
      box.removeEventListener("submit", take, true);
    };
  }, [ref, on]);
}

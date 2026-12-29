// ---------------------------------------------------------------------------
// Websites ← the rest of Jarvis.
//
// AI Rankings, Profiles, App Builder, Financial Bible, the Toolkit and the Life
// Record. Each is a few lines of "where are the addresses", all returning the
// same shape. Every one is pure; readSaved is the only part that touches the
// browser.
//
// A source that already says what a site IS (AI Rankings has a name, a maker
// and a line about it) passes that as `about`, so the library does not spend an
// AI call reading a page it has already had described.
// ---------------------------------------------------------------------------

import { loadLocal } from "@/lib/sync/appState";
import { getData as getAiTools } from "@/lib/ai-rankings/store";
import { emptyProfiles } from "@/lib/profiles/seed";
import { STORE_KEY as PROFILES_KEY } from "@/lib/profiles/useProfiles";
import type { ProfilesData } from "@/lib/profiles/types";
import { readStore as readBuilder } from "@/lib/app-builder/useAppBuilder";
import type { BuilderProject } from "@/lib/app-builder/types";
import { loadRaw as loadBible } from "@/lib/bible/store";
import { loadDealBoard } from "@/lib/money-deals/store";
import { loadToolkit } from "@/lib/jarvis/toolkit";
import { getRecord } from "@/lib/jarvis/record/store";
import { isSensitive } from "@/lib/jarvis/record/types";
import type { LifeRecord } from "@/lib/jarvis/record/types";
import type { WebsiteEnrichment } from "./types";
import type { SavedSourceItem } from "./collect";
import { parseWebUrl, urlKey, urlsInText } from "./urlKey";

export function aiToolSources(
  tools: { id: string; name: string; url: string; summary?: string; addedAt?: string }[],
): SavedSourceItem[] {
  return tools
    .filter((t) => t.url)
    .map((t) => ({
      id: `tool:${t.id}`,
      kind: "ai-ranking" as const,
      url: t.url,
      title: t.name,
      label: "AI Rankings",
      note: t.summary || undefined,
      at: t.addedAt,
      about: { category: "AI & automation", summary: t.summary ?? "" },
    }));
}

/**
 * Every address written on a profile page. Anything marked secret or never-for-AI
 * is skipped: the library sends addresses to a model to describe them.
 */
export function profileAppSources(data: ProfilesData | null | undefined): SavedSourceItem[] {
  const out: SavedSourceItem[] = [];
  for (const node of Object.values(data?.nodes ?? {})) {
    if (node.hidden || node.archived || node.example) continue;
    for (const section of node.sections ?? []) {
      for (const item of section.items ?? []) {
        if (item.secret || item.noAi || !item.v) continue;
        urlsInText(item.v).forEach((url, i) =>
          out.push({
            id: `profile:${node.id}:${item.id}:${i}`,
            kind: "profile-app",
            url,
            title: item.k || node.name,
            label: `${node.name} › ${section.title}`,
          }),
        );
      }
    }
  }
  return out;
}

/** Where each built app is live, its code, and the site a redesign started from. */
export function builtAppSources(projects: BuilderProject[]): SavedSourceItem[] {
  const out: SavedSourceItem[] = [];
  for (const p of projects) {
    // A client edit points at a client project, which is its own source.
    if (p.edit) continue;
    const name = p.understanding?.name || p.idea.slice(0, 60) || "An app";
    const add = (url: string | undefined, which: string) => {
      if (!url) return;
      out.push({
        id: `builder:${p.id}:${which}`,
        kind: "built-app",
        url,
        title: `${name} — ${which}`,
        label: "App Builder",
        note: which,
        at: p.updatedAt,
      });
    };
    const built = p.handoff?.built;
    add(built?.url, "Live");
    add(built?.repo ? (built.repo.startsWith("http") ? built.repo : `https://github.com/${built.repo}`) : undefined, "Code");
    add(p.redesign?.url, "Redesigned from");
  }
  return out;
}

/** Every supplier's page, wherever in a Financial Bible plan it sits. */
export function supplierSources(ideas: unknown): SavedSourceItem[] {
  const out: SavedSourceItem[] = [];
  const walk = (node: unknown, idea: string) => {
    if (Array.isArray(node)) return node.forEach((n) => walk(n, idea));
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      if (key === "suppliers" && Array.isArray(value)) {
        for (const s of value as { id?: string; name?: string; url?: string; what?: string }[]) {
          if (!s?.url) continue;
          out.push({
            id: `supplier:${s.id ?? s.url}`,
            kind: "supplier",
            url: s.url,
            title: s.name || "A supplier",
            label: idea,
            note: s.what || undefined,
          });
        }
      } else walk(value, idea);
    }
  };
  for (const idea of Array.isArray(ideas) ? ideas : []) {
    walk(idea, (idea as { title?: string }).title || "Financial Bible");
  }
  return out;
}

/**
 * The deal sites the owner added to Deal Scout's Sources page. The 182 built-in
 * sources are a directory, not something they saved; the ones they typed in are.
 */
export function dealScoutSources(edits: unknown): SavedSourceItem[] {
  const added = (edits as { added?: unknown } | null)?.added;
  if (!Array.isArray(added)) return [];
  return (added as { id?: string; name?: string; url?: string; why?: string; app?: string }[])
    .filter((x) => x && typeof x.url === "string" && x.url)
    .map((x) => ({
      id: `deal-source:${x.id ?? x.url}`,
      kind: "money" as const,
      url: x.url as string,
      title: x.name || "A deal source",
      label: `Deal Scout › Sources › ${x.app === "deals" ? "Flip deals" : "Property deals"}`,
      note: x.why || undefined,
    }));
}

export function toolkitSources(models: { id: string; name: string; role?: string; url?: string }[]): SavedSourceItem[] {
  return models
    .filter((m) => m.url)
    .map((m) => ({
      id: `kit:${m.id}`,
      kind: "toolkit" as const,
      url: m.url as string,
      title: m.name,
      label: "Toolkit",
      note: m.role || undefined,
      about: { category: "AI & automation", summary: m.role ?? "" },
    }));
}

/** Addresses in the Life Record — never from a field kept out of prompts. */
export function recordSources(record: LifeRecord): SavedSourceItem[] {
  const out: SavedSourceItem[] = [];
  const add = (key: string, value: string, id: string) => {
    urlsInText(value).forEach((url, i) =>
      out.push({ id: `record:${id}:${i}`, kind: "record", url, title: key.replace(/_/g, " "), label: "Life Record" }),
    );
  };
  for (const [key, field] of Object.entries(record.fields ?? {})) {
    if (!isSensitive(key)) add(key, field.value, key);
  }
  for (const [group, entries] of Object.entries(record.groups ?? {})) {
    for (const entry of entries) {
      for (const [key, value] of Object.entries(entry.values)) {
        if (!isSensitive(key, group)) add(key, value, `${group}:${entry.id}:${key}`);
      }
    }
  }
  return out;
}

/** Ready-made descriptions for the sites whose source already describes them. */
export function prefill(items: SavedSourceItem[]): Record<string, WebsiteEnrichment> {
  const out: Record<string, WebsiteEnrichment> = {};
  for (const item of items) {
    if (!item.about || !parseWebUrl(item.url)) continue;
    const key = urlKey(item.url);
    out[key] = {
      key,
      status: "ok",
      category: item.about.category,
      subcategory: item.about.subcategory ?? "",
      tags: [],
      products: [],
      topics: [],
      purpose: "",
      summary: item.about.summary,
      searchTerms: [],
      engine: "heuristic",
      indexedAt: item.at ?? "",
    };
  }
  return out;
}

/** Everything above, read off this browser. One bad store never empties the rest. */
export function readSaved(): SavedSourceItem[] {
  if (typeof window === "undefined") return [];
  const readers: (() => SavedSourceItem[])[] = [
    () => aiToolSources(getAiTools().tools),
    () => {
      const got = loadLocal<ProfilesData | null>(PROFILES_KEY, null);
      return profileAppSources(got && got.version === 1 && got.nodes?.root ? got : emptyProfiles());
    },
    () => builtAppSources(readBuilder().projects),
    () => supplierSources(loadBible().ideas),
    () => dealScoutSources(loadDealBoard().sources),
    () => toolkitSources(loadToolkit().models),
    () => recordSources(getRecord()),
  ];
  return readers.flatMap((read) => {
    try {
      return read();
    } catch {
      return [];
    }
  });
}

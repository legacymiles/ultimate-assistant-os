"use client";

// Reverse Engineer's brain on the page: knowledge, studies, card versions and
// recreations, loaded together and refreshed on demand.

import { useCallback, useEffect, useState } from "react";
import type { KnowledgeEntry, ProductionType, StudyMeta, Confidence } from "@/lib/video-knowledge/types";
import type { RecreationMeta } from "@/lib/video-knowledge/recreate";
import type { CardLint, CardStatus } from "@/lib/studio/cardVersions";

export interface KnowledgeStats {
  entries: number;
  studies: number;
  failures: number;
  missingCapabilities: number;
  byType: Record<ProductionType, number>;
  byConfidence: Record<Confidence, number>;
}

export interface CardVersionRow {
  version: number;
  status: CardStatus;
  note: string;
  source: string;
  basedOn: number;
  lint: CardLint;
  createdAt: string;
}

export interface CardSummary {
  cardId: string;
  name: string;
  live: number;
  versions: CardVersionRow[];
}

export interface CatalogCard {
  id: string;
  name: string;
  types: ProductionType[];
}

export interface Brain {
  entries: KnowledgeEntry[];
  studies: StudyMeta[];
  stats: KnowledgeStats | null;
  cards: CardSummary[];
  catalog: CatalogCard[];
  recreations: RecreationMeta[];
  error: string | null;
  loaded: boolean;
  reload: () => Promise<void>;
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

export function useBrain(): Brain {
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [studies, setStudies] = useState<StudyMeta[]>([]);
  const [stats, setStats] = useState<KnowledgeStats | null>(null);
  const [cards, setCards] = useState<CardSummary[]>([]);
  const [catalog, setCatalog] = useState<CatalogCard[]>([]);
  const [recreations, setRecreations] = useState<RecreationMeta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [k, c, r] = await Promise.all([
        getJson<{ entries: KnowledgeEntry[]; studies: StudyMeta[]; stats: KnowledgeStats }>("/api/video-knowledge"),
        getJson<{ cards: CardSummary[] }>("/api/studio/card-versions"),
        getJson<{ recreations: RecreationMeta[] }>("/api/video-knowledge/recreation"),
      ]);
      setEntries(k.entries);
      setStudies([...k.studies].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setStats(k.stats);
      setCards(c.cards);
      setRecreations(r.recreations);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load what Reverse Engineer knows.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void reload();
    getJson<{ cards: CatalogCard[] }>("/api/studio/card-versions?catalog=1")
      .then((j) => setCatalog(j.cards))
      .catch(() => undefined);
  }, [reload]);

  return { entries, studies, stats, cards, catalog, recreations, error, loaded, reload };
}

/** Grab `n` evenly spaced frames between start and end of a video URL (same-origin or blob:). */
export async function grabWindow(url: string, start: number, end: number, n: number, width = 320): Promise<string[]> {
  const v = document.createElement("video");
  v.preload = "auto";
  v.muted = true;
  v.playsInline = true;
  await new Promise<void>((res, rej) => {
    v.onloadeddata = () => res();
    v.onerror = () => rej(new Error("This browser cannot decode the original video."));
    v.src = url;
  });
  const dur = Number.isFinite(v.duration) ? v.duration : end;
  const a = Math.max(0, Math.min(start, dur - 0.1));
  const b = Math.max(a + 0.1, Math.min(end || dur, dur - 0.05));
  const c = document.createElement("canvas");
  c.width = width;
  c.height = Math.max(1, Math.round((width * v.videoHeight) / Math.max(1, v.videoWidth)));
  const g = c.getContext("2d");
  if (!g) throw new Error("This browser cannot draw video frames.");
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const t = a + ((b - a) * (i + 0.5)) / n;
    await new Promise<void>((res) => {
      const done = () => {
        v.removeEventListener("seeked", done);
        res();
      };
      v.addEventListener("seeked", done);
      v.currentTime = t;
      setTimeout(done, 3000);
    });
    g.drawImage(v, 0, 0, c.width, c.height);
    out.push(c.toDataURL("image/jpeg", 0.72));
  }
  v.removeAttribute("src");
  v.load();
  return out;
}

// ---------------------------------------------------------------------------
// Image Studio — reading and writing the shared vibe registry.
//
// One rule runs through this file: for a built-in, CODE WINS. A seed row's
// name, brief, style block and ladder come from vibes-seed.ts even when a row
// for it exists in the database; only the counters, the cover and the dates
// come from the row. That is what lets the five agents be rows — so samples
// can be filed against them and their use counts can climb — without the
// database becoming a second, drifting copy of their briefs.
//
// With no Supabase configured, every read returns the seed and every write
// says so instead of failing. The app stays fully usable; the library just
// does not grow past what ships with it.
// ---------------------------------------------------------------------------

import "server-only";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { seedVibes } from "./vibes-seed";
import { mergeWithSeed, uniqueSlug, type Vibe, type VibeLadder, type VibeProposal } from "./vibes";

const TABLE = "image_vibes";
const SAMPLES = "image_vibe_samples";

/** The shape Supabase returns: snake_case, and `hue` arrives as number[]. */
export interface VibeRow {
  id: string;
  name: string;
  family: string;
  style: string;
  vibe: string;
  brief: string;
  style_block: string;
  aspect: string;
  model: string;
  hue: number[] | null;
  icon: string;
  kind: string;
  uses: number;
  dataset_count: number;
  cover_path: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Registry {
  vibes: Vibe[];
  /** False when this came from the seed because Supabase is not configured. */
  stored: boolean;
}

export async function listVibes(): Promise<Registry> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { vibes: seedVibes(), stored: false };

  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .order("uses", { ascending: false })
    .limit(500);

  if (error) {
    console.error("[image-studio] vibe list failed:", error.message);
    return { vibes: seedVibes(), stored: false };
  }
  return { vibes: mergeWithSeed((data ?? []) as VibeRow[], seedVibes()), stored: true };
}

/**
 * Commits a proposed vibe.
 *
 * The slug is settled here rather than client-side, against the ids that exist
 * at this moment — two people naming the same look a minute apart must both
 * get a row.
 */
export async function saveProposal(
  proposal: VibeProposal,
  ladder: VibeLadder,
  coverPath: string | null,
  createdBy: string | null,
): Promise<Vibe | string> {
  const { vibes, stored } = await listVibes();
  const vibe: Vibe = {
    id: uniqueSlug(proposal.slug, vibes.map((v) => v.id)),
    name: proposal.name,
    family: ladder.family,
    style: ladder.style,
    vibe: ladder.vibe,
    brief: proposal.brief,
    styleBlock: proposal.styleBlock,
    aspect: proposal.aspect,
    model: seedVibes()[0].model,
    hue: proposal.hue,
    icon: proposal.icon,
    kind: "community",
    uses: 1,
    datasetCount: 0,
    coverPath,
    createdBy,
    createdAt: Date.now(),
  };

  if (!stored) return vibe; // Nothing to write to; the client keeps it locally.

  const supabase = await getSupabaseServerClient();
  if (!supabase) return vibe;

  const { error } = await supabase.from(TABLE).insert({
    id: vibe.id,
    name: vibe.name,
    family: vibe.family,
    style: vibe.style,
    vibe: vibe.vibe,
    brief: vibe.brief,
    style_block: vibe.styleBlock,
    aspect: vibe.aspect,
    model: vibe.model,
    hue: vibe.hue,
    icon: vibe.icon,
    kind: "community",
    uses: 1,
    cover_path: vibe.coverPath,
    created_by: vibe.createdBy,
  });
  if (error) {
    console.error("[image-studio] vibe insert failed:", error.message);
    return `The database refused the new vibe (${error.message}).`;
  }
  return vibe;
}

/**
 * Files an image under a vibe and returns the vibe's new dataset count.
 *
 * A built-in may not have a row yet — the five agents exist in code, not in the
 * database — so its row is materialised from the seed on first use. The upsert
 * ignores duplicates, so this is a no-op every time after the first.
 */
export async function fileSample(
  vibeId: string,
  storagePath: string,
  caption: string,
): Promise<number | string> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return "Saved in this browser only — no database is configured.";

  const seed = seedVibes().find((v) => v.id === vibeId);
  if (seed) {
    const { error } = await supabase.from(TABLE).upsert(
      {
        id: seed.id,
        name: seed.name,
        family: seed.family,
        style: seed.style,
        vibe: seed.vibe,
        brief: seed.brief,
        style_block: seed.styleBlock,
        aspect: seed.aspect,
        model: seed.model,
        hue: seed.hue,
        icon: seed.icon,
        kind: "builtin",
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (error) console.error("[image-studio] builtin materialise failed:", error.message);
  }

  const { data, error } = await supabase.rpc("insert_vibe_sample", {
    p_vibe_id: vibeId,
    p_storage_path: storagePath,
    p_caption: caption,
  });
  if (error) {
    console.error("[image-studio] sample insert failed:", error.message);
    return `The image was not filed (${error.message}).`;
  }
  return typeof data === "number" ? data : 0;
}

export async function listSamples(vibeId: string): Promise<{ storagePath: string; caption: string }[]> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from(SAMPLES)
    .select("storage_path, caption")
    .eq("vibe_id", vibeId)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) {
    console.error("[image-studio] sample list failed:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    storagePath: r.storage_path as string,
    caption: (r.caption as string) ?? "",
  }));
}

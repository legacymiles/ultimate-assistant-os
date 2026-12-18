"use client";

// ---------------------------------------------------------------------------
// My Collections — fifteen automatic shelves plus whatever you make.
//
// You can save absolutely anything (place, event, deal, birthday offer, gas
// station) and it files itself by what it is. The automatic shelves cannot be
// renamed or deleted, because a thing that files itself has to file itself
// somewhere that still exists next week.
//
// Nothing here is narrowed by where you are. A California find saved on
// holiday is still on the shelf in Ohio — that is the brief's rule and the one
// people notice when it is broken.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { get, post } from "@/lib/discovery/client";
import { categoryHue, categoryLabel } from "@/lib/discovery/categories";
import type { Collection } from "@/lib/discovery/types";
import type { CategoryId, TargetKind } from "@/lib/discovery/types";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import { Empty, Icon, ListingCard, Note, Reveal, Sheet } from "./parts";
import { NumberTicker } from "@/components/magicui/number-ticker";

interface ShelfItemRow {
  id: string;
  collectionId: string;
  kind: TargetKind;
  targetId: string;
  note: string;
  title: string;
  category: string;
  city: string;
  photoUrl?: string;
  priceTier: string;
  scheduleNote: string;
  startsAt?: string;
  adultOnly: boolean;
  past: boolean;
  createdAt: string;
}

interface CollectionsResponse {
  signedIn: boolean;
  collections: Collection[];
  collectionId?: string;
  items: ShelfItemRow[];
  note: string;
}

export function CollectionsView({ d }: { d: Discovery }) {
  const [data, setData] = useState<CollectionsResponse | null>(null);
  const [openId, setOpenId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [making, setMaking] = useState(false);
  const [newName, setNewName] = useState("");
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(
    async (id: string) => {
      setLoading(true);
      setProblem("");
      try {
        setData(await get<CollectionsResponse>(`/api/discovery/collections${id ? `?id=${encodeURIComponent(id)}` : ""}`));
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "Couldn't open your collections.");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(openId);
  }, [load, openId]);

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      await post("/api/discovery", { action: "collection", name });
      setNewName("");
      setMaking(false);
      await load(openId);
      d.setFlash(`Made "${name}".`);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't make that collection.");
    }
  };

  const share = async (c: Collection) => {
    try {
      await post("/api/discovery", { action: "collection", id: c.id, isPublic: !c.isPublic });
      await load(openId);
      if (!c.isPublic) {
        const url = `${window.location.origin}/apps/discovery?collection=${c.id}`;
        try {
          await navigator.clipboard.writeText(url);
          d.setFlash("Shared — the link is on your clipboard.");
        } catch {
          d.setFlash(`Shared. The link is ${url}`);
        }
      } else {
        d.setFlash("No longer shared.");
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't change the sharing.");
    }
  };

  if (data && !data.signedIn) {
    return (
      <Empty
        title="Collections are yours, so they need an account"
        body={data.note}
        action={
          <a className="dsc-btn" href="/login?next=/apps/discovery">
            Sign in with Google
          </a>
        }
      />
    );
  }

  const collections = data?.collections ?? [];
  const open = collections.find((c) => c.id === openId) ?? null;
  const items = (data?.items ?? []).filter((i) => showPast || !i.past);
  const pastCount = (data?.items ?? []).filter((i) => i.past).length;
  // Across every shelf, not just the one open: this is "how much have I got".
  const savedTotal = (data?.collections ?? []).reduce((n, c) => n + (c.itemCount ?? 0), 0);

  return (
    <div className="flex flex-col gap-5">
      <Reveal>
        <header className="dsc-glass p-6 sm:p-8" data-standout="collections-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
            My collections
          </p>
          <h1 className="dsc-h1 mt-2">{open ? open.name : "Everything you've saved"}</h1>
          <p className="dsc-lede mt-3">
            {open
              ? open.description || `${open.itemCount} saved${open.autoKey ? " — this shelf fills itself" : ""}.`
              : "Save anything and it files itself. These shelves never narrow by where you are, so a holiday find is still here when you get home."}
          </p>
          {/* The running total. A library you cannot see the size of does not
              feel like one. */}
          <p className="dsc-lede mt-1" aria-live="polite">
            <NumberTicker value={savedTotal} className="dsc-h1 align-baseline" data-component="magicui/number-ticker" /> saved
            {pastCount > 0 ? `, ${pastCount} already finished` : ""}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {open ? (
              <button className="dsc-chip" onClick={() => setOpenId("")}>
                ← All collections
              </button>
            ) : (
              <button className="dsc-btn" onClick={() => setMaking(true)}>
                <Icon name="plus" size={18} />
                New collection
              </button>
            )}
            {open && !open.autoKey ? (
              <button className="dsc-chip" onClick={() => void share(open)} aria-pressed={open.isPublic}>
                <Icon name="community" size={15} />
                {open.isPublic ? "Shared — copy link again" : "Share this collection"}
              </button>
            ) : null}
            {open && pastCount > 0 ? (
              <button className="dsc-chip" aria-pressed={showPast} onClick={() => setShowPast((v) => !v)}>
                <Icon name="clock" size={15} />
                {showPast ? "Hide" : "Show"} {pastCount} past
              </button>
            ) : null}
          </div>
        </header>
      </Reveal>

      {problem ? <Note tone="bad">{problem}</Note> : null}

      {!open ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((c, i) => {
            const hue = categoryHue((c.autoKey ?? "other") as CategoryId);
            return (
              <Reveal key={c.id} delay={Math.min(i * 40, 200)}>
                <button
                  className="dsc-card w-full p-5 text-left"
                  style={{ ["--dsc-hue" as string]: String(hue) }}
                  onClick={() => setOpenId(c.id)}
                >
                  <span className="mb-3 inline-flex rounded-xl p-2.5" style={{ background: `hsl(${hue} 70% 50% / .16)`, color: `hsl(${hue} 80% 76%)` }}>
                    <Icon name={c.autoKey === "deals" ? "deals" : c.autoKey === "birthday" ? "cake" : "collections"} size={20} />
                  </span>
                  <span className="block text-[17px] font-bold tracking-[-0.02em]">{c.name}</span>
                  <span className="mt-1 block text-[13px]" style={{ color: "var(--dsc-dim)" }}>
                    {c.itemCount === 0 ? "Nothing yet — it fills as you save" : `${c.itemCount} saved`}
                    {c.autoKey ? " · automatic" : ""}
                    {c.isPublic ? " · shared" : ""}
                  </span>
                </button>
              </Reveal>
            );
          })}
        </div>
      ) : loading ? (
        <div className="dsc-glass dsc-empty">Opening…</div>
      ) : items.length === 0 ? (
        <Empty
          title={`Nothing on "${open.name}" yet`}
          body={
            open.autoKey
              ? "This one fills itself: save anything in this category from Discover or the map and it lands here."
              : "Save something from Discover or the map and choose this collection."
          }
          action={
            <button className="dsc-chip" onClick={() => setOpenId("")}>
              Back to collections
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="flex flex-col gap-2">
              <ListingCard
                item={{
                  kind: item.kind === "event" ? "event" : item.kind === "deal" ? "deal" : "place",
                  id: item.targetId,
                  title: item.title,
                  category: item.category,
                  city: item.city,
                  photoUrl: item.photoUrl,
                  priceTier: item.priceTier,
                  when: item.past ? `Finished · ${item.scheduleNote || "past event"}` : item.scheduleNote || undefined,
                  adultOnly: item.adultOnly,
                  sourceLine: `Saved ${new Date(item.createdAt).toLocaleDateString()}${item.note ? ` · ${item.note}` : ""}`,
                }}
                saved
                onSave={() => void d.unsave(item.collectionId, item.kind, item.targetId)}
                saving={d.busy === `unsave:${item.targetId}`}
              />
              <span className="px-1 text-[11.5px]" style={{ color: "var(--dsc-dim)" }}>
                {categoryLabel(item.category as CategoryId)}
                {item.past ? " · kept in your history" : ""}
              </span>
            </div>
          ))}
        </div>
      )}

      {making ? (
        <Sheet title="New collection" onClose={() => setMaking(false)}>
          <p className="dsc-lede mb-4">Name it after the job it does — &ldquo;Rainy Saturdays&rdquo;, &ldquo;Take Mum&rdquo;.</p>
          <input
            className="dsc-input mb-4"
            placeholder="Collection name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void create();
            }}
            autoFocus
          />
          <button className="dsc-btn w-full" onClick={() => void create()} disabled={!newName.trim()}>
            Make it
          </button>
        </Sheet>
      ) : null}
    </div>
  );
}

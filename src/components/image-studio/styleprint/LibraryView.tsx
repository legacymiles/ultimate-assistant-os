"use client";

// My Styleprints — six real shelves, each with its own empty state that says
// what the shelf is for and how to put something on it.

import { useEffect, useMemo, useState } from "react";
import type { StyleDraft, Styleprint } from "@/lib/image-studio/styleprint/types";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, Empty, FeatureRail, Lit, StyleCard } from "./parts";
import { Icon } from "./icons";

const SHELVES = [
  { id: "created", label: "Created by me", line: "Every style you made, however you made it." },
  { id: "private", label: "Private", line: "Yours alone. They still work everywhere in the app." },
  { id: "published", label: "Published", line: "On Explore, where anyone can use and remix them." },
  { id: "remixed", label: "Remixed", line: "Styles you started from someone else's." },
  { id: "mixed", label: "Mixed styles", line: "Blends. Each one credits the styles it came from." },
  { id: "favorites", label: "Favorites", line: "Styles you saved, yours and other people's." },
] as const;

type ShelfId = (typeof SHELVES)[number]["id"];

const TEACH: Record<ShelfId, { title: string; line: string; action: string; to: Screen }> = {
  created: {
    title: "You haven't made a style yet",
    line: "Upload a picture whose look you like. Styleprint reads fourteen characteristics out of it and writes them as a spec you can use on any subject.",
    action: "Create a Styleprint",
    to: { at: "create" },
  },
  private: {
    title: "Nothing private here",
    line: "A style kept private is yours alone — it still generates, mixes and remixes exactly the same. Make one and choose Keep it private when you approve it.",
    action: "Create a Styleprint",
    to: { at: "create" },
  },
  published: {
    title: "You haven't published anything",
    line: "Publishing puts a style on Explore so other people can use and remix it. Your reference pictures stay private either way. Open any style of yours and press Publish.",
    action: "See my styles",
    to: { at: "mine", shelf: "created" },
  },
  remixed: {
    title: "No remixes yet",
    line: "Remixing copies a style into your library so you can change it — the original is never touched. Open a style you like and press Remix.",
    action: "Go to Explore",
    to: { at: "explore" },
  },
  mixed: {
    title: "No mixes yet",
    line: "The Mixer blends two or more styles by influence, and tells you which parent won each characteristic. Nothing you mix is changed by mixing it.",
    action: "Open the Style Mixer",
    to: { at: "mixer" },
  },
  favorites: {
    title: "No favorites yet",
    line: "Favouriting keeps a style one tap away — on Explore or on any style's page, press Favorite. Yours and other people's both land here.",
    action: "Go to Explore",
    to: { at: "explore" },
  },
};

export function LibraryView({ api, go, shelf }: { api: StyleprintApi; go: (s: Screen) => void; shelf?: string }) {
  const current = (SHELVES.find((s) => s.id === shelf)?.id ?? "created") as ShelfId;
  const [drafts, setDrafts] = useState<StyleDraft[]>([]);

  const { drafts: loadDrafts } = api;
  useEffect(() => {
    void loadDrafts().then((out) => out && setDrafts(out.drafts));
  }, [loadDrafts]);

  const data = api.library;
  const favorites = useMemo(() => new Set(data?.favorites ?? []), [data]);

  const list: Styleprint[] = useMemo(() => {
    if (!data) return [];
    const owned = data.owned;
    switch (current) {
      case "private":
        return owned.filter((s) => s.visibility === "private");
      case "published":
        return owned.filter((s) => s.visibility === "public");
      case "remixed":
        return owned.filter((s) => s.origin === "remixed");
      case "mixed":
        return owned.filter((s) => s.origin === "mixed");
      case "favorites":
        return data.favoriteStyles;
      default:
        return owned;
    }
  }, [data, current]);

  if (data && !data.signedIn) {
    return (
      <>
        <div className="page-head">
          <div>
            <p className="kicker">My Styleprints</p>
            <h1 className="h1">Your library lives with your account</h1>
          </div>
        </div>
        <Empty
          title="Sign in to keep styles"
          line="Styles, drafts, favourites and generation history are all per account. Signing in to the hub is all it takes — Explore works without it, and nothing you have made is lost."
          icon="lock"
        />
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">My Styleprints</p>
          <h1 className="h1">{data ? <Count value={data.owned.length} one="style" /> : "Your styles"}</h1>
          <p className="lede">Everything you have made, saved or blended, on six shelves. A style can sit on more than one.</p>
        </div>
        <button className="btn" data-primary type="button" onClick={() => go({ at: "create" })}>
          <Icon name="create" />
          <span>Create a Styleprint</span>
        </button>
      </div>

      <FeatureRail
        page="mine"
        features={[
          { icon: "create", label: "Create", line: "Read a new style out of a picture", onClick: () => go({ at: "create" }) },
          { icon: "mixer", label: "Mix", line: "Blend two of yours into a third", onClick: () => go({ at: "mixer" }) },
          { icon: "globe", label: "Publish", line: "Open a style and put it on Explore" },
          { icon: "history", label: "History", line: "Everything you have generated", onClick: () => go({ at: "history" }) },
        ]}
      />

      {drafts.length ? (
        <section className="section">
          <div className="section-head">
            <h2 className="h3">Unfinished drafts</h2>
            <p className="muted">Not styles yet — nothing is saved until you approve it.</p>
          </div>
          <div className="stack">
            {drafts.map((d) => (
              <div className="draft-row" key={d.id}>
                <div>
                  <b>{d.name || "Untitled style"}</b>
                  <span>
                    {d.origin === "mixed" ? "Mix" : "From a reference"} · v{d.version} · {new Date(d.updatedAt).toLocaleDateString()}
                  </span>
                </div>
                <button className="btn btn-sm" type="button" onClick={() => go({ at: "create", draftId: d.id })}>
                  <Icon name="wand" size={16} />
                  <span>Carry on</span>
                </button>
                <button
                  className="btn btn-sm"
                  type="button"
                  onClick={async () => {
                    await api.dropDraft(d.id);
                    setDrafts((list2) => list2.filter((x) => x.id !== d.id));
                  }}
                >
                  <Icon name="trash" size={16} />
                  <span>Throw away</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <Lit label="shelves">
      <div className="panel panel-tight">
      <div className="pills" role="tablist" aria-label="Shelves">
        {SHELVES.map((s) => (
          <button key={s.id} type="button" role="tab" className="pill" aria-selected={current === s.id} onClick={() => go({ at: "mine", shelf: s.id })}>
            {s.label}
          </button>
        ))}
      </div>
      </div>
      </Lit>

      <section className="section">
        <div className="section-head">
          <h2 className="h3">{SHELVES.find((s) => s.id === current)?.label}</h2>
          <p className="muted">{SHELVES.find((s) => s.id === current)?.line}</p>
        </div>
        {!data ? (
          <div className="shimmer" style={{ height: 200 }} />
        ) : list.length ? (
          <div className="grid">
            {list.map((s) => (
              <StyleCard
                key={s.id}
                style={s}
                favorited={favorites.has(s.id)}
                onOpen={(id) => go({ at: "style", id })}
                onFavorite={async (id, on) => {
                  await api.favorite(id, on);
                  void api.loadLibrary();
                }}
              />
            ))}
          </div>
        ) : (
          <Empty title={TEACH[current].title} line={TEACH[current].line} action={TEACH[current].action} onAction={() => go(TEACH[current].to)} primary={false} />
        )}
      </section>
    </>
  );
}

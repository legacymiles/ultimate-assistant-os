import {
  canSee,
  errorResponse,
  caller,
  HttpError,
  newId,
  readJson,
  requireUser,
  str,
} from "@/lib/image-studio/styleprint/server/access";
import {
  deleteDraft,
  deleteStyleprint,
  getDraft,
  getStyleprint,
  getStyleprints,
  listFavorites,
  listOwned,
  readOrFallback,
  listPublished,
  putStyleprint,
} from "@/lib/image-studio/styleprint/server/store";
import * as v from "@/lib/image-studio/styleprint/server/validate";
import { applyEdit, cleanSpec, restoreVersion, specIsUsable } from "@/lib/image-studio/styleprint/spec";
import { seedStyleprints } from "@/lib/image-studio/styleprint/seed";
import type { Styleprint } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";

// GET /api/image-studio/styleprint/styleprints
//   ?id=<id>   one style, with its parents and a few related ones
//   (no id)    this account's library: everything it owns, plus its favourites
export async function GET(req: Request) {
  try {
    const who = await caller();
    const url = new URL(req.url);
    const id = url.searchParams.get("id");

    if (id) {
      const style = await getStyleprint(v.id(id, "style id"));
      if (!style || !canSee(style, who)) throw new HttpError(404, "That style isn't here, or isn't shared with you.");
      // The style itself is the page. Its parents, the related shelf and
      // whether you have favourited it are extras, and an unreachable database
      // costs you those, not the page — a seed style has to open even with
      // nothing behind it.
      const extras = await readOrFallback(
        () =>
          Promise.all([
            getStyleprints(style.parents.map((p) => p.id)),
            listPublished(80),
            who ? listFavorites(who.id) : Promise.resolve<string[]>([]),
          ]),
        [[], seedStyleprints(), []] as [Styleprint[], Styleprint[], string[]],
      );
      const [parents, published, favorites] = extras.value;
      const related = published.filter((s) => s.id !== style.id && s.category === style.category).slice(0, 6);
      return Response.json({
        notice: extras.notice,
        style,
        parents,
        related,
        favorited: favorites.includes(style.id),
        canEdit: Boolean(who && style.ownerId === who.id),
      });
    }

    if (!who) return Response.json({ owned: [], favoriteStyles: [], favorites: [], signedIn: false });
    // Same rule as Explore: a library that cannot be read says so in a line
    // rather than throwing a 500 at a screen whose whole job is to list things.
    const lib = await readOrFallback(() => Promise.all([listOwned(who.id), listFavorites(who.id)]), [[], []] as [Styleprint[], string[]]);
    const [owned, favorites] = lib.value;
    const mine = new Set(owned.map((s) => s.id));
    const external = await getStyleprints(favorites.filter((f) => !mine.has(f)));
    return Response.json({
      notice: lib.notice,
      owned,
      favorites,
      favoriteStyles: [...owned.filter((s) => favorites.includes(s.id)), ...external.filter((s) => canSee(s, who))],
      signedIn: true,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

// POST /api/image-studio/styleprint/styleprints
// { action: "approve" | "remix" | "duplicate", … }
//
// "approve" is the gate: nothing becomes a Styleprint until the person who made
// it says so, and the draft is deleted in the same breath so it cannot be
// approved twice.
//
// "remix" and "duplicate" both make a NEW style owned by the caller. The
// original is read and never written — that is the product rule, and
// styleprint.test.ts asserts it for mixes too.
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const action = str(body.action, 20);
    const now = new Date().toISOString();

    if (action === "approve") {
      const who = await requireUser("save a style");
      const draft = await getDraft(v.id(body.draftId, "draft id"));
      if (!draft) throw new HttpError(404, "That draft is gone. Nothing was saved.");
      if (draft.ownerId !== who.id) throw new HttpError(403, "That draft isn't yours.");
      if (!specIsUsable(draft.spec)) {
        throw new HttpError(400, "This style is still too thin to save — it needs at least four characteristics filled in.");
      }
      const name = v.name(body.name, draft.name);
      if (!name) throw new HttpError(400, "Give the style a name first.");
      const style: Styleprint = {
        id: newId("sp"),
        ownerId: who.id,
        creator: who.handle,
        name,
        description: v.description(body.description) || draft.description,
        category: v.category(body.category ?? draft.category),
        spec: draft.spec,
        version: Math.max(1, draft.version),
        history: draft.history,
        visibility: v.visibility(body.visibility),
        origin: draft.origin,
        parents: draft.parents,
        previews: draft.previews,
        examples: [],
        uses: 0,
        favorites: 0,
        createdAt: now,
        updatedAt: now,
      };
      await putStyleprint(style);
      await deleteDraft(draft.id);
      return Response.json({ style });
    }

    if (action === "remix" || action === "duplicate") {
      const who = await requireUser("remix a style");
      const source = await getStyleprint(v.id(body.id, "style id"));
      if (!source || !canSee(source, who)) throw new HttpError(404, "That style isn't here, or isn't shared with you.");
      const style: Styleprint = {
        ...source,
        id: newId("sp"),
        ownerId: who.id,
        creator: who.handle,
        name: v.name(body.name, action === "duplicate" ? `${source.name} copy`.slice(0, 48) : `${source.name} remix`.slice(0, 48)),
        // A remix starts private, always. Publishing someone else's look under
        // your own name is a decision, not a side effect of pressing Remix.
        visibility: "private",
        origin: "remixed",
        parents: [{ id: source.id, name: source.name, influence: 100 }],
        version: 1,
        history: [
          {
            v: 0,
            spec: source.spec,
            note: `${action === "duplicate" ? "Duplicated" : "Remixed"} from ${source.name} by ${source.creator}`,
            changed: [],
            at: now,
          },
        ],
        // The parent's pictures belong to the parent. A remix proves itself.
        previews: [],
        examples: [],
        uses: 0,
        favorites: 0,
        featured: false,
        staffPick: false,
        removed: false,
        createdAt: now,
        updatedAt: now,
      };
      await putStyleprint(style);
      return Response.json({ style });
    }

    throw new HttpError(400, "Unknown action.");
  } catch (err) {
    return errorResponse(err);
  }
}

// PATCH /api/image-studio/styleprint/styleprints
// Edit a style you own: its name, what it is for, whether it is published, a
// field of its spec, or roll it back to an earlier version. Editing the spec
// mints a new version and keeps the old one — nothing is ever overwritten.
//
// `featured`, `staffPick` and `removed` are the studio owner's, and are the
// only fields anyone may change on a style they do not own.
export async function PATCH(req: Request) {
  try {
    const who = await requireUser("change a style");
    const body = await readJson(req);
    const style = await getStyleprint(v.id(body.id, "style id"));
    if (!style) throw new HttpError(404, "That style isn't here.");
    const mine = style.ownerId === who.id;
    if (!mine && !who.owner) throw new HttpError(403, "That style belongs to someone else.");

    const next: Styleprint = { ...style, updatedAt: new Date().toISOString() };

    if (who.owner) {
      if (typeof body.featured === "boolean") next.featured = body.featured;
      if (typeof body.staffPick === "boolean") next.staffPick = body.staffPick;
      if (typeof body.removed === "boolean") next.removed = body.removed;
    }

    if (mine) {
      if (body.name !== undefined) {
        const name = v.name(body.name);
        if (!name) throw new HttpError(400, "A style needs a name.");
        next.name = name;
      }
      if (body.description !== undefined) next.description = v.description(body.description);
      if (body.category !== undefined) next.category = v.category(body.category);
      if (body.visibility !== undefined) next.visibility = v.visibility(body.visibility);

      if (body.restore !== undefined) {
        const restored = restoreVersion(next, Number(body.restore), next.updatedAt);
        if (!restored) throw new HttpError(404, "That version isn't in the history any more.");
        Object.assign(next, restored);
      } else if (body.spec !== undefined) {
        const { spec } = cleanSpec(body.spec);
        if (!specIsUsable(spec)) throw new HttpError(400, "A style needs at least four characteristics filled in.");
        Object.assign(next, applyEdit(next, spec, str(body.note, 240) || "Edited by hand", next.updatedAt));
      }
    }

    await putStyleprint(next);
    return Response.json({ style: next });
  } catch (err) {
    return errorResponse(err);
  }
}

// DELETE /api/image-studio/styleprint/styleprints?id=<id>
// Permanent, and the screen says so before the button is pressed. Only the
// style's own creator may delete it: the studio owner takes a style down
// (`removed`) rather than destroying someone's work.
export async function DELETE(req: Request) {
  try {
    const who = await requireUser("delete a style");
    const url = new URL(req.url);
    const style = await getStyleprint(v.id(url.searchParams.get("id"), "style id"));
    if (!style) return Response.json({ ok: true });
    if (style.ownerId !== who.id) throw new HttpError(403, "That style belongs to someone else.");
    await deleteStyleprint(style);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

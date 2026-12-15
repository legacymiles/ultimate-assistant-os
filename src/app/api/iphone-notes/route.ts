import { after, NextResponse } from "next/server";
import {
  askAgain,
  clearRemoved,
  decide,
  findItem,
  ingest,
  matchApp,
  MAX_BODY,
  NotesError,
  purgeRemoved,
  pushUrl,
  readIncoming,
  removeNote,
  setDraft,
  stuck,
  viewNote,
  type Decision,
  type NotesDoc,
} from "@/lib/iphone-notes/engine";
import {
  addFeatures,
  addOwnFeature,
  draftFor,
  failDraft,
  isBuildable,
  normalizeDraft,
  setFeature,
  undoDraft,
  withText,
  type DraftPass,
  type FeatureState,
} from "@/lib/iphone-notes/draft";
import { proposeFeatures, reviseRequest, rewordRequest } from "@/lib/iphone-notes/server/draft";
import { PROJECTS } from "@/lib/catalog";
import { trackRecord } from "@/lib/confidence/calibrate";
import { readNote } from "@/lib/iphone-notes/server/brain";
import { pushKeyFor, readNotes, updateNotes } from "@/lib/iphone-notes/server/store";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { aiEndpoint } from "@/lib/ai/provider";

// ---------------------------------------------------------------------------
// iPhone Notes, for the browser.
//
//   GET  ?tz=<IANA zone>        -> view (notes with confidence, Shortcut link)
//   POST { action, ... }        -> the same view, after the change
//
// Actions:
//   decide  {noteId, itemId, decision: "approve"|"decline", changed?, patch?}
//           — for "approve" the page has ALREADY run the action (added the
//           to-do, the event…) after the owner's tap; this records it and
//           learns from it. Nothing here ever acts on its own.
//   change  {noteId, instruction}   read the note again with the owner's words
//   retry   {noteId}                read it again as it is
//   add     {title?, body}          a note typed or pasted on the page
//   remove  {noteId}                forget the note here (not on the phone)
//   removed.clear                   clear the "deleted on your phone" trail
//   key.rotate                      new Shortcut link; the old one stops working
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_POST = 60_000;

/** The apps a note can name, for matching "my baby app" to a real one. */
const APP_REFS = PROJECTS.map((p) => ({ slug: p.slug, title: p.title }));

function signIn() {
  return NextResponse.json({ error: "Sign in to Jarvis to see your notes." }, { status: 401 });
}

/**
 * The address a phone can actually reach, which is the one that goes into the
 * Shortcut. Behind Cloudflare's proxy `req.url` is the internal address, so the
 * forwarded headers come first — a link to an internal host would be copied
 * onto someone's phone and simply never work. Same shape as
 * social-personas/server/http.ts `publicOrigin`.
 */
function siteOrigin(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

async function view(req: Request, uid: string, doc: NotesDoc, rotate = false) {
  let push = "";
  let pushError = "";
  try {
    push = pushUrl(siteOrigin(req), await pushKeyFor(uid, rotate));
  } catch (e) {
    pushError = e instanceof Error ? e.message : "Couldn't make your Shortcut link.";
  }
  // Notes the phone deleted leave the list and become the trail, so the page
  // can say what went instead of a count quietly dropping by two.
  return NextResponse.json({
    notes: doc.notes.filter((n) => !n.removedAt).map((n) => viewNote(n, doc.outcomes)),
    removed: doc.notes
      .filter((n) => n.removedAt)
      .map((n) => ({ id: n.id, title: n.title, at: n.removedAt as string }))
      .sort((a, b) => b.at.localeCompare(a.at)),
    learning: trackRecord(doc.outcomes),
    push,
    pushError,
    lastPushAt: doc.lastPushAt ?? null,
    lastFail: doc.lastFail ?? null,
    ai: Boolean(aiEndpoint()),
    now: new Date().toISOString(),
  });
}

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();
  try {
    const tz = new URL(req.url).searchParams.get("tz") ?? "";
    let doc = await readNotes(uid);
    const purged = purgeRemoved(doc);
    if (purged !== doc) doc = (await updateNotes(uid, (d) => ({ doc: purgeRemoved(d), out: null }))).doc;
    if (tz && tz.length < 64 && tz !== doc.tz) doc = (await updateNotes(uid, (d) => ({ doc: { ...d, tz }, out: null }))).doc;
    // A read that never finished (the server stopped mid-thought) gets another go.
    const left = stuck(doc).slice(0, 3);
    if (left.length) after(() => Promise.all(left.map((n) => readNote(uid, n.id))).then(() => undefined).catch(() => undefined));
    return await view(req, uid, doc);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't open your notes." }, { status: 500 });
  }
}

const str = (v: unknown, max = 600) => (typeof v === "string" ? v.slice(0, max) : "");

function readPatch(raw: unknown): Decision["patch"] {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out: NonNullable<Decision["patch"]> = {};
  // `text` is the request itself and may be the whole note, so it is capped at
  // the note's own limit; the rest are one-liners and stay short.
  if (typeof r.text === "string") out.text = str(r.text, MAX_BODY);
  for (const k of ["label", "location", "name", "relation", "when", "folder"] as const) if (typeof r[k] === "string") out[k] = str(r[k], 2000);
  if (typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) out.date = r.date;
  if (r.date === null) out.date = null;
  if (typeof r.time === "string" && /^\d{2}:\d{2}$/.test(r.time)) out.time = r.time;
  if (r.time === null) out.time = null;
  return out;
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();
  if (Number(req.headers.get("content-length") ?? 0) > MAX_POST) return NextResponse.json({ error: "Too much at once." }, { status: 413 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") return NextResponse.json({ error: "That request was empty." }, { status: 400 });
  const noteId = str(body.noteId, 80);

  try {
    switch (body.action) {
      case "decide": {
        const decision = body.decision === "approve" ? "approve" : body.decision === "decline" ? "decline" : null;
        if (!decision) throw new NotesError("Approve or decline?");
        const d: Decision = { noteId, itemId: str(body.itemId, 80), decision, changed: body.changed === true, patch: readPatch(body.patch) };
        const { doc } = await updateNotes(uid, (doc) => ({ doc: decide(doc, d), out: null }));
        return await view(req, uid, doc);
      }
      case "change": {
        await updateNotes(uid, (doc) => {
          const r = askAgain(doc, noteId, str(body.instruction));
          return { doc: r.doc, out: null };
        });
        await readNote(uid, noteId);
        return await view(req, uid, await readNotes(uid));
      }
      case "retry": {
        await readNote(uid, noteId);
        return await view(req, uid, await readNotes(uid));
      }
      case "add": {
        const inc = readIncoming({ title: str(body.title, 200), body: str(body.body, 20_000) });
        if (!inc) throw new NotesError("Type or paste a note first.");
        const { out } = await updateNotes(uid, (doc) => ingest(doc, inc));
        if (out.kind !== "same") await readNote(uid, out.note.id);
        return await view(req, uid, await readNotes(uid));
      }
      case "remove": {
        const { doc } = await updateNotes(uid, (doc) => ({ doc: removeNote(doc, noteId), out: null }));
        return await view(req, uid, doc);
      }
      case "removed.clear": {
        const { doc } = await updateNotes(uid, (doc) => ({ doc: clearRemoved(doc), out: null }));
        return await view(req, uid, doc);
      }
      // --- the draft: the request as it will actually be sent --------------
      //
      // Every one of these ends the same way: read the item, change its draft,
      // store it. The two that need a model (reword, features) do that work
      // BEFORE the store is touched, so a slow call can't hold a write open,
      // and a failed one leaves the draft exactly as it was with a line saying
      // why.
      case "draft.reword": {
        const itemId = str(body.itemId, 80);
        const { note, item } = findItem(await readNotes(uid), noteId, itemId);
        if (!isBuildable(item.action)) throw new NotesError("There's nothing to build from this one.");
        const draft = draftFor(item);
        const out = await rewordRequest(note.title, note.body, draft.text);
        const next = out.offline && out.value === draft.text
          ? failDraft(draft, out.why)
          : { ...withText(draft, out.value, "reworded"), error: out.offline ? out.why : undefined };
        const { doc } = await updateNotes(uid, (d) => ({ doc: setDraft(d, noteId, itemId, next), out: null }));
        return await view(req, uid, doc);
      }
      case "draft.revise": {
        // "Take the login bit out" — the owner arguing with the draft in
        // words, which is the half a plain text box can't do.
        const itemId = str(body.itemId, 80);
        const words = str(body.instruction, 600).trim();
        if (!words) throw new NotesError("Say what to change about it.");
        const { item } = findItem(await readNotes(uid), noteId, itemId);
        if (!isBuildable(item.action)) throw new NotesError("There's nothing to build from this one.");
        const draft = draftFor(item);
        const next = withText(draft, await reviseRequest(draft.text, words), "yours");
        const { doc } = await updateNotes(uid, (d) => ({ doc: setDraft(d, noteId, itemId, next), out: null }));
        return await view(req, uid, doc);
      }
      case "draft.features": {
        const itemId = str(body.itemId, 80);
        const { item } = findItem(await readNotes(uid), noteId, itemId);
        if (!isBuildable(item.action)) throw new NotesError("There's nothing to build from this one.");
        const draft = draftFor(item);
        const app = item.app ? matchApp(item.app, APP_REFS) : null;
        const out = await proposeFeatures(draft.text, app?.title);
        const next = { ...addFeatures(draft, out.value), error: out.offline ? out.why : undefined };
        const { doc } = await updateNotes(uid, (d) => ({ doc: setDraft(d, noteId, itemId, next), out: null }));
        return await view(req, uid, doc);
      }
      case "draft.set": {
        // Used by Enhance (the page calls the one shared enhancer and brings
        // the result here), by editing the text by hand, and by the chat.
        const itemId = str(body.itemId, 80);
        const PASSES: DraftPass[] = ["raw", "reworded", "enhanced", "yours"];
        const pass = PASSES.includes(body.pass as DraftPass) ? (body.pass as DraftPass) : "yours";
        const wanted = str(body.text, 8_000);
        if (!wanted.trim()) throw new NotesError("Type what you want built.");
        const { item } = findItem(await readNotes(uid), noteId, itemId);
        if (!isBuildable(item.action)) throw new NotesError("There's nothing to build from this one.");
        const next = withText(draftFor(item), wanted, pass);
        const { doc } = await updateNotes(uid, (d) => ({ doc: setDraft(d, noteId, itemId, next), out: null }));
        return await view(req, uid, doc);
      }
      case "draft.undo": {
        const itemId = str(body.itemId, 80);
        const { item } = findItem(await readNotes(uid), noteId, itemId);
        const { doc } = await updateNotes(uid, (d) => ({ doc: setDraft(d, noteId, itemId, undoDraft(draftFor(item))), out: null }));
        return await view(req, uid, doc);
      }
      case "draft.feature": {
        const itemId = str(body.itemId, 80);
        const { item } = findItem(await readNotes(uid), noteId, itemId);
        const draft = draftFor(item);
        const title = str(body.add, 120);
        const state = body.state === "in" || body.state === "out" || body.state === "offered" ? (body.state as FeatureState) : null;
        const next = title ? addOwnFeature(draft, title) : state ? setFeature(draft, str(body.featureId, 40), state) : draft;
        if (next === draft) throw new NotesError("Say which feature, and whether it's in or out.");
        const { doc } = await updateNotes(uid, (d) => ({ doc: setDraft(d, noteId, itemId, next), out: null }));
        return await view(req, uid, doc);
      }
      case "draft.build": {
        // The page has ALREADY started the thread (or filed the request), the
        // same way Approve already ran the action before telling us. This only
        // writes down what happened, so a reload still finds the build.
        const itemId = str(body.itemId, 80);
        const { item } = findItem(await readNotes(uid), noteId, itemId);
        const build = normalizeDraft({ ...draftFor(item), build: body.build })?.build;
        if (!build?.startedAt) throw new NotesError("That build didn't say when it started.");
        const next = { ...draftFor(item), build, error: undefined };
        const { doc } = await updateNotes(uid, (d) => ({ doc: setDraft(d, noteId, itemId, next), out: null }));
        return await view(req, uid, doc);
      }
      case "key.rotate":
        return await view(req, uid, await readNotes(uid), true);
      default:
        throw new NotesError("Unknown action.");
    }
  } catch (e) {
    const status = e instanceof NotesError ? e.status : 500;
    if (status === 500) console.error("[iphone-notes] failed:", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "That didn't work." }, { status });
  }
}

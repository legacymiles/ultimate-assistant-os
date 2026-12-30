// Talk to the shoebox. Reads one sentence and says what it would do about it.
// Pure: no network, no model, and it never changes anything itself. A change
// comes back as `confirm`, for the page to show and the person to say yes to.

import type { AlbumView, DriveView, PileView, Receipt } from "../types";
import { fold, keys } from "../search/text";
import { size } from "../format";

const APP = "/apps/images-videos";

/** What is on the person's screen. All optional: with none of it, it still answers. */
export interface Around {
  photoId?: string;
  pileId?: string;
  /** The last Keep, so "undo that" means something. */
  approvalId?: string;
  piles?: Pick<PileView, "id" | "label" | "count" | "kind" | "named">[];
  albums?: Pick<AlbumView, "id" | "name">[];
  drives?: Pick<DriveView, "name" | "usedBytes" | "limitBytes" | "state">[];
  receipt?: Receipt | null;
}
/** One call the page makes with `api[method](path, body)` after a yes. */
export interface Call { method: "post" | "patch"; path: string; body: Record<string, unknown> }
export type Command =
  | { do: "go"; say: string; href: string }
  | { do: "confirm"; say: string; yes: string; call: Call }
  | { do: "say"; say: string; href?: string }
  | { do: "unknown"; say: string };

const PAGES: [string, RegExp, string][] = [
  ["", /^(?:table|piles|sorting|sort|home|start|new ones|new photos)$/, "Here's the table."],
  ["/drawer", /^(?:drawer|albums|my albums|all albums|all my albums)$/, "Here's the drawer."],
  ["/who", /^(?:faces|people|who is this|who is that|names)$/, "Let's put names to faces."],
  ["/add", /^(?:add|add photos|add pictures|add more photos|bring in photos|upload photos|new photos page)$/, "Let's bring some in."],
  ["/upload", /^(?:upload|uploads|upload a video|upload videos|add videos|add a video|upload big videos)$/, "Let's send up a video."],
  ["/clients", /^(?:clients|client rooms|rooms|my clients)$/, "Here are your clients."],
  ["/storage", /^(?:storage|drives|google drive|my drives|backups)$/, "Here are your Drives."],
  ["/cleanup", /^(?:cleanup|clean up|extras|doubles|duplicates|blurry ones|blurry photos)$/, "Here are the doubles and the blurry ones."],
  ["/phone", /^(?:phone|my phone|iphone|my iphone)$/, "Let's free up your phone."],
  ["/settings", /^(?:settings|setup|options)$/, "Here are your settings."],
  ["/find", /^(?:find|search|finder)$/, "Ask me for anything."],
];

const same = (a: string, b: string) => keys(a).join(" ") === keys(b).join(" ");
const nameCase = (s: string) => s.trim().replace(/[.!?]+$/, "").replace(/(^|[\s-])(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase());
const go = (page: string, say: string): Command => ({ do: "go", href: `${APP}${page}`, say });
const seek = (q: string): Command => ({ do: "go", href: `${APP}/find?q=${encodeURIComponent(q)}`, say: `Looking for ${q}.` });

export function understand(text: string, around: Around = {}): Command {
  // `said` keeps the person's own capitals for names and notes; `t` is for matching.
  const said = text.normalize("NFC").replace(/[’]/g, "'").replace(/\s+/g, " ").trim().slice(0, 500)
    .replace(/^(?:(?:hey|hi|ok|okay|yo)\s+)?(?:jarvis|shoebox)?[\s,]*(?:(?:can|could|would|will) you\s+|please\s+|i (?:want|need) (?:you )?to\s+|let's\s+)*/i, "")
    .replace(/[\s,]*(?:please|for me|thanks|thank you)[.!?]*$/i, "").trim();
  const t = fold(said).replace(/[^\p{L}\p{N}\s:]/gu, " ").replace(/\s+/g, " ").trim();
  if (!t) return { do: "unknown", say: "Ask me for a person, a day or a place. Or tell me what to do with a pile." };
  const { piles = [], albums = [] } = around;
  const pileCalled = (name: string) => piles.find((p) => same(p.label, name.replace(/\bpile\b/gi, "")));
  const here = piles.find((p) => p.id === around.pileId) ?? (around.pileId ? { id: around.pileId, label: "this pile", count: null, named: true, kind: null } : undefined);

  if (/^undo\b|^put (?:it|that|them) back$|^take (?:it|that) back$/.test(t)) {
    return around.approvalId
      ? { do: "confirm", say: "Put that pile back on the table?", yes: "Yes, undo it", call: { method: "post", path: `approvals/${around.approvalId}/undo`, body: {} } }
      : { do: "say", say: "There's no Keep to undo right now." };
  }

  // ----- where is it, and how much room is there -----
  if (/\bwhere\b.*\b(?:saved|stored|kept|backed up|backup)\b|^where (?:is|s) (?:this|it)$|^is (?:this|it|that)(?: one)? (?:safe|saved|backed up)/.test(t)) {
    const r = around.receipt;
    if (r) {
      const good = r.state === "verified" ? "It's there and it matches." : r.state === "uploaded" ? "It's there. It hasn't been compared with the original yet." : "Something is off with it. Tap Check now.";
      return { do: "say", say: `It's in ${r.driveName}, in ${r.folderPath}. ${good}` };
    }
    if (around.photoId) return around.receipt === null ? { do: "say", say: "It isn't in Drive yet. It goes there after you keep it." } : go(`/photo?id=${around.photoId}`, "It's written on the photo's receipt.");
    return go("/storage", "Open a photo and its receipt says exactly where it is. Here are your Drives.");
  }
  if (/\b(?:space|storage|room)\b.*\bleft\b|\bhow (?:much|many)\b.*\b(?:space|storage|gb|gigs|gigabytes)\b|\bhow full\b|\brunning out of (?:space|storage|room)\b/.test(t) && !/\bphone\b/.test(t)) {
    const on = (around.drives ?? []).filter((d) => d.state !== "disconnected");
    if (!around.drives) return go("/storage", "Here's what's left in each Drive.");
    if (!on.length) return go("/storage", "No Drive is connected yet. Let's connect one.");
    if (on.some((d) => d.limitBytes === null && d.usedBytes !== null)) return { do: "say", say: "One of your Drives has no limit, so there's plenty.", href: `${APP}/storage` };
    const known = on.filter((d) => d.limitBytes !== null && d.usedBytes !== null);
    if (!known.length) return go("/storage", "I haven't measured your Drives yet. Let's look.");
    const free = known.map((d) => ({ name: d.name, left: Math.max(0, d.limitBytes! - d.usedBytes!) }));
    return { do: "say", say: `${size(free.reduce((n, d) => n + d.left, 0))} left. ${free.map((d) => `${d.name} has ${size(d.left)}`).join(", ")}.`, href: `${APP}/storage` };
  }
  if (/\b(?:free|clear|clean|make|need|get|empty)\b.*\b(?:phone|iphone)\b|\bdelete\b.*\b(?:from|off|on) (?:my |the )?(?:phone|iphone)\b|\b(?:phone|iphone) (?:is |s )?full\b|^free up (?:some |more )?(?:space|room|storage)$/.test(t)) return go("/phone", "These are the ones that are safe to delete from your phone.");
  if (/\b(?:clear|clean|delete|remove|get rid of|throw out|show me)\b.*\b(?:doubles|duplicates|extras|blurry|copies)\b/.test(t)) return go("/cleanup", "Here are the doubles and the blurry ones. Nothing goes until you say so.");

  // ----- the open photo -----
  const note = /^(?:(?:add|write|leave|save|put)(?: down)?(?: a| this)? note(?: on (?:this|it)(?: photo| picture)?)?(?: that| saying)?|note|write(?: down)?(?: on the back)?|remember)(?: that)?\s*:?\s+(.+)$/i.exec(said);
  const memory = around.photoId && /^(?:this|that|it) was\b.{3,}/i.test(said) ? said : null;
  if (note || memory) {
    const body = memory ?? note![1].trim();
    if (!around.photoId) return { do: "say", say: "Open the photo first, then tell me what to write on it." };
    return { do: "confirm", say: `Write "${body}" on the back of this one?`, yes: "Yes, write it", call: { method: "post", path: `files/${around.photoId}/notes`, body: { body, source: "typed" } } };
  }
  const word = /^(?:add (?:the )?(?:word|tag|label)|tag (?:this|it|that)(?: (?:photo|picture|video|one))?(?: as| with)?|label (?:this|it|that)(?: as)?)\s*:?\s+(.+)$/i.exec(said)
    ?? /^add (.+?) (?:to|on) (?:this|it|that)(?: (?:photo|picture|video|one))?$/i.exec(said);
  if (word) {
    const label = nameCase(word[1].replace(/^["']|["']$/g, ""));
    if (!around.photoId) return { do: "say", say: "Open the photo first, then tell me the word." };
    return { do: "confirm", say: `Add the word ${label} to this one?`, yes: "Yes, add it", call: { method: "post", path: `files/${around.photoId}/words`, body: { label, source: "typed" } } };
  }
  if (/^(?:delete|remove|bin|trash|throw (?:out|away)) (?:this|it|that)(?: (?:photo|picture|video|one))?$/.test(t)) {
    if (!around.photoId) return { do: "say", say: "Open the photo first, then tell me to delete it." };
    return { do: "confirm", say: "Put this one in the bin? You have 30 days to change your mind.", yes: "Yes, bin it", call: { method: "patch", path: `files/${around.photoId}`, body: { trashed: true } } };
  }

  // ----- piles -----
  const naming = /^(?:this|that|she|he|it)(?: is|'s) (?:my )?(.+)$/i.exec(said)
    ?? /^(?:call|name) (?:this|that|it|her|him|them)(?: pile| person| face| woman| man| kid| baby)? (.+)$/i.exec(said);
  const namingOther = /^(?:call|name|rename) (.+?) (?:to |as )(.+)$/i.exec(said) ?? /^(.+?\d+) is (?:my )?(.+)$/i.exec(said) ?? /^(?:call|name) (.+?\d+) (.+)$/i.exec(said);
  const other = namingOther && pileCalled(namingOther[1]);
  if (other && namingOther) return named(other.id, other.label, namingOther[2]);
  if (naming && !/^(?:who|what|where|when|why|how)\b/i.test(naming[1]) && naming[1].split(" ").length <= 5) {
    if (here) return named(here.id, here.label, naming[1]);
    if (around.photoId) { const label = nameCase(naming[1]); return { do: "confirm", say: `Add the word ${label} to this one?`, yes: "Yes, add it", call: { method: "post", path: `files/${around.photoId}/words`, body: { label, source: "typed" } } }; }
    return go("/who", `Show me which face is ${nameCase(naming[1])}.`);
  }
  if (namingOther && /\d/.test(namingOther[1])) return go("", `I can't see a pile called ${namingOther[1]}. Here's the table.`);

  const keep = /^(?:keep|save|put away|put|file)(?: (.+?))??(?: away)?(?: (?:in|into|to|under)(?: the| my| an)?(?: album)?(?: called)? (.+?)(?: album)?)?$/i.exec(said);
  if (keep && /^(?:keep|save|put|file)\b/i.test(said)) {
    const what = (keep[1] ?? "this").replace(/^(?:the|all the|all) /i, "").trim();
    const pile = /^(?:this|it|that|them|these|everything here)(?: pile| one)?$/i.test(what) ? here : pileCalled(what);
    if (pile) {
      if (!pile.named) return go(`/who?pile=${pile.id}`, `Who is ${pile.label}? Give them a name first, then we'll put them away.`);
      const to = keep[2] && nameCase(keep[2]), known = to && albums.find((a) => same(a.name, to));
      const count = pile.count === null ? "" : `${pile.count.toLocaleString("en-US")} `;
      return {
        do: "confirm", yes: "Yes, keep them",
        say: `Keep ${pile.count === 1 ? "the 1 photo" : `all ${count}photos`} in ${pile.label}${to ? `, in ${known ? "the" : "a new"} album ${known ? known.name : to}` : ""}? They'll go to your Drive.`,
        call: { method: "post", path: `piles/${pile.id}/keep`, body: known ? { albumId: known.id } : to ? { newAlbum: to } : {} },
      };
    }
    return go("", what === "this" || !piles.length ? "Which pile? Tap the one you want to keep." : `I can't see a pile called ${what}. Here's the table.`);
  }

  // ----- going places -----
  const wants = /^(?:open|go to|go|take me to|bring up|show me|show|see|back to)(?: up)? (?:the |my |our )?(.+?)$/.exec(t);
  const place = (wants?.[1] ?? t).replace(/ page$/, "");
  const page = PAGES.find(([, re]) => re.test(place));
  if (page) return go(page[0], page[2]);
  if (wants) {
    const name = place.replace(/ (?:album|pile)$/, ""), sure = /^(?:open|go|take|bring|back)/.test(t) || / (?:album|pile)$/.test(place);
    const album = sure && !/ pile$/.test(place) ? albums.find((a) => same(a.name, name)) : undefined;
    if (album) return go(`/album?id=${album.id}`, `Opening ${album.name}.`);
    const pile = sure ? pileCalled(name) : undefined;
    if (pile) return go(`/pile?id=${pile.id}`, `Opening ${pile.label}.`);
    if (/ album$/.test(place)) return go("/drawer", `I can't see an album called ${nameCase(name)}. Here's the drawer.`);
  }

  // ----- finding things -----
  const ask = /^(?:find|search for|search|look for|show me|show|see|open|where (?:are|is)|do (?:we|i|you) have|have (?:we|i) got|get|give me|pull up|bring up|any|i m looking for|i am looking for|who is in)\s+(.+)$/i.exec(said);
  if (ask) return seek(ask[1].replace(/[?.!]+$/, "").replace(/^(?:me |all |any )+/i, ""));
  if (/\b(?:photos?|pictures?|pics?|videos?|memes?|clips?)\b/.test(t) && !/^(?:how|why|what|when|delete|make|send|share|email|print|edit)\b/.test(t)) return seek(said.replace(/[?.!]+$/, ""));
  // A name and a day, with no verb at all: "Brandy at Christmas".
  if (t.split(" ").length <= 4 && !/^(?:how|why|what|when|who|delete|make|send|share|email|print|edit|turn|stop|is|are|do|does|can|hello|hi|hey|thanks|yes|no|ok|okay|help)\b/.test(t)) return seek(said.replace(/[?.!]+$/, ""));
  return { do: "unknown", say: "I didn't catch that. Try \"Brandy at Christmas\", \"keep the memes\" or \"how much space is left\"." };

  function named(id: string, was: string, name: string): Command {
    const label = nameCase(name);
    return { do: "confirm", say: `Call ${was === "this pile" ? was : `"${was}"`} ${label}?`, yes: `Yes, that's ${label}`, call: { method: "patch", path: `piles/${id}`, body: { label } } };
  }
}

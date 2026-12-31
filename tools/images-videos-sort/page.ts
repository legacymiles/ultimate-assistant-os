// The proof page: the real sortFiles and people code, driven from run.mjs.
import { sortFiles } from "@/lib/images-videos/sort";
import { idbKv, sortStore } from "@/lib/images-videos/sort/store";
import { grayOf, fit } from "@/lib/images-videos/sort/canvas";
import { textSigns } from "@/lib/images-videos/sort/pixels";
import { createPeople } from "@/lib/images-videos/people";
import { emptyProfiles } from "@/lib/profiles/seed";
import { likeness } from "@/lib/identity/signatures";
import type { SortOptions, SortUpdate } from "@/lib/images-videos/sort/types";

const BASE = "/images-videos/";
const names = async (): Promise<string[]> => (await fetch("/samples.json")).json();
const sample = async (n: string) => new File([await (await fetch(`/samples/${n}`)).blob()], n, { type: "image/jpeg", lastModified: 1700000000000 });
const samples = async () => Promise.all((await names()).map(sample));

async function sort(files: File[], opts: SortOptions) {
  const t0 = performance.now();
  let first = 0, last: SortUpdate | null = null, updates = 0;
  const all = new Map<string, SortUpdate["files"][number]>();
  for await (const u of sortFiles(files, () => {}, { assetBase: BASE, workerUrl: "/worker.js", ...opts })) {
    first ||= performance.now() - t0;
    updates++;
    for (const f of u.files) all.set(f.id, f);
    last = u;
    document.getElementById("log")!.textContent = `${u.done}/${u.total}`;
  }
  return { ms: performance.now() - t0, first, updates, last: last!, files: [...all.values()] };
}

const summary = (r: Awaited<ReturnType<typeof sort>>) => {
  const name = new Map(r.files.map((f) => [f.id, f.name]));
  return {
    ms: Math.round(r.ms), firstMs: Math.round(r.first), updates: r.updates, files: r.files.length, doubles: r.last.doubles,
    problems: r.last.problems.map((p) => `${p.name}: ${p.reason}`),
    piles: r.last.piles.map((p) => ({ label: p.label, kind: p.kind, n: p.items.length, items: p.items.length <= 40 ? p.items.map((i) => `${name.get(i.mediaId)}:${i.confidence}`) : undefined })),
    previewBytes: Math.max(...r.files.map((f) => f.previews.reduce((n, p) => n + p.dataUrl.length * 0.75, 0))),
    words: r.files.filter((f) => f.words.length).map((f) => `${f.name}:${f.words[0].label}:${f.words[0].confidence}`),
  };
};

/** Likeness between the biggest face of each photo, grouped by who is really in it. */
async function faceTable() {
  const store = sortStore(idbKv());
  const files = new Map((await store.files()).map((f) => [f.id, f.file.name.replace(".jpg", "")]));
  const faces = (await store.faces()).filter((f) => f.signature);
  const biggest = new Map<string, (typeof faces)[number]>();
  for (const f of faces.sort((a, b) => a.id.localeCompare(b.id))) if (!biggest.has(f.mediaId)) biggest.set(f.mediaId, f);
  const list = [...biggest.values()].map((f) => ({ n: files.get(f.mediaId)!, v: f.signature!, who: f.who, founds: f.founds }));
  const person = (n: string) => (/^(brandy|kid|grandpa)-\d$/.test(n) ? n.replace(/-\d$/, "") : n);
  const same: [number, string][] = [], diff: [number, string][] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      (person(list[i].n) === person(list[j].n) ? same : diff).push([Math.round(likeness(list[i].v, list[j].v) * 1000) / 1000, `${list[i].n}~${list[j].n}`]);
  same.sort((a, b) => a[0] - b[0]);
  diff.sort((a, b) => b[0] - a[0]);
  const at = (xs: [number, string][], t: number) => xs.filter((x) => x[0] >= t).length;
  return {
    facesPerPhoto: faces.length, photosWithFace: list.length,
    same: { n: same.length, min: same[0], median: same[same.length >> 1]?.[0], atStrict: at(same, 0.5), atAsk: at(same, 0.36), lowest: same.slice(0, 6) },
    diff: { n: diff.length, max: diff[0], atStrict: at(diff, 0.5), atAsk: at(diff, 0.36), highest: diff.slice(0, 8) },
    who: list.map((f) => `${f.n}:${Object.entries(f.who).sort((a, b) => b[1]! - a[1]!)[0].map(String).join(" ").slice(0, 14)}`),
  };
}

// ----- composed memes and look-alikes that are not memes ---------------------

const img = async (n: string) => createImageBitmap(await (await fetch(`/samples/${n}.jpg`)).blob());
async function toFile(c: HTMLCanvasElement, name: string, type = "image/jpeg") {
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), type, 0.88));
  return new File([blob], name, { type, lastModified: 1700000000000 });
}
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}
function outlined(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, width: number) {
  g.font = `900 ${size}px Impact, "Arial Black", sans-serif`;
  g.textAlign = "center";
  g.lineWidth = size / 7;
  g.lineJoin = "round";
  g.strokeStyle = "#000";
  g.fillStyle = "#fff";
  g.strokeText(text, x, y, width);
  g.fillText(text, x, y, width);
}
function words(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, width: number, font = "bold") {
  g.font = `${font} ${size}px Arial`;
  g.textAlign = "center";
  g.fillStyle = color;
  g.fillText(text, x, y, width);
}

async function composed() {
  const out: { file: File; meme: boolean }[] = [];
  const classic: [string, string, string][] = [
    ["meme-cat", "WHEN THE WIFI DIES", "BUT YOU HAVE DEADLINES"], ["meme-dog", "TOO COOL", "FOR YOUR MONDAY"],
    ["meme-dog-2", "ME AT 7AM", "NOT TODAY"], ["grandpa-2", "CAUGHT ONE FISH", "TELLS EVERYONE TEN"],
    ["kid-4", "WHO ATE THE SAUCE", "NOT ME"], ["brandy-1", "THAT FACE", "WHEN IT IS FRIDAY"],
  ];
  for (const [i, [n, top, bottom]] of classic.entries()) {
    const b = await img(n), w = 800, h = Math.round((b.height / b.width) * 800);
    const [c, g] = canvas(w, h);
    g.drawImage(b, 0, 0, w, h);
    outlined(g, top, w / 2, 90, 72, w - 30);
    outlined(g, bottom, w / 2, h - 30, 72, w - 30);
    out.push({ file: await toFile(c, `composed-classic-${i}.jpg`), meme: true });
  }
  for (const [i, n] of ["meme-cat", "mama-1", "kid-2"].entries()) {
    const b = await img(n), w = 700, h = Math.round((b.height / b.width) * 700);
    const [c, g] = canvas(w, h + 180);
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h + 180);
    words(g, "nobody:", w / 2, 60, 40, "#111", w - 40);
    words(g, "absolutely nobody at all on a Sunday:", w / 2, 130, 40, "#111", w - 40);
    g.drawImage(b, 0, 180, w, h);
    out.push({ file: await toFile(c, `composed-bar-${i}.jpg`), meme: true });
  }
  { // one-line caption at the bottom only
    const b = await img("meme-dog"), [c, g] = canvas(640, 640);
    g.drawImage(b, 0, 0, 640, 640);
    outlined(g, "I REGRET NOTHING", 320, 610, 68, 620);
    out.push({ file: await toFile(c, "composed-bottom.jpg"), meme: true });
  }
  // Not memes: writing that belongs to the scene, and no writing at all.
  const sign = async (n: string, lines: string[], bg: string, fg: string, box: [number, number, number, number], name: string) => {
    const b = await img(n), w = 1200, h = Math.round((b.height / b.width) * 1200);
    const [c, g] = canvas(w, h);
    g.drawImage(b, 0, 0, w, h);
    const [x, y, bw, bh] = box;
    g.fillStyle = bg;
    g.fillRect(x * w, y * h, bw * w, bh * h);
    lines.forEach((l, k) => words(g, l, (x + bw / 2) * w, y * h + (bh * h * (k + 1)) / (lines.length + 0.6), (bh * h) / (lines.length + 1), fg, bw * w - 20));
    out.push({ file: await toFile(c, name), meme: false });
  };
  await sign("beach-1", ["NO SWIMMING", "STRONG CURRENTS"], "#f4d03f", "#111", [0.3, 0.3, 0.4, 0.3], "composed-sign-beach.jpg");
  await sign("kid-1", ["MAPLE STREET"], "#1e6b3a", "#fff", [0.55, 0.12, 0.4, 0.09], "composed-sign-street.jpg");
  await sign("lake", ["HAPPY 70th BIRTHDAY", "GRANDMA ROSE"], "#fff", "#b03060", [0.25, 0.04, 0.5, 0.18], "composed-banner.jpg");
  await sign("mv-2", ["CLASSIC CAR SHOW", "SATURDAY 10AM"], "#111", "#fff", [0.05, 0.55, 0.35, 0.3], "composed-sign-car.jpg");
  await sign("cooking-2", ["Grandma's bread", "2 cups flour, 1 egg"], "#f6f1e3", "#333", [0.05, 0.7, 0.45, 0.22], "composed-recipe-card.jpg");
  { // a paper document
    const [c, g] = canvas(1000, 1300);
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 1000, 1300);
    for (let i = 0; i < 26; i++) words(g, "Please keep this letter for your records. Account 4471.", 500, 80 + i * 45, 26, "#222", 860, "normal");
    out.push({ file: await toFile(c, "composed-document.jpg"), meme: false });
  }
  { // a phone screenshot
    const [c, g] = canvas(1170, 2532);
    g.fillStyle = "#f2f2f7";
    g.fillRect(0, 0, 1170, 2532);
    words(g, "Messages", 585, 160, 56, "#111", 900);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 2 ? "#0a84ff" : "#e5e5ea";
      g.fillRect(i % 2 ? 420 : 60, 300 + i * 220, 690, 160);
      words(g, "see you at the cookout", i % 2 ? 765 : 405, 395 + i * 220, 44, i % 2 ? "#fff" : "#111", 640, "normal");
    }
    out.push({ file: await toFile(c, "Screenshot 2026-12-01.png", "image/png"), meme: false });
  }
  for (const n of ["meme-cat", "meme-dog", "meme-dog-2"]) out.push({ file: await sample(`${n}.jpg`), meme: false });
  for (const n of ["christmas", "wedding-1", "cooking-1", "mv-1"]) out.push({ file: await sample(`${n}.jpg`), meme: false });
  return out;
}

async function memeRun() {
  const set = await composed();
  const r = await sort(set.map((s) => s.file), {});
  const memes = new Set(r.last.piles.find((p) => p.kind === "meme")?.items.map((i) => i.mediaId) ?? []);
  const id = new Map(r.files.map((f) => [f.name, f.id]));
  let tp = 0, fp = 0, fn = 0, tn = 0;
  const wrong: string[] = [];
  for (const s of set) {
    const said = memes.has(id.get(s.file.name)!);
    if (said && s.meme) tp++;
    else if (said) { fp++; wrong.push(`false alarm ${s.file.name}`); }
    else if (s.meme) {
      fn++;
      const b = await createImageBitmap(s.file), [w, h] = fit(b.width, b.height, 640);
      wrong.push(`missed ${s.file.name} ${JSON.stringify(textSigns(grayOf(b, w, h), w, h))}`);
    } else tn++;
  }
  return { n: set.length, tp, fp, fn, tn, wrong, piles: summary(r).piles };
}

// ----- 1,000 files ------------------------------------------------------------

async function thousand(n: number, faceGrouping: boolean) {
  const base = await Promise.all((await names()).map((x) => img(x.replace(".jpg", ""))));
  const files: File[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const b = base[i % base.length];
    const cut = 0.88 + rnd() * 0.12;
    const sw = b.width * cut, sh = b.height * cut;
    const [c, g] = canvas(Math.round(sw), Math.round(sh));
    g.filter = `brightness(${0.85 + rnd() * 0.3})`;
    g.drawImage(b, rnd() * (b.width - sw), rnd() * (b.height - sh), sw, sh, 0, 0, c.width, c.height);
    g.filter = "none";
    for (let k = 0; k < 400; k++) {
      g.fillStyle = `rgba(${rnd() * 255},${rnd() * 255},${rnd() * 255},0.5)`;
      g.fillRect(rnd() * c.width, rnd() * c.height, 3, 3);
    }
    files.push(await toFile(c, `IMG_${1000 + i}.jpg`));
  }
  const bytes = files.reduce((a, f) => a + f.size, 0);
  (window as unknown as { generated: boolean }).generated = true;
  const r = await sort(files, { faceGrouping });
  const s = summary(r);
  // Which sample each copy came from, so a mixed pile shows.
  const src = await names();
  const from = new Map(r.files.map((f) => [f.id, src[(Number(f.name.slice(4, -4)) - 1000) % src.length].replace(".jpg", "")]));
  const made = r.last.piles.filter((p) => p.kind !== "other").map((p) => {
    const count: Record<string, number> = {};
    for (const i of p.items) count[from.get(i.mediaId)!] = (count[from.get(i.mediaId)!] ?? 0) + 1;
    return `${p.label}: ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(", ")}`;
  });
  return { ...s, made, words: undefined, inputMB: Math.round(bytes / 1e6), msPerFile: Math.round(r.ms / n), piles: s.piles.map((p) => `${p.label} (${p.kind}) ${p.n}`) };
}

// ----- name a face, then the next intake knows them --------------------------

async function nameThenNext() {
  let data = emptyProfiles();
  const saved: { identityId: string; model: string; signatures: number[][] }[] = [];
  const people = createPeople({
    store: sortStore(idbKv()),
    profiles: { read: async () => data, write: (d) => (data = d) },
    server: {
      list: async () => saved,
      save: async (b) => {
        const body = b as { identityId: string; model: string; items: { signature: number[] }[] };
        saved.push({ identityId: body.identityId, model: body.model, signatures: body.items.map((i) => i.signature) });
      },
      forget: async (id) => void saved.splice(0, saved.length, ...saved.filter((s) => s.identityId !== id)),
      attestMinors: async () => {},
      patchPile: async () => {},
    },
    log: (e) => console.error(e),
  });
  const store = sortStore(idbKv());
  const nameOf = new Map((await store.files()).map((f) => [f.id, f.file.name]));
  const before = await people.current();
  const brandy = before.piles.find((p) => p.kind === "person" && p.items.some((i) => nameOf.get(i.mediaId)?.startsWith("brandy")))!;
  const named = await people.nameFace({ pileId: brandy.id, name: "Brandy", minor: false, remember: true });
  const asks = (await people.current()).questions.map((q) => `${q.kind} ${q.name} ${q.score} ${q.faceIds.map((f) => nameOf.get(f.split(":")[0])).join("+")}`);
  // A "new" picture of her: a cropped, darker copy.
  const b = await img("brandy-6"), [c, g] = canvas(760, 980);
  g.filter = "brightness(0.85)";
  g.drawImage(b, 60, 60, 780, 1000, 0, 0, 760, 980);
  const next = await sort([await toFile(c, "new-brandy.jpg"), await sample("not-brandy.jpg")], { faceGrouping: true, known: await people.knownPeople() });
  return {
    pile: brandy.label, items: brandy.items.map((i) => nameOf.get(i.mediaId)), named: named.status === "named" ? { saved: named.saved, signatures: saved[0]?.signatures.length } : named,
    asks, next: summary(next).piles.map((p) => ({ label: p.label, items: p.items })),
  };
}

Object.assign(window, {
  proof: {
    samples: async (opts: SortOptions) => summary(await sort(await samples(), opts)),
    upload: async (opts: SortOptions) => summary(await sort([...(document.getElementById("f") as HTMLInputElement).files!], opts)),
    faceTable, memeRun, thousand, nameThenNext,
    dump: async () => Promise.all((await composed()).map(async (s) => ({ meme: s.meme, name: s.file.name, data: await new Promise<string>((r) => { const rd = new FileReader(); rd.onload = () => r(String(rd.result).split(",")[1]); rd.readAsDataURL(s.file); }) }))),
  },
});

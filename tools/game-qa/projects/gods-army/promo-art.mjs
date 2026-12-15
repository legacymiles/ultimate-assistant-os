// Draws the God's Army character key art: one poster per fighter per side
// (angel and demon), on the owner's own GPU through tools/wangp-image (Flux 2
// Klein, free). Writes promo-src/<id>-<holy|fallen>.jpg next to this file (kept
// out of git); publish-promo.py turns them into the WebP the game ships.
//
//   node tools/game-qa/projects/gods-army/promo-art.mjs [--only bear,shark] [--side holy] [--force]
//
// Seeded, so a re-run of an unchanged prompt is answered from the server's cache.

import { mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const out = path.join(here, "promo-src");
const server = process.env.WANGP_IMAGE_URL ?? "http://127.0.0.1:3391";

const args = process.argv.slice(2);
const flag = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = flag("--only")?.split(",");
const sideOnly = flag("--side");
const force = args.includes("--force");

// Body first: every fighter is the CREATURE, not a person in a costume.
const FIGHTERS = {
  werewolf: { body: "a towering muscular werewolf with a real wolf head, long snout, fangs and thick grey fur", gun: "an assault rifle" },
  bigfoot: { body: "a colossal sasquatch with a real ape-like bigfoot face and shaggy brown fur, huge shoulders", gun: "a heavy combat shotgun" },
  shark: { body: "a great white shark creature standing upright on powerful legs, a real shark head with rows of teeth, grey and white skin, dorsal fin on its back", gun: "an assault rifle" },
  bear: { body: "a massive grizzly bear warrior standing upright, a real bear head and brown fur, enormous paws", gun: "a belt-fed light machine gun" },
  mantis: {
    body: "a giant praying mantis INSECT standing upright, a triangular insect head with two huge bulging compound eyes and long antennae, thin segmented green exoskeleton, four insect limbs and two spiked scythe forelegs raised, no fur, no scales, not a lizard",
    gun: "a compact submachine gun held in its middle insect legs",
    rev: 2,
    noHorns: true,
  },
  rhino: { body: "a hulking rhinoceros warrior standing upright, a real rhino head with two great horns and grey armoured hide", gun: "a heavy combat shotgun" },
  tiger: { body: "a lean muscular bengal tiger warrior standing upright, a real tiger head with orange and black stripes", gun: "an assault rifle" },
  kangaroo: { body: "a powerful red kangaroo warrior, a real kangaroo head with long ears, thick tail, boxer's shoulders", gun: "a long scoped sniper rifle" },
  tarantula: {
    body: "a monstrous giant tarantula SPIDER rearing up on its four back legs, a real arachnid with eight long hairy jointed spider legs, a bulbous hairy abdomen, an arachnid head that is all eyes and fangs: a tight cluster of eight glossy black spider eyes above two huge curved black chelicerae fangs, absolutely no snout, no nose, no mammal face",
    gun: "a compact submachine gun gripped in its front spider legs",
    rev: 3,
    noHorns: true,
  },
  penguin: { body: "a stout emperor penguin warrior, a real penguin head and beak, black and white plumage, yellow neck", gun: "a belt-fed light machine gun" },
  demonbat: {
    body: "a giant vampire BAT creature the size of a buffalo, a real bat face with a squashed pug nose, enormous pointed bat ears and needle fangs, dark fur, vast leathery bat wings that are its arms",
    gun: "a long scoped sniper rifle",
    rev: 2,
    noHorns: true,
  },
  gnome: { body: "a small fierce garden gnome warrior with a long white beard and a tall pointed hat, stocky and tough", gun: "a compact submachine gun" },
  jesus: {
    holyBody: "a radiant divine warrior king in flowing white and gold robes over sacred plate armour, crown of light, face lost in blinding light",
    fallenBody: "Satan, a towering horned dark lord with crimson skin, great black horns and burning eyes, cloak of smoke",
    gun: "a long scoped rifle wreathed in light",
  },
};

const SIDES = {
  holy: {
    dress:
      "wearing ornate white and gold sacred armour with engraved filigree, glowing halo above its head, great white feathered angel wings spread behind it",
    scene:
      "heavenly battlefield, god rays breaking through storm clouds, drifting golden light motes and feathers, warm gold rim light",
  },
  fallen: {
    dress:
      "wearing jagged black obsidian armour cracked with glowing molten red lines, curved demon horns, torn leathery demon wings, glowing red eyes",
    scene:
      "hellish battlefield, burning ruins, rising embers and ash, smoke, deep red and orange rim light",
  },
};

function prompt(id, side) {
  const f = FIGHTERS[id];
  const s = SIDES[side];
  const body = (side === "holy" ? f.holyBody : f.fallenBody) ?? f.body;
  // Horns on a spider or a bat turn it into a bull: keep the creature readable.
  const dress = f.noHorns ? s.dress.replace("curved demon horns, ", "").replace(", great white feathered angel wings spread behind it", id === "demonbat" ? "" : ", great white feathered angel wings spread behind it") : s.dress;
  return [
    `Cinematic video game character key art poster of ${body}, ${dress}, holding ${f.gun}.`,
    `Heroic low-angle three-quarter view, full upper body and head filling the frame, intense pose, ready for battle.`,
    `${s.scene}.`,
    `Hyper-detailed AAA game promo render, Unreal Engine 5, dramatic volumetric lighting, sharp focus, high contrast, rich colour grading, shallow depth of field.`,
    `No text, no logo, no watermark, no border.`,
  ].join(" ");
}

function seedOf(id, side) {
  let h = 2166136261;
  for (const c of `${id}:${side}:v${FIGHTERS[id].rev ?? 1}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h % 1_000_000;
}

const exists = (p) => access(p).then(() => true, () => false);

async function draw(id, side) {
  const file = path.join(out, `${id}-${side}.jpg`);
  if (!force && (await exists(file))) return { id, side, skipped: true };
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let r;
    try {
      r = await fetch(`${server}/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: prompt(id, side), width: 832, height: 1216, seed: seedOf(id, side), fresh: force && attempt === 0 }),
      });
    } catch {
      // Node's fetch gives up on headers after 5 minutes; the first, cold
      // picture can take that long. The server keeps drawing and caches the
      // seeded result, so asking again picks it up.
      await new Promise((ok) => setTimeout(ok, 10000));
      continue;
    }
    if (r.status === 429) {
      await new Promise((ok) => setTimeout(ok, 5000));
      continue;
    }
    const j = await r.json();
    if (!j.ok) throw new Error(`${id}-${side}: ${j.error}`);
    const b64 = j.image.split(",")[1];
    await writeFile(file, Buffer.from(b64, "base64"));
    return { id, side, ms: j.ms, bytes: j.bytes };
  }
  throw new Error(`${id}-${side}: the drawer stayed busy`);
}

await mkdir(out, { recursive: true });
const ids = Object.keys(FIGHTERS).filter((id) => !only || only.includes(id));
const sides = sideOnly ? [sideOnly] : ["holy", "fallen"];
for (const id of ids) {
  for (const side of sides) {
    const t = Date.now();
    try {
      const r = await draw(id, side);
      console.log(JSON.stringify({ ...r, wall: Date.now() - t }));
    } catch (e) {
      console.log(JSON.stringify({ id, side, error: String(e?.message ?? e) }));
    }
  }
}

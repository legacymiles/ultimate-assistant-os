// Flux 2 Klein (WanGP, local, free) redraws a fighter's poster as a rigging sheet.
//   node sheet.mjs <out.png> <front|back> <fighter> <holy|fallen> <ref1> [ref2] [seed]
// The look of each fighter and side lives in looks.json. Arms must stand clear
// of the body: when a paw touches a thigh the skinning glues them together and
// the legs tear into ribbons the first time the arms move.
import fs from "node:fs";
const [out, view, fighter, side, r1, r2, seedArg] = process.argv.slice(2);
const looks = JSON.parse(fs.readFileSync(new URL("./looks.json", import.meta.url), "utf8"));
const entry = looks[fighter]; const look = entry?.[side];
if (!look) { console.log(`no look for ${fighter} ${side} in looks.json`); process.exit(1); }
const facing = view === "front"
  ? "FRONT view, facing the camera straight on"
  : "BACK view, seen from directly behind: the back of the head, the back and spine, a smooth back plate with NO buckle, NO emblem and NO face. We see his back, not his chest";
const prompt = [
  `Full-body 3D game character turnaround sheet, ${facing}, of this exact ${entry.kind}: ${look}.`,
  entry.build,
  "Wide A-pose for rigging: standing straight, feet apart, BOTH ARMS HELD OUT AWAY FROM THE BODY at about 45 degrees, with a clear gap of empty background between each arm and the torso, hips and armour skirt all the way down; hands open, EMPTY and well clear of the thighs.",
  "NO gun, NO weapon, NO wings, NO halo, NO cape.",
  "The whole body in frame from the top of the head to the feet, centred, with an even margin all round.",
  "Plain flat light grey studio background, bright even light, no cast shadow, sharp detailed high-end game concept art.",
].join(" ");
const url = (p) => "data:image/png;base64," + fs.readFileSync(p).toString("base64");
const refs = [r1, r2].filter(Boolean).map((p) => ({ image: url(p) }));
const t = Date.now();
// The generator draws one picture at a time for the whole PC; another app
// using it answers "Already drawing", so wait for a turn (up to 20 minutes).
let j;
for (let tries = 0; ; tries += 1) {
  const res = await fetch("http://127.0.0.1:3391/generate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, width: 768, height: 1024, seed: Number(seedArg ?? 11), refs }),
  });
  j = await res.json();
  if (!/already drawing/i.test(j.error ?? "") || tries >= 80) break;
  await new Promise((r) => setTimeout(r, 15000));
}
const img = j.image ?? j.images?.[0] ?? j.dataUrl;
if (!img) { console.log("NO IMAGE", JSON.stringify(j).slice(0, 300)); process.exit(1); }
fs.writeFileSync(out, Buffer.from(img.replace(/^data:[^,]+,/, ""), "base64"));
console.log(out, Math.round((Date.now() - t) / 1000) + "s");

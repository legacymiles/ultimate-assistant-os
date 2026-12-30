// Draws the pictures this proof uses, one at a time, on the owner's own card (127.0.0.1:3391).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "img");
const P = "Candid photograph, natural light, 35mm lens, shallow depth of field, true skin texture, no text, no logos. ";
const jobs = [
  ["post-dancer", 768, 1152, P + "A street dancer mid-turn on wet city asphalt at night, red and cyan shop light on her jacket, motion in her hair."],
  ["post-ramen", 768, 960, P + "Close overhead of a steaming bowl of ramen on a dark counter, chopsticks lifting noodles, steam backlit."],
  ["post-skate", 768, 1024, P + "A skateboarder in the air above a concrete bowl at golden hour, low angle, long shadow, clear sky."],
  ["post-drummer", 768, 1152, P + "A drummer playing on a small stage, warm tungsten backlight, sticks blurred, dust in the air."],
  ["post-rooftop", 768, 896, P + "Friends laughing around a rooftop dinner table at dusk, string lights, city behind."],
  ["post-surf", 768, 1024, P + "A surfer walking out of the sea at sunrise carrying a board, silhouette edged with light."],
  ["post-ceramic", 768, 960, P + "Hands shaping a clay bowl on a wheel, wet clay, window light from the left."],
  ["post-portrait", 768, 1152, P + "Portrait of a young man in a bright orange knit against a deep blue wall, direct gaze, soft key light."],
  ["cover-city", 1344, 640, P + "Wide view down a neon-lit rainy street at night, one person walking away with an umbrella, reflections."],
  ["hero-lake", 1344, 832, P + "Wide calm alpine lake at first light, thin mist over still water, dark pines, soft peach sky, lots of empty sky."],
  ["face-1", 512, 512, P + "Head and shoulders of a woman in her thirties, curly dark hair, warm smile, plain light grey background."],
  ["face-2", 512, 512, P + "Head and shoulders of a man in his fifties, short grey beard, navy shirt, plain warm background."],
  ["face-3", 512, 512, P + "Head and shoulders of a young woman with short blonde hair, green sweater, plain pale background."],
  ["face-4", 512, 512, P + "Head and shoulders of a man in his twenties, glasses, black t-shirt, plain blue background."],
];
const t0 = Date.now();
for (const [name, width, height, prompt] of jobs) {
  const file = path.join(out, `${name}.jpg`);
  if (fs.existsSync(file)) continue;
  const t = Date.now();
  const r = await fetch("http://127.0.0.1:3391/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt, width, height, seed: 7 }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
  if (r.image) fs.writeFileSync(file, Buffer.from(r.image.split(",")[1], "base64"));
  console.log(name, r.image ? "ok" : r.error, Math.round((Date.now() - t) / 1000) + "s");
}
console.log("total", Math.round((Date.now() - t0) / 1000) + "s");

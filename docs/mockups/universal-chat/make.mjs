// Builds the universal-chat mockups. One chat, one markup, three looks.
//   node make.mjs   -> index.html (all three, with switches) + screens/<look>.html
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
const here = import.meta.dirname, root = path.resolve(here, "../../..");
const sharp = createRequire(path.join(root, "package.json"))("sharp");
const uri = async (f, w) => "data:image/webp;base64," + (await sharp(path.join(root, "public", f)).resize(w).webp({ quality: 74 }).toBuffer()).toString("base64");
const [hoodie, worn, tee, sweat, clip] = await Promise.all([
  uri("dtf/scenes/hoodie-hanging.webp", 460), uri("dtf/scenes/hoodie-person.webp", 520), uri("dtf/scenes/tee-hanging.webp", 260),
  uri("dtf/scenes/sweatshirt-person.webp", 260), uri("studio/cinema/genre-music-video.webp", 520)]);
const css = readFileSync(path.join(here, "chat.css"), "utf8"), js = readFileSync(path.join(here, "chat.js"), "utf8");
const page = (look, all) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The one Jarvis chat</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700;800&family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Figtree:wght@400;500;600;700&display=swap">
<style>${css}</style></head><body data-look="${look}"${all ? " data-all" : ""}><script>window.IMG=${JSON.stringify({ hoodie, worn, tee, sweat, clip })}</script><script>${js}</script></body></html>`;
mkdirSync(path.join(here, "screens"), { recursive: true });
writeFileSync(path.join(here, "index.html"), page(1, true));
const looks = [["first-light", "1. First Light: the one you picked on Dec 28"], ["one-line", "2. One Line: new"], ["night-green", "3. Night Green: from the Forms chat you picked"]];
looks.forEach(([id], i) => writeFileSync(path.join(here, "screens", id + ".html"), page(i + 1, false)));
writeFileSync(path.join(here, "screens.json"), JSON.stringify({ project: "The one Jarvis chat", screens: looks.map(([id, title]) => ({ id, title, file: `screens/${id}.html` })) }, null, 1));

// ---------------------------------------------------------------------------
// The Three.js step's workbench: CAD project -> model.glb + parts.json, then
// pictures of the real GLB, whole and pulled apart, under the app's own light,
// so Opus 5.6 can compare the finished model with the concept and fix it.
//
//   node look.mjs <machine folder>     needs cad/project; writes model.glb, parts.json, look-whole.png, look-apart.png
// ---------------------------------------------------------------------------

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writeGlb } from "./glb.mjs";
import { cadCli, runCad } from "./cad.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

const PAGE = `<!doctype html><style>body{margin:0;background:#d9dde2}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
try {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(1280, 720); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95; document.body.append(r.domElement);
  const s = new THREE.Scene(); s.background = new THREE.Color(0xd9dde2);
  s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.7;
  s.add(new THREE.HemisphereLight(0xffffff, 0x6a7a8a, 0.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); s.add(key);
  const root = (await new GLTFLoader().loadAsync("/model.glb")).scene; s.add(root);
  const parts = []; root.traverse((o) => { if (o.userData.explode_mm) parts.push([o, o.position.clone(), o.userData.explode_mm]); });
  const cam = new THREE.PerspectiveCamera(35, 1280 / 720, 0.001, 200);
  window.shot = (e) => {
    for (const [o, p, d] of parts) o.position.set(p.x + d[0] / 1000 * e, p.y + d[1] / 1000 * e, p.z + d[2] / 1000 * e);
    root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root), c = b.getCenter(new THREE.Vector3()), size = b.getBoundingSphere(new THREE.Sphere()).radius;
    cam.position.copy(c).add(new THREE.Vector3(0.75, 0.45, 1).normalize().multiplyScalar(0.62 * size / Math.sin(35 * Math.PI / 360))); cam.lookAt(c); r.render(s, cam);
  };
  window.ready = parts.length || 1;
} catch (e) { window.failed = String(e); }
</script>`;

/** Photograph a GLB whole and exploded. Returns the picture paths. */
export async function photograph(glb, dir) {
  const threeDir = path.resolve(path.dirname(createRequire(import.meta.url).resolve("three")), "..");
  const need = createRequire(path.join(process.env.JARVIS_BRIDGE_DIR || path.join(HERE, "..", "jarvis-bridge"), "server.mjs"));
  const { chromium } = (await import(pathToFileURL(need.resolve("playwright")).href)).default;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x").pathname;
    if (url === "/") return res.writeHead(200, { "content-type": "text/html" }).end(PAGE);
    const file = url === "/model.glb" ? glb : path.resolve(threeDir, `.${url.replace(/^\/three/, "")}`);
    if ((file !== glb && !file.startsWith(threeDir)) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": file.endsWith(".js") ? "text/javascript" : "model/gltf-binary" }).end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  let browser;
  try {
    browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }).catch(() => chromium.launch({ channel: "chrome" }));
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction("window.ready || window.failed", null, { timeout: 90_000 });
    const failed = await page.evaluate("window.failed");
    if (failed) throw new Error(`The 3D model wouldn't open: ${failed}`);
    const out = [];
    for (const [name, e] of [["look-whole", 0], ["look-apart", 1]]) {
      await page.evaluate(`window.shot(${e})`);
      out.push(path.join(dir, `${name}.png`));
      await page.screenshot({ path: out.at(-1) });
    }
    return out;
  } finally {
    await browser?.close();
    server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const dir = path.resolve(process.argv[2] ?? "");
  if (!process.argv[2] || !fs.existsSync(path.join(dir, "cad", "project"))) {
    console.error("usage: node look.mjs <machine folder>   (it must hold cad/project)");
    process.exit(2);
  }
  try {
    const built = path.join(dir, "cad", "built.json");
    await runCad([path.join(dir, "cad", "project"), "--built", built, "--minutes", "20"], { cli: cadCli(), minutes: 25 });
    const r = writeGlb(built, dir);
    fs.writeFileSync(path.join(dir, "parts.json"), JSON.stringify(r.parts, null, 2));
    const shots = await photograph(path.join(dir, "model.glb"), dir);
    console.log(`model.glb: ${r.bodies} bodies, ${(r.glb.length / 1048576).toFixed(1)} MB, ${r.parts.overall_mm.join(" x ")} mm\nPictures: ${shots.join("  ")}`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

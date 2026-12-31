// Bundles the proof page and the real worker with esbuild. NOFLIP=1 builds a worker without
// mirror-averaging, to measure what it is worth.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

export async function build(out) {
  fs.mkdirSync(out, { recursive: true });
  const noflip = {
    name: "noflip",
    setup(b) {
      b.onLoad({ filter: /sort[\\/]worker\.ts$/ }, (a) => {
        const src = fs.readFileSync(a.path, "utf8");
        if (!src.includes("[crop, flip]")) throw new Error("noflip: the line it replaces is gone");
        return { contents: src.replace("[crop, flip]", "[crop]"), loader: "ts" };
      });
    },
  };
  const common = {
    bundle: true, format: "esm", target: "es2022", tsconfig: path.join(root, "tsconfig.json"), logLevel: "warning",
    define: { "process.env.NODE_ENV": '"production"' }, banner: { js: "globalThis.process??={env:{}};" },
  };
  await esbuild.build({ ...common, entryPoints: [path.join(here, "page.ts")], outfile: path.join(out, "page.js") });
  await esbuild.build({ ...common, entryPoints: [path.join(root, "src/lib/images-videos/sort/worker.ts")], outfile: path.join(out, "worker.js") });
  await esbuild.build({ ...common, entryPoints: [path.join(root, "src/lib/images-videos/sort/worker.ts")], outfile: path.join(out, "worker-noflip.js"), plugins: [noflip] });
  fs.writeFileSync(path.join(out, "index.html"), '<!doctype html><meta charset="utf-8"><title>sort proof</title><input id="f" type="file" multiple><pre id="log"></pre><script type="module" src="/page.js"></script>');
}

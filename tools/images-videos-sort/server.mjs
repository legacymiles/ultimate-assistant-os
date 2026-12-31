// A tiny static server for the proof page. Every request is written down.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".jpg": "image/jpeg", ".png": "image/png" };

export function serve(built, port = 8797) {
  const log = [];
  const dirs = [["/images-videos/", path.join(root, "public/images-videos")], ["/samples/", path.join(root, "docs/superpowers/specs/images-and-videos/design/photos")], ["/", built]];
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    log.push(`${req.method} ${url}`);
    if (url === "/samples.json") return res.end(JSON.stringify(fs.readdirSync(dirs[1][1])));
    const [prefix, dir] = dirs.find(([p]) => url.startsWith(p));
    const file = path.join(dir, url.slice(prefix.length) || "index.html");
    if (!file.startsWith(dir) || !fs.existsSync(file)) { res.statusCode = 404; return res.end("no"); }
    res.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve({ log, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) }));
  });
}

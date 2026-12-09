// A clean home page that links to a page which never answers.
//
// The crawl opens "/" in a moment, queues "/slow" from its link, and then
// waits on it until the crawl's own time limit stops the whole thing. That is
// the shape worth pinning: pages were LEFT TO OPEN when the time ran out, and
// nothing was wrong with the one page it did see — so a gate that counts only
// failures has nothing to report and would call it a pass.
//
// Its own server rather than ../serve.mjs, because that helper always answers
// and the whole point here is a request that does not.
import { createServer } from "node:http";

import { page } from "../serve.mjs";

const HOME = page('<h1>Home</h1><a href="/slow">Slow</a>');

createServer((req, res) => {
  const at = new URL(req.url, "http://x").pathname;
  if (at === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(HOME);
    return;
  }
  if (at === "/slow") {
    // Held open deliberately: headers sent, body never. The socket stays up,
    // so this is a page still loading rather than a dead connection.
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.write("<!doctype html><html><body>");
    return;
  }
  res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
  res.end("<h1>Not found</h1>");
}).listen(Number(process.env.PORT) || 0, "127.0.0.1", function () {
  console.log(`listening on http://127.0.0.1:${this.address().port}`);
});

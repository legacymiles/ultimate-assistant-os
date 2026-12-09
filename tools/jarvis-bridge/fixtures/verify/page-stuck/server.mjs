import { page, serve } from "../serve.mjs";

// A page that finishes loading and THEN locks its main thread for good.
//
// The loop is started from a timer rather than from the load event on purpose:
// a loop inside the load handler runs before goto() resolves, so it is spent
// inside the navigation budget and the page answers questions normally
// afterwards. Started just after load, it is the real article — the page is
// there, and then nothing it is asked ever comes back.
serve({
  "/": page(
    '<h1>Home</h1><a href="/other">Other</a>'
    + '<script>addEventListener("load", () => setTimeout(() => { for (;;) {} }, 50));<\/script>',
  ),
  "/other": page("<h1>Other</h1>"),
});

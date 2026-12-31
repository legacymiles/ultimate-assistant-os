/* Fills a live page with its pictures and video as the owner's PC finishes them. No redeploy.
 *
 *   <script src="https://bighomieai.com/site-media.js" data-site="my-site" defer></script>
 *   <img   data-media="feed-1" src="/still.jpg" alt="A rooftop dinner at dusk">
 *   <video data-media="hero" poster="/hero.jpg" muted loop playsinline></video>
 *   <div   data-media="card-3"> … what shows until then … </div>      (set as its background)
 *
 * Whatever the page ships with stays until the new file has fully loaded, then it cross-fades. An empty
 * <img> borrows a finished picture from the same site, so there is never a blank box.
 */
(function () {
  var me = document.currentScript, site = me && me.dataset.site;
  if (!site) return;
  var home = new URL(me.src).origin, calm = matchMedia("(prefers-reduced-motion: reduce)").matches, tries = 0, shown = {};

  function fade(el) { if (!calm && el.animate) el.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 500, easing: "ease-out" }); }

  function put(el, m) {
    if (el.dataset.mediaSrc === m.src) return;
    var url = home + m.src;
    if (m.kind === "video") {
      if (el.tagName !== "VIDEO") return;
      el.dataset.mediaSrc = m.src;
      el.muted = true; el.loop = true; el.playsInline = true;
      el.addEventListener("loadeddata", function () { fade(el); }, { once: true });
      el.src = url;
      if (calm) el.controls = true;
      else new IntersectionObserver(function (e) { if (e[0].isIntersecting) el.play().catch(function () { el.controls = true; }); else el.pause(); }).observe(el);
      return;
    }
    var img = new Image();
    img.onload = function () {
      el.dataset.mediaSrc = m.src;
      if (el.tagName === "IMG") { el.removeAttribute("srcset"); el.src = url; }
      else if (el.tagName === "VIDEO") el.poster = url;
      else { el.style.backgroundImage = "url(" + JSON.stringify(url) + ")"; el.style.backgroundSize = "cover"; el.style.backgroundPosition = "center"; }
      fade(el);
    };
    img.src = url; // a file that will not load leaves what was there
  }

  function paint(list) {
    var stills = list.filter(function (m) { return m.kind === "image"; });
    list.forEach(function (m) { shown[m.id] = m; });
    document.querySelectorAll("[data-media]").forEach(function (el, i) {
      var m = shown[el.dataset.media];
      if (m) put(el, m);
      else if (el.tagName === "IMG" && !el.getAttribute("src") && stills.length) put(el, stills[i % stills.length]);
    });
  }

  function ask() {
    fetch(home + "/api/site-media?site=" + encodeURIComponent(site))
      .then(function (r) { if (!r.ok) throw new Error("site-media " + r.status); return r.json(); })
      .then(function (d) {
        tries = 0; paint(d.ready);
        if (d.pending) setTimeout(ask, 60000);
      })
      .catch(function (e) { console.warn(e.message); if (++tries < 4) setTimeout(ask, tries * 20000); });
  }
  // Screens a single-page app draws later get their pictures too.
  function later() { new MutationObserver(function () { paint([]); }).observe(document.body, { childList: true, subtree: true }); }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", later); else later();
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", ask); else ask();
})();

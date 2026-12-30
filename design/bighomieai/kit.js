/* mockup-kit: behaviour for coded mockups and small sites. NO LOOK: it sets state, your CSS decides.
   <script src="kit.js" defer></script>, copied beside the page. Saves writing the same 200 lines each time.

   data-tab="g:name" / data-panel="g:name"     tabs (arrow keys work); aria-selected, hidden
   data-open="id" / data-close                 opens <dialog id>; Esc, backdrop and Back button close it
   data-toggle="id"                            aria-expanded + [data-on] on #id
   data-edit                                   click to edit text in place, Enter keeps, Esc undoes
   data-toast="words" [data-undo="id"]         a message with Undo
   data-remove="id"                            takes #id out with [data-leaving], Undo brings it back
   data-filter="q" + data-items="sel"          type to filter; data-empty="id" shows when nothing matches
   data-command                                Ctrl/Cmd+K focuses it
   data-play                                   a <video> that plays only while seen, never with reduced motion
   data-in                                     gets [data-seen] once, on first sight (style your own entrance)
   data-count="1234"                           rolls to the number once                                       */
(() => {
  const $ = (s, r = document) => [...r.querySelectorAll(s)], id = (x) => document.getElementById(x);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const go = (f) => (document.startViewTransition && !calm ? document.startViewTransition(f) : f());

  const pick = (key) => {
    const g = key.split(":")[0];
    $(`[data-tab^="${g}:"]`).forEach((t) => { const on = t.dataset.tab === key; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; });
    $(`[data-panel^="${g}:"]`).forEach((p) => { p.hidden = p.dataset.panel !== key; });
    document.dispatchEvent(new CustomEvent("kit:tab", { detail: key }));
  };
  const toast = (words, undo) => {
    const box = id("kit-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "kit-toast", role: "status" }));
    box.replaceChildren(words);
    if (undo) box.append(Object.assign(document.createElement("button"), { textContent: "Undo", onclick: () => { undo(); box.removeAttribute("data-on"); } }));
    box.dataset.on = ""; clearTimeout(box.t); box.t = setTimeout(() => box.removeAttribute("data-on"), 6000);
  };
  window.kit = { pick, toast };

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab],[data-open],[data-close],[data-toggle],[data-remove],[data-toast],[data-edit]");
    if (e.target.matches("dialog")) return e.target.close();
    if (!t) return;
    const d = t.dataset;
    if (d.tab) go(() => pick(d.tab));
    if (d.open) id(d.open)?.showModal();
    if ("close" in d) t.closest("dialog")?.close();
    if (d.toggle) { const el = id(d.toggle), on = !el.hasAttribute("data-on"); el.toggleAttribute("data-on", on); t.setAttribute("aria-expanded", on); }
    if (d.remove) {
      const el = id(d.remove); el.dataset.leaving = "";
      const gone = setTimeout(() => { el.hidden = true; }, calm ? 0 : 260);
      toast(d.toast || "Done", () => { clearTimeout(gone); el.hidden = false; delete el.dataset.leaving; });
    } else if (d.toast) toast(d.toast);
    if ("edit" in d && t.contentEditable !== "plaintext-only") {
      const was = t.textContent; t.contentEditable = "plaintext-only"; t.focus(); getSelection().selectAllChildren(t);
      const end = (keep) => { t.contentEditable = "false"; t.onkeydown = t.onblur = null; if (!keep) t.textContent = was; else if (t.textContent !== was) toast("Saved", () => { t.textContent = was; }); };
      t.onkeydown = (k) => { if (k.key === "Enter") { k.preventDefault(); end(true); } if (k.key === "Escape") end(false); };
      t.onblur = () => end(true);
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { const c = $("[data-command]")[0]; if (c) { e.preventDefault(); c.focus(); } }
    const t = e.target.closest?.("[data-tab]");
    if (t && /Arrow(Left|Right|Up|Down)/.test(e.key)) {
      const all = $(`[data-tab^="${t.dataset.tab.split(":")[0]}:"]`).filter((x) => x.offsetParent), n = all.indexOf(t) + (/Right|Down/.test(e.key) ? 1 : -1);
      const next = all[(n + all.length) % all.length]; e.preventDefault(); pick(next.dataset.tab); next.focus();
    }
  });
  document.addEventListener("input", (e) => {
    const f = e.target.dataset; if (!f.items) return;
    const q = e.target.value.trim().toLowerCase(); let n = 0;
    $(f.items).forEach((x) => { const hit = x.textContent.toLowerCase().includes(q); x.hidden = !hit; n += hit; });
    if (f.empty) id(f.empty).hidden = n > 0;
  });
  addEventListener("DOMContentLoaded", () => {
    const see = new IntersectionObserver((list) => list.forEach(({ target: t, isIntersecting: on }) => {
      if (t.matches("video")) { if (on && !calm) t.play().catch(() => { t.controls = true; }); else t.pause(); return; }
      if (!on) return;
      see.unobserve(t); t.dataset.seen = "";
      const to = Number(t.dataset.count); if (!to || calm) return;
      const t0 = performance.now(), step = (now) => { const k = Math.min(1, (now - t0) / 900); t.textContent = Math.round(to * (1 - (1 - k) ** 3)).toLocaleString(); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }), { threshold: 0.25 });
    $("[data-in],[data-count],video[data-play]").forEach((x) => see.observe(x));
  });
})();

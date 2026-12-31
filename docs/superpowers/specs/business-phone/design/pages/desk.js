/* desk.js: small helpers shared by riley, contacts, settings, billing and support. Load after shell.js. */
"use strict";
window.Desk = {
  tel(v) { const d = String(v).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : ""; },
  /* a plain message under one field; empty words clear it. Returns true when the field is fine. */
  say(input, words) {
    let e = input.parentElement.querySelector(":scope > em.err");
    if (!e) { e = document.createElement("em"); e.className = "err"; e.style.fontStyle = "normal"; e.id = "e" + Math.random().toString(36).slice(2, 8); input.after(e); input.setAttribute("aria-describedby", e.id); }
    e.textContent = words || ""; e.hidden = !words; input.toggleAttribute("aria-invalid", !!words); if (words) input.setAttribute("aria-invalid", "true");
    return !words;
  },
  /* the one Mockup view switch at the foot of the page; ?view=name opens a view directly */
  states(list, fn) {
    const box = document.querySelector("[data-states]"), first = new URLSearchParams(location.search).get("view");
    const go = (k) => { [...box.querySelectorAll("button")].forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === k)); fn(k); };
    box.innerHTML = `<span style="align-self:center;margin-right:8px;color:var(--ink-2);font-size:16px">Mockup view</span>` + list.map(([k, n]) => `<button data-v="${k}">${n}</button>`).join("");
    box.style.marginTop = "34px";
    box.onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) { go(b.dataset.v); scrollTo({ top: 0 }); } };
    go(list.some(([k]) => k === first) ? first : list[0][0]);
  },
  mini(kind) {
    const c = { miss: "#ff4d36", riley: "#006a5e" }[kind] || "#6d7550";
    const d = { miss: "M2 10h7l3-5 4 10 3-5h13", text: "M4 3h26v11H14l-5 4v-4H4z" }[kind] || "M1 10h4c2 0 2-7 4-7s2 14 4 14 2-11 4-11 2 8 4 8 2-4 4-4h8";
    return `<svg viewBox="0 0 34 20" aria-hidden="true"><path d="${d}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  },
};

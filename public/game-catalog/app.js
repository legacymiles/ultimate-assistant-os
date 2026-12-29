/* OVERDRIVE CATALOG — search + filter over the Overdrive PS4/PS5 game list.
   Data: games.json ({ meta, rows }), keys shortened at build time.
   No build step, no framework: edit this file directly.                      */

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const nf = new Intl.NumberFormat('en-US');

/* ── state ───────────────────────────────────────────────────────────── */

const SIZE_BANDS = [
  { id: 'xs', label: 'Under 5 GB',  lo: 0,   hi: 5    },
  { id: 's',  label: '5 – 20 GB',   lo: 5,   hi: 20   },
  { id: 'm',  label: '20 – 50 GB',  lo: 20,  hi: 50   },
  { id: 'l',  label: '50 – 100 GB', lo: 50,  hi: 100  },
  { id: 'xl', label: 'Over 100 GB', lo: 100, hi: 1e9  },
];

const SORTS = {
  added:   { label: 'Recently added',  fn: (a, b) => (b.ad || '').localeCompare(a.ad || '') || a.t.localeCompare(b.t) },
  az:      { label: 'Title A → Z',     fn: (a, b) => a.t.localeCompare(b.t) },
  za:      { label: 'Title Z → A',     fn: (a, b) => b.t.localeCompare(a.t) },
  newest:  { label: 'Newest release',  fn: (a, b) => (b.rd || '').localeCompare(a.rd || '') },
  oldest:  { label: 'Oldest release',  fn: (a, b) => (a.rd || '\uffff').localeCompare(b.rd || '\uffff') },
  popular: { label: 'Most recommended',fn: (a, b) => (b.rc || 0) - (a.rc || 0) },
  rated:   { label: 'Best rated',      fn: (a, b) => (b.mc || 0) - (a.mc || 0) },
  big:     { label: 'Largest download',fn: (a, b) => (b.sz || 0) - (a.sz || 0) },
  small:   { label: 'Smallest download',fn:(a, b) => (a.sz || 1e9) - (b.sz || 1e9) },
};

const GROUPS = [
  { key: 'p',  title: 'Platform',  facet: 'platforms', label: v => v.toUpperCase() },
  { key: 'g',  title: 'Genre',     facet: 'genres',    search: true },
  { key: 'sz', title: 'Size',      bands: true },
  { key: 'y',  title: 'Year',      range: true },
  { key: 'r',  title: 'Region',    facet: 'regions' },
  { key: 'f',  title: 'Features',  facet: 'features' },
  { key: 'pv', title: 'Download host', facet: 'providers', search: true },
  { key: 'vr', title: 'VR',        facet: 'vr', label: v => v === 'psvr2' ? 'PS VR2' : 'PS VR' },
  { key: 'x',  title: 'Other',     flags: true },
];

const FLAGS = [
  { id: 'direct', label: 'Direct download',  test: g => !!g.d },
  { id: 'scored', label: 'Has a Metacritic score', test: g => !!g.mc },
  { id: 'art',    label: 'Has cover art',    test: g => !!g.c },
  { id: 'twin',   label: 'Twin releases only', test: g => !!g.tw },
];

const state = {
  q: '',
  sel: { p: new Set(), g: new Set(), r: new Set(), f: new Set(), pv: new Set(), vr: new Set(), sz: new Set(), x: new Set() },
  yearLo: null, yearHi: null,
  sort: 'added',
  view: 'grid',
};

let META = null, ROWS = [], VIEW = [], shown = 0, io = null;
let YMIN = 0, YMAX = 9999;
const PAGE = 120;

/* ── boot ────────────────────────────────────────────────────────────── */

init();

async function init() {
  try {
    const res = await fetch('./games.json');
    if (!res.ok) throw new Error('games.json returned ' + res.status);
    const data = await res.json();
    META = data.meta;
    const expand = buildExpander(META.prefixes);
    ROWS = data.rows.map(r => {
      if (r.c)  r.c  = expand(r.c);
      if (r.h)  r.h  = expand(r.h);
      if (r.cf) r.cf = r.cf.map(expand);
      r._s = [r.t, r.dv || '', r.pb || '', r.i].join(' ').toLowerCase();
      return r;
    });
  } catch (err) {
    fail(err);
    return;
  }

  const years = META.years.map(([y]) => +y);
  YMIN = state.yearLo = Math.min(...years);
  YMAX = state.yearHi = Math.max(...years);

  buildRail();
  buildSort();
  wire();
  readHash();
  apply();
}

function fail(err) {
  $('#stage').innerHTML = `
    <div class="empty">
      <h3>The catalog did not load</h3>
      <p>${esc(err.message)} — games.json has to sit next to this page, and the page has to be opened over http (a dev server), not as a file.</p>
      <button class="btn on" onclick="location.reload()">Try again</button>
    </div>`;
}

function buildExpander(pairs) {
  const map = new Map(pairs);
  return u => {
    const t = u.slice(0, 2);
    return map.has(t) ? map.get(t) + u.slice(2) : u;
  };
}

/* ── rail ────────────────────────────────────────────────────────────── */

const CHECK = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M1.5 5.2 3.9 7.6 8.5 2.4" stroke="#0b0d11" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEV  = '<svg class="chev" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

function buildRail() {
  const rail = $('#groups');
  rail.innerHTML = GROUPS.map(gr => {
    const open = ['p', 'g'].includes(gr.key) ? ' open' : '';
    return `<details class="group"${open} data-key="${gr.key}">
      <summary>${gr.title}<span class="tag" hidden></span>${CHEV}</summary>
      <div class="group-body" data-body="${gr.key}"></div>
    </details>`;
  }).join('');

  for (const gr of GROUPS) {
    const body = $(`[data-body="${gr.key}"]`, rail);

    if (gr.range) { body.innerHTML = rangeHtml(); continue; }

    if (gr.flags) {
      body.innerHTML = FLAGS.map(f => facetHtml('x', f.id, f.label, '')).join('');
      continue;
    }

    if (gr.bands) {
      body.innerHTML = SIZE_BANDS.map(b => {
        const n = ROWS.filter(g => g.sz != null && g.sz >= b.lo && g.sz < b.hi).length;
        return facetHtml('sz', b.id, b.label, n);
      }).join('');
      continue;
    }

    const items = META[gr.facet] || [];
    const lbl = gr.label || (v => v);
    const rows = items.map(([v, n]) => facetHtml(gr.key, v, lbl(v), n)).join('');
    body.innerHTML = gr.search
      ? `<input class="facet-search" type="search" placeholder="Filter ${gr.title.toLowerCase()}…" data-fsearch="${gr.key}" aria-label="Filter ${gr.title}">${rows}`
      : rows;
    if (items.length > 9) body.classList.add('scroll');
  }
}

function facetHtml(key, val, label, n) {
  return `<button class="facet" type="button" aria-pressed="false" data-key="${key}" data-val="${esc(val)}">
    <span class="box">${CHECK}</span>
    <span class="name">${esc(label)}</span>
    ${n === '' ? '' : `<span class="n">${nf.format(n)}</span>`}
  </button>`;
}

function rangeHtml() {
  const years = META.years.map(([y]) => +y);
  const lo = Math.min(...years), hi = Math.max(...years);
  return `<div class="range">
    <div class="vals"><span id="yLoOut">${lo}</span><span id="yHiOut">${hi}</span></div>
    <div class="track">
      <div class="bar"><i id="yBar"></i></div>
      <input type="range" id="yLo" min="${lo}" max="${hi}" value="${lo}" step="1" aria-label="Earliest year">
      <input type="range" id="yHi" min="${lo}" max="${hi}" value="${hi}" step="1" aria-label="Latest year">
    </div>
  </div>`;
}

function buildSort() {
  $('#sort').innerHTML = Object.entries(SORTS)
    .map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  $('#sort').value = state.sort;
}

/* ── wiring ──────────────────────────────────────────────────────────── */

function wire() {
  const box = $('#q');
  let t;
  box.addEventListener('input', () => {
    $('#search').classList.toggle('has-text', box.value.length > 0);
    clearTimeout(t);
    t = setTimeout(() => { state.q = box.value.trim().toLowerCase(); apply(); }, 110);
  });
  $('#clear').addEventListener('click', () => {
    box.value = ''; state.q = '';
    $('#search').classList.remove('has-text');
    box.focus(); apply();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if ($('#drawer').classList.contains('open')) return closeDrawer();
      if ($('#rail').classList.contains('open')) return $('#rail').classList.remove('open');
      if (box.value) { box.value = ''; state.q = ''; $('#search').classList.remove('has-text'); apply(); }
      return;
    }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (!typing && (e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey)))) {
      e.preventDefault(); box.focus(); box.select();
    }
  });

  $('#groups').addEventListener('click', e => {
    const b = e.target.closest('.facet');
    if (!b) return;
    const { key, val } = b.dataset;
    state.sel[key].has(val) ? state.sel[key].delete(val) : state.sel[key].add(val);
    apply();
  });

  $('#groups').addEventListener('input', e => {
    const fs = e.target.dataset.fsearch;
    if (fs) {
      const q = e.target.value.trim().toLowerCase();
      $$(`[data-body="${fs}"] .facet`).forEach(b => {
        b.style.display = !q || b.dataset.val.toLowerCase().includes(q) ? '' : 'none';
      });
      return;
    }
    if (e.target.id === 'yLo' || e.target.id === 'yHi') {
      let lo = +$('#yLo').value, hi = +$('#yHi').value;
      if (lo > hi) { if (e.target.id === 'yLo') hi = lo, $('#yHi').value = hi; else lo = hi, $('#yLo').value = lo; }
      state.yearLo = lo; state.yearHi = hi;
      apply();
    }
  });

  $('#sort').addEventListener('change', e => { state.sort = e.target.value; apply(); });
  $('#reset').addEventListener('click', resetAll);

  $$('[data-view]').forEach(b => b.addEventListener('click', () => {
    state.view = b.dataset.view;
    $$('[data-view]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    apply();
  }));

  $('#railToggle').addEventListener('click', () => $('#rail').classList.toggle('open'));
  $('#scrim').addEventListener('click', () => { closeDrawer(); $('#rail').classList.remove('open'); });
  $('#drawerClose').addEventListener('click', closeDrawer);

  $('#chips').addEventListener('click', e => {
    const b = e.target.closest('[data-drop]');
    if (!b) return;
    const [key, ...rest] = b.dataset.drop.split('|');
    if (key === 'q') { $('#q').value = ''; state.q = ''; $('#search').classList.remove('has-text'); }
    else if (key === 'y') { state.yearLo = YMIN; state.yearHi = YMAX; syncYear(); }
    else state.sel[key].delete(rest.join('|'));
    apply();
  });

  // live tint — the ground takes the colour of whatever you point at
  let tintT;
  $('#stage').addEventListener('pointerover', e => {
    const c = e.target.closest('[data-tint]');
    if (!c) return;
    clearTimeout(tintT);
    tintT = setTimeout(() => document.documentElement.style.setProperty('--tint', c.dataset.tint), 60);
  });

  addEventListener('hashchange', () => { readHash(); apply(); });
}

function syncYear() {
  const lo = $('#yLo'), hi = $('#yHi');
  if (!lo) return;
  lo.value = state.yearLo; hi.value = state.yearHi;
  $('#yLoOut').textContent = state.yearLo;
  $('#yHiOut').textContent = state.yearHi;
  const min = +lo.min, max = +lo.max, span = max - min || 1;
  const bar = $('#yBar');
  bar.style.left  = ((state.yearLo - min) / span * 100) + '%';
  bar.style.right = ((max - state.yearHi) / span * 100) + '%';
}

function resetAll() {
  state.q = '';
  $('#q').value = '';
  $('#search').classList.remove('has-text');
  for (const k in state.sel) state.sel[k].clear();
  state.yearLo = YMIN; state.yearHi = YMAX;
  syncYear();
  apply();
}

/* ── filter + render ─────────────────────────────────────────────────── */

function activeCount() {
  let n = state.q ? 1 : 0;
  for (const k in state.sel) n += state.sel[k].size;
  if (state.yearLo !== YMIN || state.yearHi !== YMAX) n++;
  return n;
}

function matches(g) {
  if (state.q && !g._s.includes(state.q)) return false;

  const s = state.sel;
  if (s.p.size  && !s.p.has(g.p)) return false;
  if (s.r.size  && !s.r.has(g.r)) return false;
  if (s.vr.size && !s.vr.has(g.vr)) return false;
  if (s.g.size  && !(g.g || []).some(v => s.g.has(v))) return false;
  if (s.f.size  && !(g.f || []).some(v => s.f.has(v))) return false;
  if (s.pv.size && !(g.pv || []).some(v => s.pv.has(v))) return false;

  if (s.sz.size) {
    if (g.sz == null) return false;
    const ok = [...s.sz].some(id => {
      const b = SIZE_BANDS.find(x => x.id === id);
      return b && g.sz >= b.lo && g.sz < b.hi;
    });
    if (!ok) return false;
  }

  for (const id of s.x) {
    const f = FLAGS.find(x => x.id === id);
    if (f && !f.test(g)) return false;
  }

  if (state.yearLo !== YMIN || state.yearHi !== YMAX) {
    if (g.y == null) return false;
    if (g.y < state.yearLo || g.y > state.yearHi) return false;
  }

  return true;
}

function apply() {
  syncYear();
  VIEW = ROWS.filter(matches).sort(SORTS[state.sort].fn);
  renderChips();
  renderGroupTags();
  $('#reset').hidden = activeCount() === 0;
  $('#tally').innerHTML = VIEW.length === ROWS.length
    ? `${nf.format(VIEW.length)} <span>titles</span>`
    : `${nf.format(VIEW.length)} <span>of ${nf.format(ROWS.length)} titles</span>`;
  writeHash();
  renderStage();
}

function renderGroupTags() {
  for (const gr of GROUPS) {
    const tag = $(`.group[data-key="${gr.key}"] .tag`);
    if (!tag) continue;
    if (gr.range) {
      const on = state.yearLo !== YMIN || state.yearHi !== YMAX;
      tag.hidden = !on;
      if (on) tag.textContent = `${state.yearLo}–${state.yearHi}`;
      continue;
    }
    const n = state.sel[gr.key]?.size || 0;
    tag.hidden = n === 0;
    tag.textContent = n;
  }
  $$('.facet').forEach(b => {
    b.setAttribute('aria-pressed', String(state.sel[b.dataset.key].has(b.dataset.val)));
  });
}

function labelOf(key, val) {
  if (key === 'p') return val.toUpperCase();
  if (key === 'vr') return val === 'psvr2' ? 'PS VR2' : 'PS VR';
  if (key === 'sz') return SIZE_BANDS.find(b => b.id === val)?.label || val;
  if (key === 'x')  return FLAGS.find(f => f.id === val)?.label || val;
  return val;
}
const GROUP_NAME = Object.fromEntries(GROUPS.map(g => [g.key, g.title]));

function renderChips() {
  const out = [];
  if (state.q) out.push(chip('q', '', 'Search', `“${state.q}”`));
  for (const key of ['p', 'g', 'sz', 'r', 'f', 'pv', 'vr', 'x']) {
    for (const v of state.sel[key]) out.push(chip(key, v, GROUP_NAME[key], labelOf(key, v)));
  }
  if (state.yearLo !== YMIN || state.yearHi !== YMAX) {
    out.push(chip('y', '', 'Year', `${state.yearLo}–${state.yearHi}`));
  }
  $('#chips').innerHTML = out.join('');
}
function chip(key, val, group, label) {
  return `<span class="chip"><b>${esc(group)}</b> ${esc(label)}
    <button type="button" data-drop="${esc(key)}|${esc(val)}" aria-label="Remove ${esc(label)} filter">×</button></span>`;
}

function renderStage() {
  const stage = $('#stage');
  io?.disconnect();
  shown = 0;

  if (!VIEW.length) {
    stage.innerHTML = `<div class="empty">
      <h3>Nothing matches that</h3>
      <p>No title in the catalog fits all of these filters at once. Drop one of the chips above, or start over.</p>
      <button class="btn on" id="emptyReset">Clear all filters</button>
    </div>`;
    $('#emptyReset').addEventListener('click', resetAll);
    return;
  }

  stage.innerHTML = state.view === 'grid'
    ? `<div class="grid" id="list"></div><div class="sentinel" id="sent"></div><div class="more" id="more"></div>`
    : `<table class="table"><thead><tr>
         <th></th><th>Title</th><th class="hide-s">Platform</th><th class="hide-s">Year</th>
         <th class="hide-s">Genre</th><th class="num hide-s">Size</th><th class="num hide-s">Score</th><th class="hide-s">Region</th>
       </tr></thead><tbody id="list"></tbody></table><div class="sentinel" id="sent"></div><div class="more" id="more"></div>`;

  $('#list').addEventListener('click', e => {
    const el = e.target.closest('[data-idx]');
    if (el) openDrawer(VIEW[+el.dataset.idx]);
  });

  more();
  io = new IntersectionObserver(es => { if (es[0].isIntersecting) more(); }, { rootMargin: '900px' });
  io.observe($('#sent'));
}

function more() {
  const list = $('#list');
  if (!list || shown >= VIEW.length) return;
  const slice = VIEW.slice(shown, shown + PAGE);
  const html = slice.map((g, i) => state.view === 'grid' ? cardHtml(g, shown + i) : rowHtml(g, shown + i)).join('');
  list.insertAdjacentHTML('beforeend', html);
  shown += slice.length;
  $('#more').textContent = shown < VIEW.length
    ? `${nf.format(shown)} of ${nf.format(VIEW.length)} — scroll for more`
    : (VIEW.length > PAGE ? `All ${nf.format(VIEW.length)} shown` : '');
  wireArt(list);
}

/* cover art with a fallback chain: art.cover → coverFallbacks → placeholder */
function wireArt(root) {
  $$('img[data-fb]:not([data-wired])', root).forEach(img => {
    img.dataset.wired = '1';
    const chain = JSON.parse(img.dataset.fb || '[]');
    let i = -1;
    img.addEventListener('load',  () => img.classList.add('ok'));
    img.addEventListener('error', () => {
      i++;
      if (i < chain.length) { img.src = chain[i]; return; }
      img.remove();
    });
    if (img.complete && img.naturalWidth) img.classList.add('ok');
  });
}

function cardHtml(g, idx) {
  const tint = g.tn || '#2a2f3a';
  const sub = [g.y || '—', g.sz ? g.sz + ' GB' : null, (g.g || [])[0]].filter(Boolean).join(' · ');
  return `<button class="card" type="button" data-idx="${idx}" data-tint="${esc(tint)}" style="--c:${esc(tint)}">
    <span class="art">
      <span class="noart">${esc(g.t.slice(0, 40))}</span>
      ${g.c ? `<img src="${esc(g.c)}" alt="" loading="lazy" decoding="async" data-fb='${esc(JSON.stringify(g.cf || []))}'>` : ''}
      <span class="plat ${g.p}">${g.p.toUpperCase()}</span>
      ${g.mc ? `<span class="mc">${g.mc}</span>` : ''}
      ${g.vr ? `<span class="vr">${g.vr === 'psvr2' ? 'VR2' : 'VR'}</span>` : ''}
    </span>
    <span class="meta">
      <span class="t">${esc(g.t)}</span>
      <span class="s">${esc(sub)}</span>
    </span>
  </button>`;
}

function rowHtml(g, idx) {
  const tint = g.tn || '#2a2f3a';
  return `<tr data-idx="${idx}" data-tint="${esc(tint)}">
    <td style="width:44px">${g.c ? `<img class="thumb" src="${esc(g.c)}" alt="" loading="lazy" decoding="async" data-fb='${esc(JSON.stringify(g.cf || []))}'>` : '<span class="thumb"></span>'}</td>
    <td class="ti">${esc(g.t)}</td>
    <td class="hide-s" style="color:var(--${g.p})">${g.p.toUpperCase()}</td>
    <td class="hide-s">${g.y || '—'}</td>
    <td class="hide-s">${esc((g.g || []).join(', ') || '—')}</td>
    <td class="num hide-s">${g.sz ? g.sz + ' GB' : '—'}</td>
    <td class="num hide-s">${g.mc || '—'}</td>
    <td class="hide-s">${esc(g.r || '—')}</td>
  </tr>`;
}

/* ── detail drawer ───────────────────────────────────────────────────── */

function openDrawer(g) {
  if (!g) return;
  const d = $('#drawer');
  d.style.setProperty('--c', g.tn || '#2a2f3a');
  document.documentElement.style.setProperty('--tint', g.tn || '#6ee7ff');

  const facts = [
    ['Release',  g.rd || (g.y ? String(g.y) : '—')],
    ['Download', g.sz ? g.sz + ' GB' : 'Unknown'],
    ['Region',   g.r || '—'],
    ['Metacritic', g.mc || '—'],
    ['Recommendations', g.rc ? nf.format(g.rc) : '—'],
    ['Title ID', g.i],
  ];

  $('#drawerBody').innerHTML = `
    <div class="lead">
      <div class="cov">${g.c ? `<img src="${esc(g.c)}" alt="" data-fb='${esc(JSON.stringify(g.cf || []))}'>` : ''}</div>
      <div class="who">
        <h3>${esc(g.t)}</h3>
        <p class="by">${g.dv ? `<b>${esc(g.dv)}</b>` : ''}${g.dv && g.pb && g.pb !== g.dv ? ' · ' : ''}${g.pb && g.pb !== g.dv ? esc(g.pb) : ''}${!g.dv && !g.pb ? 'Studio not recorded' : ''}</p>
      </div>
    </div>

    <div class="pills">
      <span class="pill flat" style="color:var(--${g.p})">${g.p.toUpperCase()}</span>
      ${g.d ? '<span class="pill flat">Direct download</span>' : ''}
      ${g.vr ? `<span class="pill flat">${g.vr === 'psvr2' ? 'PS VR2' : 'PS VR'}</span>` : ''}
      ${g.tw ? '<span class="pill flat">Twin release</span>' : ''}
      ${g.k ? `<span class="pill flat">${esc(g.k)}</span>` : ''}
    </div>

    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(String(v))}</dd></div>`).join('')}</dl>

    ${(g.g || []).length ? `<div class="sect"><h4>Genre — click to filter</h4><div class="pills">
      ${g.g.map(v => `<button class="pill" type="button" data-jump="g|${esc(v)}">${esc(v)}</button>`).join('')}
    </div></div>` : ''}

    ${(g.f || []).length ? `<div class="sect"><h4>Features</h4><div class="pills">
      ${g.f.map(v => `<button class="pill" type="button" data-jump="f|${esc(v)}">${esc(v)}</button>`).join('')}
    </div></div>` : ''}

    ${(g.pv || []).length ? `<div class="sect"><h4>Download hosts — click to filter</h4><div class="pills">
      ${g.pv.map(v => `<button class="pill" type="button" data-jump="pv|${esc(v)}">${esc(v)}</button>`).join('')}
    </div></div>` : ''}

    <div class="sect"><h4>Catalog entry</h4><div class="pills">
      ${g.s ? `<span class="pill flat">source: ${esc(g.s)}</span>` : ''}
      ${g.ad ? `<span class="pill flat">added ${esc(g.ad)}</span>` : ''}
      <button class="pill" type="button" id="copyId">Copy title ID</button>
    </div></div>`;

  $('#drawerHero').innerHTML = g.h
    ? `<img src="${esc(g.h)}" alt="" data-fb='${esc(JSON.stringify(g.c ? [g.c] : []))}'>`
    : (g.c ? `<img src="${esc(g.c)}" alt="" style="filter:blur(26px) saturate(1.4);transform:scale(1.25)">` : '');

  wireArt(d);

  $('#copyId')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(g.i); toast(`Copied ${g.i}`); }
    catch { toast(`Title ID: ${g.i}`); }
  });

  $$('[data-jump]', d).forEach(b => b.addEventListener('click', () => {
    const [key, ...rest] = b.dataset.jump.split('|');
    state.sel[key].add(rest.join('|'));
    closeDrawer();
    scrollTo({ top: 0, behavior: 'smooth' });
    apply();
  }));

  d.classList.add('open');
  $('#scrim').classList.add('open');
  $('#drawerClose').focus();
}

function closeDrawer() {
  $('#drawer').classList.remove('open');
  $('#scrim').classList.remove('open');
}

/* ── toast ───────────────────────────────────────────────────────────── */

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.firstElementChild.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ── shareable state in the URL hash ─────────────────────────────────── */

function writeHash() {
  const p = new URLSearchParams();
  if (state.q) p.set('q', state.q);
  for (const k in state.sel) if (state.sel[k].size) p.set(k, [...state.sel[k]].join('~'));
  if (state.yearLo !== YMIN || state.yearHi !== YMAX) p.set('y', `${state.yearLo}-${state.yearHi}`);
  if (state.sort !== 'added') p.set('s', state.sort);
  if (state.view !== 'grid') p.set('v', state.view);
  const h = p.toString();
  const next = h ? '#' + h : location.pathname + location.search;
  if (h ? location.hash.slice(1) !== h : location.hash) history.replaceState(null, '', next);
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  state.q = (p.get('q') || '').toLowerCase();
  $('#q').value = state.q;
  $('#search').classList.toggle('has-text', !!state.q);
  for (const k in state.sel) {
    state.sel[k] = new Set((p.get(k) || '').split('~').filter(Boolean));
  }
  // a key missing from the hash means "default" — so pasting a link into an open
  // tab lands on exactly what the link says, not on what was on screen before it.
  const y = p.get('y');
  if (y && /^\d{4}-\d{4}$/.test(y)) { state.yearLo = +y.slice(0, 4); state.yearHi = +y.slice(5); }
  else { state.yearLo = YMIN; state.yearHi = YMAX; }

  state.sort = SORTS[p.get('s')] ? p.get('s') : 'added';
  $('#sort').value = state.sort;

  state.view = p.get('v') === 'table' ? 'table' : 'grid';
  $$('[data-view]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.view === state.view)));
}

/* ── util ────────────────────────────────────────────────────────────── */

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

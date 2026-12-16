/* ---------------------------------------------------------------------------
   Styleprint prototype — the shared shell, the starter style catalogue and the
   swatch painter. Loaded by every screen so the rail, the search bar and the
   account menu are identical everywhere and a click really moves between them.
   --------------------------------------------------------------------------- */

const ICONS = {
  explore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 5.1-5.1 2.2 2.2-5.1z"/></svg>',
  create: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18"/><rect x="3" y="3" width="18" height="18" rx="4"/></svg>',
  mixer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4v7M5 15v5M12 4v3M12 11v9M19 4v11M19 19v1"/><circle cx="5" cy="13" r="2"/><circle cx="12" cy="9" r="2"/><circle cx="19" cy="17" r="2"/></svg>',
  mine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  fav: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.8C19 15.6 12 20 12 20Z"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 4v4h4"/><path d="M12 8v4l3 2"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0L7 9m5-5 5 5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12 5.5 5.5L20 7"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="10" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z"/></svg>',
  branch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2.4"/><circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="12" r="2.4"/><path d="M6 7.4v9.2M8.4 19h3.2A6 6 0 0 0 15.6 13"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2.8 20h18.4Z"/><path d="M12 10v4M12 17.4v.2"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.2"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12m0 0 5-5m-5 5-5-5"/><path d="M4 20h16"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5.5a3.2 3.2 0 0 1 0 6M18 20a6 6 0 0 0-2-4.5"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 5h11l-1.6 3.5L16 12H5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="3"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 7V5h4v2M6 7l1 13h10l1-13"/></svg>',
  wand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 20 11-11"/><path d="M15 4h.01M19 8h.01M20 3l.5 1.5L22 5l-1.5.5L20 7l-.5-1.5L18 5l1.5-.5Z"/><path d="m14 6 4 4"/></svg>',
};

/* The six applications of Styleprint, in rail order. */
const NAV = [
  { href: '01-explore.html', icon: 'explore', label: 'Explore' },
  { href: '02-create.html', icon: 'create', label: 'Create' },
  { href: '06-mixer.html', icon: 'mixer', label: 'Mixer' },
  { href: '07-library.html', icon: 'mine', label: 'Mine' },
  { href: '07-library.html?shelf=favorites', icon: 'fav', label: 'Favorites' },
  { href: '08-history.html', icon: 'history', label: 'History' },
];

/* ---------------------------------------------------------------------------
   The starter library. `look` names the swatch recipe; `traits` is the short
   human read of the spec; `spec` is the structured Styleprint itself, the thing
   that actually travels between a style and a generation.
   --------------------------------------------------------------------------- */

const STYLES = [
  { id: 'off-guard-flash', name: 'Off-Guard Flash', look: 'flash', cat: 'Photography', by: 'Joshua', desc: 'Harsh direct flash, unplanned framing, motion blur and imperfect focus — the photograph nobody posed for.', uses: 18420, fav: true, featured: true, trending: true, traits: ['Harsh direct flash', 'Candid framing', 'Motion blur', 'Imperfect focus', 'Realistic grain'], fans: ['paparazzi', 'street', 'disposable'] },
  { id: 'disposable-camera', name: 'Disposable Camera', look: 'disposable', cat: 'Photography', by: 'marcus', desc: 'Warm expired film, on-camera flash, heavy grain and the vignette of a plastic lens.', uses: 14908, trending: true, traits: ['Expired colour film', 'Plastic lens vignette', 'Date stamp', 'Heavy grain', 'Cyan shadows'], fans: ['mixtape', 'y2k', 'flash'] },
  { id: 'dreamy-portrait', name: 'Dreamy Portrait', look: 'dreamy', cat: 'Portrait', by: 'elena', desc: 'One enormous soft source, lifted blacks and a haze that turns a face into weather.', uses: 11240, traits: ['Huge soft source', 'Lifted blacks', 'Diffusion filter', 'Low contrast', 'Pastel bloom'], fans: ['beauty', 'seductive', 'surreal'] },
  { id: 'street-realism', name: 'Street Realism', look: 'street', cat: 'Photography', by: 'kaito', desc: 'Raw urban documentary — hard midday light, desaturated concrete, nothing arranged.', uses: 9870, traits: ['Hard midday sun', 'Desaturated palette', 'Documentary framing', '35mm reportage', 'Deep focus'], fans: ['paparazzi', 'horror', 'cinematic'] },
  { id: 'editorial-muse', name: 'Editorial Muse', look: 'editorial', cat: 'Fashion', by: 'Joshua', desc: 'Luxury fashion editorial — bone and shadow, one controlled specular, nothing accidental.', uses: 16330, featured: true, staff: true, traits: ['Controlled specular', 'Bone and shadow palette', 'Medium format feel', 'Negative space', 'No grain'], fans: ['campaign', 'luxury', 'beauty'] },
  { id: 'y2k-digital', name: 'Y2K Digital', look: 'y2k', cat: 'Photography', by: 'nia', desc: 'Early-2000s CCD — green cast, flat flash, JPEG mush and a timestamp in the corner.', uses: 13115, trending: true, traits: ['CCD green cast', 'Flat on-camera flash', 'JPEG artefacts', 'Timestamp', 'Low dynamic range'], fans: ['disposable', 'mixtape', 'flash'] },

  { id: 'underground-rap-cover', name: 'Underground Rap Cover', look: 'underground', cat: 'Music', by: 'Joshua', desc: 'Dark, gritty cover art — a red bleed through near-black, dense grain, cinematic menace.', uses: 21760, featured: true, trending: true, traits: ['Red bleed on black', 'Crushed shadows', 'Dense grain', 'Low vantage', 'Smoke and haze'], fans: ['luxury', 'fantasy', 'horror'] },
  { id: 'luxury-rap-editorial', name: 'Luxury Rap Editorial', look: 'luxury', cat: 'Music', by: 'dre', desc: 'Black lacquer and gold specular — expensive, dramatic, high-fashion weight.', uses: 15290, staff: true, traits: ['Gold specular', 'Black lacquer', 'Hard rim light', 'Wide-angle power pose', 'Clean falloff'], fans: ['editorial', 'campaign', 'cinematic'] },
  { id: 'underground-album-art', name: 'Underground Album Art', look: 'experimental', cat: 'Music', by: 'vx', desc: 'Experimental cover work — wrong white balance, two coloured strobes, deliberate mistakes.', uses: 7420, traits: ['Two coloured strobes', 'Wrong white balance', 'Smear and double exposure', 'Off-centre crop', 'Visible artefacts'], fans: ['surreal', 'cyber', 'horror'] },
  { id: 'mixtape-nostalgia', name: 'Mixtape Nostalgia', look: 'mixtape', cat: 'Music', by: 'marcus', desc: 'Photocopied and re-photocopied — magenta drift, paper-white blowouts, ink that moved.', uses: 8960, traits: ['Photocopy contrast', 'Magenta drift', 'Registration slip', 'Paper texture', 'Blown highlights'], fans: ['magazine', 'disposable', 'y2k'] },
  { id: 'cinematic-movie-frame', name: 'Cinematic Movie Frame', look: 'cinematic', cat: 'Film', by: 'elena', desc: 'A still that looks pulled from a feature — teal shadows, amber key, anamorphic falloff.', uses: 19480, featured: true, traits: ['Teal and amber grade', 'Anamorphic falloff', 'Atmospheric depth', 'Filmic composition', 'Fine grain'], fans: ['epic', 'fantasy', 'street'] },
  { id: 'movie-trailer-epic', name: 'Movie Trailer Epic', look: 'epic', cat: 'Film', by: 'kaito', desc: 'Enormous cold scale with one hot rim — the shot the trailer ends on.', uses: 10340, traits: ['Vast scale', 'Cold wide palette', 'Single hot rim', 'Volumetric haze', 'Low horizon'], fans: ['cinematic', 'fantasy', 'cyber'] },

  { id: 'surreal-dreams', name: 'Surreal Dreams', look: 'surreal', cat: 'Experimental', by: 'nia', desc: 'Impossible palettes and floating light — composition that obeys dream logic, not optics.', uses: 12070, trending: true, traits: ['Impossible palette', 'Floating light sources', 'Soft impossible edges', 'Dream logic scale', 'Weightlessness'], fans: ['fantasy', 'dreamy', 'experimental'] },
  { id: 'dark-fantasy', name: 'Dark Fantasy', look: 'fantasy', cat: 'Experimental', by: 'vx', desc: 'Candle warmth swallowed by cold depth — atmosphere doing the work light usually does.', uses: 11860, staff: true, traits: ['Candle key', 'Cold depth', 'Volumetric haze', 'Heavy chiaroscuro', 'Painterly texture'], fans: ['epic', 'horror', 'cinematic'] },
  { id: 'cyberpunk-noir', name: 'Cyberpunk Noir', look: 'cyber', cat: 'Experimental', by: 'Joshua', desc: 'Teal and magenta neon blooming into wet black — every surface returning somebody else’s light.', uses: 17650, featured: true, trending: true, traits: ['Neon bloom', 'Wet reflective black', 'Complementary neon pair', 'Rain atmosphere', 'Hard rim separation'], fans: ['epic', 'experimental', 'horror'] },
  { id: 'analog-horror', name: 'Analog Horror', look: 'horror', cat: 'Experimental', by: 'marcus', desc: 'Dead VHS green, a tracking tear across the frame, highlights blown to nothing.', uses: 9210, traits: ['VHS green cast', 'Tracking tear', 'Blown highlights', 'Tape noise', 'Interlace comb'], fans: ['street', 'fantasy', 'experimental'] },
  { id: 'vintage-magazine', name: 'Vintage Magazine', look: 'magazine', cat: 'Experimental', by: 'elena', desc: 'Halftone ink on warm stock with the registration slightly out — print, not pixels.', uses: 6890, traits: ['Halftone dot', 'Warm newsprint stock', 'Registration drift', 'Limited ink gamut', 'Editorial crop'], fans: ['mixtape', 'editorial', 'campaign'] },
  { id: 'experimental-flash', name: 'Experimental Flash', look: 'experimental', cat: 'Experimental', by: 'kaito', desc: 'Lighting used wrong on purpose — gelled strobes, long drags, happy accidents kept in.', uses: 5640, traits: ['Gelled strobes', 'Shutter drag', 'Double exposure', 'Deliberate flare', 'Kept accidents'], fans: ['cyber', 'surreal', 'flash'] },

  { id: 'seductive-editorial', name: 'Seductive Editorial', look: 'seductive', cat: 'Fashion', by: 'nia', desc: 'Low warm key on silk — sophisticated and glamorous, suggestion over statement.', uses: 14420, traits: ['Low warm key', 'Silk specular', 'Deep shadow', '85mm compression', 'Shallow focus'], fans: ['beauty', 'dreamy', 'editorial'] },
  { id: 'high-fashion-campaign', name: 'High Fashion Campaign', look: 'campaign', cat: 'Fashion', by: 'dre', desc: 'Flat white cyclorama, graphic colour, zero atmosphere — the billboard, not the story.', uses: 12980, staff: true, traits: ['Flat white cyc', 'Graphic colour block', 'No atmosphere', 'Centred symmetry', 'Clean key'], fans: ['editorial', 'magazine', 'luxury'] },
  { id: 'celebrity-paparazzi', name: 'Celebrity Paparazzi', look: 'paparazzi', cat: 'Photography', by: 'Joshua', desc: 'Night street, blown flash, tilted frame, long lens from too far away.', uses: 20110, featured: true, trending: true, traits: ['Blown night flash', 'Tilted horizon', 'Long-lens compression', 'Subject mid-step', 'Hard vignette'], fans: ['flash', 'street', 'y2k'] },
  { id: 'cinematic-beauty', name: 'Cinematic Beauty', look: 'beauty', cat: 'Portrait', by: 'elena', desc: 'One big soft source and glass skin — dramatic beauty with every falloff controlled.', uses: 13740, traits: ['Single large source', 'Glass skin render', 'Controlled falloff', 'Catchlight discipline', 'Near-zero grain'], fans: ['dreamy', 'seductive', 'editorial'] },
];

const byId = (id) => STYLES.find((s) => s.id === id);

/* The subject layer.
   A swatch has to read as a PHOTOGRAPH in its style, not as a gradient with a
   blob on it — otherwise the wall is 22 identical tiles and you cannot tell
   one aesthetic from another. So there are two subjects, assigned per look:
   a cropped bust for the portrait-ish styles, and a figure in a doorway of
   light for the environmental ones. The style's own recipe (styleprint.css)
   then does the rest — light, grade, grain, blur. */

const SCENE_LOOKS = ['cinematic', 'epic', 'cyber', 'fantasy', 'surreal', 'horror', 'magazine', 'street', 'underground', 'mix'];

function figure(seed = 0, kind = 'bust') {
  const lean = ((seed % 5) - 2) * 1.2;
  const off = 50 + ((seed % 7) - 3) * 2.4;

  if (kind === 'scene') {
    const doorW = 16 + (seed % 4) * 3;
    return `<div class="fig"><svg viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <!-- far wall, horizon, then the light the figure stands in -->
      <rect y="78" width="100" height="47" fill="rgba(0,0,0,0.3)"/>
      <rect y="77.4" width="100" height="0.7" fill="rgba(255,255,255,0.13)"/>
      <rect x="${off - doorW / 2}" y="${34 - (seed % 3) * 4}" width="${doorW}" height="${44 + (seed % 3) * 4}" fill="rgba(255,255,255,0.3)"/>
      <g transform="translate(${off} 0) rotate(${lean} 0 90)" fill="rgba(0,0,0,0.55)">
        <ellipse cx="0" cy="56" rx="4.6" ry="5.4"/>
        <path d="M-7.6 78C-7.6 66-4 60 0 60s7.6 6 7.6 18z"/>
      </g>
      <ellipse cx="${off}" cy="79" rx="14" ry="2.6" fill="rgba(0,0,0,0.35)"/>
    </svg></div>`;
  }

  // A cropped bust: head and shoulders meeting, the frame cutting the chest.
  return `<div class="fig"><svg viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><radialGradient id="k${seed}" cx="${off}%" cy="30%" r="62%">
      <stop offset="0%" stop-color="rgba(255,255,255,0.34)"/><stop offset="100%" stop-color="rgba(255,255,255,0)"/>
    </radialGradient></defs>
    <rect width="100" height="125" fill="url(#k${seed})"/>
    <rect y="96" width="100" height="0.6" fill="rgba(255,255,255,0.08)"/>
    <g transform="translate(${off} 0) rotate(${lean} 0 90)">
      <!-- shoulders first, so the jaw sits over the neckline -->
      <path d="M-42 125C-42 86-24 61 0 61s42 25 42 64z" fill="rgba(0,0,0,0.5)"/>
      <ellipse cx="0" cy="42" rx="15.5" ry="19.5" fill="rgba(0,0,0,0.5)"/>
      <!-- a rim down the lit side, which is what makes it read as a head -->
      <path d="M12.2 31a15.5 19.5 0 0 1 1.8 12" stroke="rgba(255,255,255,0.13)" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    </g>
  </svg></div>`;
}

/** A swatch: the look's recipe, a subject to prove it on, and its grain. */
function swatch(look, { seed = 1, cls = '', style = '' } = {}) {
  const kind = SCENE_LOOKS.includes(look) ? 'scene' : 'bust';
  return `<div class="sw ${cls}" data-look="${look}" ${style ? `style="${style}"` : ''}>${figure(seed, kind)}<div class="grain"></div></div>`;
}

/** A Styleprint tile for a wall. */
function card(s, { wide = false, href = '04-detail.html', fan = true } = {}) {
  const flags = [];
  if (s.featured) flags.push('<span class="flag" data-tone="accent">Featured</span>');
  else if (s.staff) flags.push('<span class="flag" data-tone="accent">Staff pick</span>');
  if (s.trending) flags.push('<span class="flag">Trending</span>');
  flags.push(`<span class="flag flag-right">${(s.uses / 1000).toFixed(1)}k uses</span>`);
  return `<article class="card ${wide ? 'card-wide' : ''} rise">
    <a href="${href}?s=${s.id}" aria-label="Open ${s.name}" style="display:block;position:relative">
      <div class="card-flags">${flags.join('')}</div>
      ${swatch(s.look, { seed: s.name.length })}
      ${fan ? `<div class="fan">${(s.fans || []).map((f, i) => swatch(f, { seed: i + 3 })).join('')}</div>` : ''}
    </a>
    <div class="card-body">
      <div class="card-title">
        <b><a href="${href}?s=${s.id}">${s.name}</a></b>
      </div>
      <p class="card-desc">${s.desc}</p>
      <div class="card-meta">
        <span class="who"><i></i>${s.by}</span>
        <span>·</span><span>${s.cat}</span>
        <button class="fav" type="button" aria-pressed="${s.fav ? 'true' : 'false'}" style="margin-left:auto">
          ${ICONS.fav}<span>${s.fav ? 'Favorited' : 'Favorite'}</span>
        </button>
      </div>
    </div>
  </article>`;
}

/** The rail, the phone tab bar and the top bar — identical on every screen. */
function shell(active, { title = 'Styleprint', search = 'Search styles, creators, looks…' } = {}) {
  const items = (phone) => NAV.map((n) => `<a class="rail-item" href="${n.href}" ${n.label === active ? 'aria-current="page"' : ''}>${ICONS[n.icon]}<span>${n.label}</span></a>`).join('');
  document.body.insertAdjacentHTML('afterbegin', `
  <div class="shell">
    <nav class="rail" aria-label="Styleprint">
      <a class="rail-mark" href="01-explore.html" aria-label="Styleprint home">
        <svg width="34" height="34" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="3" y="3" width="26" height="26" rx="8" stroke="oklch(0.80 0.15 75)" stroke-width="1.6"/>
          <path d="M10 22c0-6 2.7-9 6-9s6 3 6 9" stroke="oklch(0.80 0.15 75)" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="16" cy="11" r="2.6" fill="oklch(0.80 0.15 75)"/>
        </svg>
      </a>
      ${items()}
      <div class="rail-spacer"></div>
      <a class="rail-item" href="../../../src/app/apps/image-studio/inspire" title="Inspire — the other Image Studio application">${ICONS.spark}<span>Inspire</span></a>
      <a class="rail-item" href="index.html">${ICONS.info}<span>Screens</span></a>
    </nav>
    <main class="main" id="main"></main>
  </div>
  <nav class="tabbar" aria-label="Styleprint">${items(true)}</nav>`);

  const main = document.getElementById('main');
  main.insertAdjacentHTML('afterbegin', `
    <header class="topbar">
      <a href="index.html" class="serif" style="font-size:25px;letter-spacing:-0.02em">Styleprint</a>
      <span class="tag">Image&nbsp;Studio</span>
      <label class="search">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4" stroke-linecap="round"/></svg>
        <input type="search" placeholder="${search}" aria-label="Search Styleprint" />
      </label>
      <span style="flex:1"></span>
      <a class="btn btn-sm" href="../../../#">${ICONS.chat}<span>3 notices</span></a>
      <div class="avatar" title="Joshua — signed in">J</div>
    </header>`);
  // Move the page's own markup inside <main>, after the bar.
  document.querySelectorAll('body > template[data-page]').forEach((t) => main.append(t.content.cloneNode(true)));
  document.title = `${title} · Styleprint · Image Studio`;
  wire();
}

/** Every control in the prototype that should actually do something. */
function wire() {
  document.querySelectorAll('.fav').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    const on = b.getAttribute('aria-pressed') === 'true';
    b.setAttribute('aria-pressed', String(!on));
    const s = b.querySelector('span');
    if (s) s.textContent = on ? 'Favorite' : 'Favorited';
  }));
  document.querySelectorAll('[data-toggle-group]').forEach((group) => {
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('[aria-pressed]');
      if (!btn || !group.contains(btn)) return;
      group.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      btn.setAttribute('aria-pressed', 'true');
      group.dispatchEvent(new CustomEvent('pick', { detail: btn.dataset.value || btn.textContent.trim() }));
    });
  });
  document.querySelectorAll('.slider').forEach((s) => {
    const paint = () => s.style.setProperty('--pct', `${s.value}%`);
    paint();
    s.addEventListener('input', paint);
  });
  document.querySelectorAll('[data-reveal]').forEach((b) => b.addEventListener('click', () => {
    const t = document.getElementById(b.dataset.reveal);
    if (t) { t.hidden = !t.hidden; b.setAttribute('aria-expanded', String(!t.hidden)); }
  }));
}

const qs = new URLSearchParams(location.search);

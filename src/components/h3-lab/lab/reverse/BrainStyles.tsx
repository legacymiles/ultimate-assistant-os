// Styles for Reverse Engineer's brain (hero, Study, knowledge, recreation,
// card versions). Scoped under .h3l .rb so nothing leaks into the hub.

const CSS = `
.h3l .rb .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.h3l .rb { display: grid; gap: 22px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.h3l .rb > *, .h3l .rb-split > *, .h3l .rb-hero > * { min-width: 0; }
.h3l .rb-glass { background: linear-gradient(180deg, rgba(23,26,31,.82), rgba(15,17,21,.9)); border: 1px solid var(--line); border-radius: 14px; backdrop-filter: blur(10px); box-shadow: 0 1px 0 rgba(255,255,255,.03) inset, 0 24px 60px -30px rgba(0,0,0,.6); }

/* hero */
.h3l .rb-hero { display: grid; gap: 28px; grid-template-columns: minmax(0, 1fr); align-items: center; }
@media (min-width: 1100px) { .h3l .rb-hero { grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr); } }
.h3l .rb-title { font-family: var(--font-h3-serif), Georgia, serif; font-weight: 400; font-size: clamp(40px, 5.4vw, 66px); line-height: .98; letter-spacing: -.02em; margin: 10px 0 0; color: var(--ink); }
.h3l .rb-title em { font-style: normal; color: var(--amber); display: block; }
.h3l .rb-lede { color: var(--ink-2); font-size: 15px; line-height: 1.55; max-width: 560px; margin: 14px 0 18px; }
.h3l .rb-intake { display: flex; gap: 10px; flex-wrap: wrap; }
.h3l .rb-intake input.in { flex: 1 1 260px; height: 56px; font-size: 16px; border-radius: 12px; padding: 0 16px; }
.h3l .rb-intake button.btn.primary { height: 56px; padding: 0 26px; border-radius: 12px; font-size: 15px; font-weight: 600; }
.h3l .rb-drop { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 10px; border: 1px dashed var(--line-2); border-radius: 12px; padding: 14px; text-align: center; color: var(--ink-3); cursor: pointer; font-size: 13px; transition: border-color .2s var(--ease), background .2s var(--ease); }
.h3l .rb-drop:hover, .h3l .rb-drop[data-over="true"] { border-color: var(--amber-line); background: var(--amber-dim); color: var(--ink-2); }
.h3l .rb-drop:focus-visible { outline: 2px solid var(--amber); outline-offset: 2px; }
.h3l .rb-drop b { color: var(--ink); }
.h3l .rb-progress { height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; margin-top: 10px; }
.h3l .rb-progress i { display: block; height: 100%; width: 40%; background: linear-gradient(90deg, var(--amber), var(--bad)); animation: rb-indet 1.4s var(--ease) infinite; }
@keyframes rb-indet { from { transform: translateX(-100%); } to { transform: translateX(260%); } }

/* pipeline (animated beam) */
.h3l .rb-pipe { position: relative; height: 250px; padding: 0; overflow: hidden; }
.h3l .rb-pipe svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.h3l .rb-pipe .track { stroke: var(--line-2); stroke-width: 1.5; fill: none; }
.h3l .rb-pipe .beam { stroke: url(#rb-grad); stroke-width: 2.5; fill: none; stroke-linecap: round; stroke-dasharray: 14 186; animation: rb-flow 2.6s linear infinite; }
@keyframes rb-flow { from { stroke-dashoffset: 200; } to { stroke-dashoffset: 0; } }
.h3l .rb-node { position: absolute; width: 132px; padding: 10px 12px; border: 1px solid var(--line-2); border-radius: 11px; background: rgba(18,20,24,.92); text-align: center; font-size: 13px; color: var(--ink); }
.h3l .rb-node span { display: block; font-family: var(--font-h3-mono), monospace; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-4); margin-bottom: 3px; }
.h3l .rb-node b { font-weight: 600; }
.h3l .rb-node.hub { border-color: var(--amber-line); box-shadow: 0 0 0 4px var(--amber-dim); left: 50%; top: 50%; transform: translate(-50%, -50%); }
.h3l .rb-node.l { left: 14px; } .h3l .rb-node.r { right: 14px; }
.h3l .rb-node.t { top: 32px; } .h3l .rb-node.b { bottom: 32px; }

/* split */
.h3l .rb-split { display: grid; gap: 18px; grid-template-columns: minmax(0, 1fr); align-items: start; }
@media (min-width: 1100px) { .h3l .rb-split { grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr); } }
.h3l .rb-kv { display: grid; grid-template-columns: 118px minmax(0, 1fr); gap: 9px 16px; font-size: 13.5px; margin: 0; }
.h3l .rb-kv > dt { font-family: var(--font-h3-mono), monospace; font-size: 10.5px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-4); padding-top: 3px; }
.h3l .rb-kv > dd { margin: 0; color: var(--ink-2); min-width: 0; }
.h3l .rb-kv ol { margin: 0; padding-left: 18px; }
.h3l .rb-kv li { margin: 3px 0; }
.h3l .rb-missing { color: var(--bad); }
.h3l .rb-rows { display: grid; }
.h3l .rb-rows > div { display: grid; grid-template-columns: 104px minmax(0, 1fr) auto; gap: 12px; align-items: start; padding: 11px 0; border-top: 1px solid var(--line); font-size: 13px; }
.h3l .rb-rows > div:first-child { border-top: 0; }
.h3l .rb-rows b { color: var(--ink); font-weight: 500; }
.h3l .rb-rows.k > div { grid-template-columns: 112px minmax(0, 1fr); }
.h3l .rb-rows .rb-conf { justify-content: flex-start; margin-top: 6px; align-items: center; }
.h3l .rb-sub { display: block; color: var(--ink-3); font-size: 12px; margin-top: 2px; }
.h3l .rb-trust { display: flex; height: 10px; border-radius: 5px; overflow: hidden; background: var(--line); }
.h3l .rb-trust i { display: block; height: 100%; }
.h3l .rb-legend { display: flex; flex-wrap: wrap; gap: 14px; font-family: var(--font-h3-mono), monospace; font-size: 11px; margin: 7px 0 12px; }
.h3l .rb-types { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.h3l .rb-types button { all: unset; cursor: pointer; font-family: var(--font-h3-mono), monospace; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; padding: 5px 9px; border-radius: 6px; border: 1px solid var(--line-2); color: var(--ink-2); }
.h3l .rb-types button[aria-pressed="true"] { border-color: var(--amber-line); background: var(--amber-dim); color: var(--ink); }
.h3l .rb-types button:focus-visible { outline: 2px solid var(--amber); outline-offset: 1px; }
.h3l .rb-conf { display: inline-flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }

/* recreation — the side by side */
.h3l .rb-rec-head { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
.h3l .rb-rec-head .field { min-width: 150px; }
.h3l .rb-vs { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); margin-top: 16px; }
@media (min-width: 900px) { .h3l .rb-vs { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
.h3l .rb-screen { position: relative; border-radius: 12px; overflow: hidden; background: #000; border: 1px solid var(--line-2); aspect-ratio: 16 / 9; display: grid; place-items: center; }
.h3l .rb-screen video { width: 100%; height: 100%; object-fit: contain; background: #000; display: block; }
.h3l .rb-screen .rb-label { position: absolute; left: 10px; top: 10px; z-index: 1; font-family: var(--font-h3-mono), monospace; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; padding: 4px 9px; border-radius: 6px; background: rgba(0,0,0,.65); color: var(--ink); }
.h3l .rb-screen .rb-label.amber { color: #14110a; background: var(--amber); }
.h3l .rb-screen .rb-wait { color: var(--ink-3); font-size: 13px; text-align: center; padding: 20px; }
.h3l .rb-attempts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
.h3l .rb-attempts button { all: unset; cursor: pointer; display: grid; gap: 2px; min-width: 92px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--panel-2); font-size: 12px; color: var(--ink-2); }
.h3l .rb-attempts button b { font-size: 18px; font-family: var(--font-h3-serif), Georgia, serif; font-weight: 400; color: var(--ink); }
.h3l .rb-attempts button[aria-pressed="true"] { border-color: var(--amber); box-shadow: 0 0 0 3px var(--amber-dim); }
.h3l .rb-attempts button[data-win="true"] b { color: var(--good); }
.h3l .rb-attempts button:focus-visible { outline: 2px solid var(--amber); outline-offset: 2px; }
.h3l .rb-detail { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); margin-top: 16px; }
@media (min-width: 900px) { .h3l .rb-detail { grid-template-columns: minmax(0, 1.1fr) minmax(0, .9fr); } }
.h3l .rb-prompt { font-family: var(--font-h3-mono), monospace; font-size: 12.5px; line-height: 1.6; color: var(--ink); white-space: pre-wrap; background: var(--bg-grain); border: 1px solid var(--line); border-radius: 10px; padding: 14px; max-height: 340px; overflow: auto; }
.h3l .rb-skill { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--amber-line); background: var(--amber-dim); }
.h3l .rb-skill b { color: var(--ink); font-size: 15px; }
.h3l .rb-skill-text { font-family: var(--font-h3-mono), monospace; font-size: 11.5px; line-height: 1.55; white-space: pre-wrap; color: var(--ink-2); background: var(--bg-grain); border: 1px solid var(--line); border-radius: 10px; padding: 12px; max-height: 320px; overflow: auto; margin-top: 8px; }
.h3l .rb-aspects { display: grid; gap: 7px; }
.h3l .rb-aspects > div { display: grid; grid-template-columns: 150px 1fr 34px; gap: 10px; align-items: center; font-size: 12.5px; }
.h3l .rb-aspects .meter { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
.h3l .rb-aspects .meter i { display: block; height: 100%; border-radius: 3px; }
.h3l .rb-state { display: flex; align-items: center; gap: 10px; font-size: 13.5px; color: var(--ink-2); }
.h3l .rb-pulse { width: 9px; height: 9px; border-radius: 50%; background: var(--amber); box-shadow: 0 0 0 0 var(--amber-line); animation: rb-pulse 1.8s ease-out infinite; flex: none; }
@keyframes rb-pulse { 0% { box-shadow: 0 0 0 0 rgba(242,169,59,.5); } 100% { box-shadow: 0 0 0 10px rgba(242,169,59,0); } }
.h3l .rb-divider { display: flex; align-items: center; gap: 14px; margin-top: 8px; }
.h3l .rb-divider::after { content: ""; flex: 1; height: 1px; background: var(--line); }

@media (prefers-reduced-motion: reduce) {
  .h3l .rb-pipe .beam, .h3l .rb-progress i, .h3l .rb-pulse { animation: none; }
  .h3l .rb-pipe .beam { stroke-dasharray: none; opacity: .5; }
}
`;

export function BrainStyles() {
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />;
}

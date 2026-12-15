// May this visitor see the warriors? Asked once per page. They were shaped by
// Hunyuan3D-2, whose licence excludes the EU, the UK and South Korea
// (src/lib/gods-army/territory.ts). An answer that can't be read counts as no.
//
// Its own small module so the menus can ask the moment the game opens: every
// fighter's model waits on this answer, and asked only when a match started,
// a slow first request left the arena with nameplates and no bodies.

let allowed: Promise<boolean> | null = null;

export function warriorsAllowed(): Promise<boolean> {
  // Never wait forever: after 12 s the older models stand in, and the next
  // fighter to load asks again.
  allowed ??= new Promise<boolean>((done) => {
    const stop = new AbortController();
    const timer = setTimeout(() => {
      stop.abort();
      allowed = null;
      done(false);
    }, 12000);
    fetch("/api/gods-army/region", { cache: "no-store", signal: stop.signal })
      .then((r) => (r.ok ? r.json() : { warriors: false }))
      .then((j: { warriors?: unknown }) => done(j.warriors === true))
      .catch(() => done(false))
      .finally(() => clearTimeout(timer));
  });
  return allowed;
}

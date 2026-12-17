# God's Army — notes for whoever works on this code

- The game is a Next.js 15 app deployed to Cloudflare Workers with OpenNext (`npm run deploy`).
- The rules live in `src/lib/gods-army/` with tests (`npm test`); the 3D arena is Babylon.js in
  `src/components/gods-army/babylon/`.
- `docs/original-brief.md` is the client's brief, word for word. `docs/build-record.md` lists every
  feature and what must keep working; update it with any change.
- It was built and play-tested in the studio's hub and exported here
  (`tools/client-export/gods-army/export.mjs` in the hub). Until the client takes over, make game
  changes in the hub and re-export, so the two never drift.

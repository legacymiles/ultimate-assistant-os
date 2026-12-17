# God's Army — Son of the Highest

A third-person arena shooter where your team sees angels and the other team sees demons.
Thirteen fighters, each built from its own poster art, seven maps, eight modes, bots that fight
back, and online rooms with chat.

**Play:** https://gods-army.playgods.workers.dev

## Run it on your computer

```bash
npm install
cp .env.example .env.local   # fill in your Supabase project (optional: the game runs without it)
npm run dev                  # http://localhost:3000
```

With no keys the whole game still runs: you play as a guest and progress stays on that device.
Supabase adds sign-in with Google, saved progress across devices, the owner dashboard and online
rooms.

## Put it online (Cloudflare Workers)

```bash
npx wrangler login
npm run deploy
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put GODS_ARMY_OWNER_EMAILS
```

Change `GODS_ARMY_SITE_URL` in `wrangler.jsonc` to your own address. In Supabase, add that
address under Authentication → URL Configuration → Redirect URLs (`https://your-domain/**`).

## What's where

| Path | What |
|---|---|
| `src/app/page.tsx` | The game page |
| `src/components/gods-army/` | Screens, HUD and the Babylon.js arena (`babylon/`) |
| `src/lib/gods-army/` | Rules: roster, weapons, maps, modes, bots, economy (with tests) |
| `src/app/api/gods-army/` | Accounts, invites, owner dashboard |
| `public/game-studio/assets/` | Fighters, maps, props, sky |
| `docs/original-brief.md` | Willie's original brief, word for word |
| `docs/build-record.md` | Everything the game does, and what must keep working |

`npm test` runs the rules tests. `npm run typecheck` checks the types.

## Credits

Fighter bodies made with Hunyuan3D-2 (see `public/game-studio/assets/fighters/*/NOTICE-hunyuan3d.txt`
for its licence terms), animations from Mixamo, props and stand-ins from Quaternius (CC0 / CC-BY).

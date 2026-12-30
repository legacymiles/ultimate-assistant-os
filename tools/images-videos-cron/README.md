# images-videos-cron

Wakes hourly and asks the app to do the night round (`/api/images-videos/caretaker/tick`)
until it answers `{done:true}`. All logic is in the app. Not deployed yet.

To deploy (owner):
1. Set `IMAGES_VIDEOS_TICK_TOKEN` (any long random string) on the site Worker.
2. `cd tools/images-videos-cron && npx wrangler secret put IMAGES_VIDEOS_TICK_TOKEN` (same value).
3. `npx wrangler deploy`.

Test: `npx vitest run src/lib/images-videos/caretaker/cron.test.ts`

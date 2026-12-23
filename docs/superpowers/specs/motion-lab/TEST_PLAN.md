# Motion Lab — Test plan

> The app is tested RUNNING, in a real browser, at 390 px and 1440 px. Journeys are
> `tests/journeys/*.journey.mjs` run by `journeys.mjs`; every journey declares the feature ids it
> `covers`. The click-audit crawls every page and clicks every control. Tests are never weakened,
> skipped or deleted to make a run green.

Run:
```
node ~/.claude/tools/dev-team/journeys.mjs {{APP_URL}} tests/journeys
node ~/.claude/tools/dev-team/click-audit.mjs {{APP_URL}} --sitemap {{docs}}/sitemap.json --setup tests/journeys/_login.journey.mjs
```

| Journey file | Flow (USER_FLOWS) | Covers | Happy path | Unhappy path checked |
|---|---|---|---|---|
| {{signup.journey.mjs}} | {{Sign up → first success}} | {{F1, F2}} | {{…}} | {{duplicate email shows an inline error}} |

Must be covered when the app has it: page loads · navigation · every form (valid + invalid) ·
sign up · log in · log out · a second user cannot see the first user's data · create/read/update/delete
· data survives a reload · search + filter · upload/download · each integration (or its demo-mode
message) · permissions (role cannot reach admin) · error state (server error shows a message + retry)
· phone layout.

## Last run
{{date · journeys N/N · click-audit 0 fail}}

# Artist Persona Studio — design directions

Three rendered directions for the upgrade of Artist Voice Studio
(Jarvis → Audio Studio → Studio → Artist Voice Studio).

All three keep the existing dark premium glass language and show the same
primary flow: **search artist → load or build persona → idea or lyrics →
complete song**.

| File | Direction | Best for |
| --- | --- | --- |
| `option-a-console.html` / `.png` | **Console** — centered search hero, persona dossier, library rail, song dock | The clearest version of the requested flow; recommended |
| `option-b-desk.html` / `.png` | **A&R Desk** — three-pane dense workstation: library, dossier, session | Working on many artists and songs at once |
| `option-c-stage.html` / `.png` | **Stage** — full-bleed artist portrait, cinematic type, glass overlays | The most striking look; less dense for library work |

Artist portraits in these mockups are public Deezer artwork, used only as
mockup material.

**Chosen: Option C — Stage.** It is now implemented in
`src/components/music-creator/persona/` and mounted by the existing
`artist-voice` tool. A and B are kept as the design record.

## What is already real behind the mockups

- `src/lib/music-creator/persona.ts` — persona shapes, library matching
  (`2Pac` = `Tupac`), prompt, sanitising, model auto-selection and fallbacks,
  persona → YuE2 style line, ad-lib scripts. 17 tests in `persona.test.ts`.
- `src/lib/music-creator/catalogue.ts` — Deezer portrait/top tracks + iTunes
  genre lookup, and the CORS-safe preview fetch.
- `POST /api/music-creator/persona` — streamed persona build with stage events
  (catalogue → research → profile → models), honest catalogue-only fallback.
- `POST /api/music-creator/song` — streamed song plan (verses, chorus, ad-libs,
  style line) from a selected persona.
- `POST /api/music-creator/master` — ffmpeg loudnorm master into the library.
- Personas persist in the synced `music-creator.personas` store.

The UI in these mockups is the part still to build once a direction is picked.

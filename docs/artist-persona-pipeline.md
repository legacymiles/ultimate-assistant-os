# Artist Persona Studio — research, voice and performance pipeline

This is the intelligence layer behind **Jarvis → Audio Studio → Studio → Artist Persona
Studio**. It extends the existing Music Creator; it is not a separate app. The Stage UI is
the front door, and the Persona Lab (`src/components/music-creator/persona/PersonaLab.tsx`)
is where the deep work happens.

## The pipeline

```
SEARCH ARTIST
  └─ catalogue + public sources + web search
      └─ research agent → evidence dossier (findings, citations, ad-libs, delivery)
          └─ persona compiler → voice / writing / production identity
              └─ quick voice (AuK, reference-conditioned) OR Studio voice (Fish trained)
                  ├─ reference collection (multiple Deezer previews)
                  ├─ GPU vocal isolation (AuK/Demucs separation) when awake
                  ├─ ffmpeg trim / mono / loudnorm / spectral + level measurement
                  ├─ persistent Fish Audio voice model
                  ├─ ASR-assisted pronunciation check (optional, paid)
                  └─ quality report (state, samples, tests, level, brightness, pacing)
                      └─ ad-lib library (audio + category + placement + frequency)
                          └─ performance plan (words, emphasis, pauses, stretches, modes,
                              breaths, harmonies, doubles, ad-lib cues)
                              └─ song: YuE2 sung lead + timed spoken ad-libs + mix + master
                                  └─ saved persona memory: model id, samples, tests, dossier,
                                      ad-libs, delivery profile, settings
```

## Modules

| System | Code |
| --- | --- |
| Artist Research Agent | `src/lib/music-creator/research.ts`, `researchWeb.ts`, `src/app/api/music-creator/research` |
| Audio Reference Collection | `src/lib/music-creator/catalogue.ts`, `researchWeb.ts` |
| Vocal Isolation & Processing | `src/lib/music-creator/vocalAudio.ts` |
| Voice Cloning & Training | `src/lib/music-creator/fish.ts`, `voiceTraining.ts`, `src/app/api/music-creator/voice/*` |
| Ad-Lib Research & Library | `src/lib/music-creator/adlibs.ts`, `src/app/api/music-creator/voice/adlibs` |
| Vocal Delivery Intelligence | `src/lib/music-creator/performance.ts` |
| Songwriting Intelligence | `src/lib/music-creator/song.ts` |
| Full Song Generation | `src/components/music-creator/persona/PersonaSession.tsx` + existing YuE2/AuK/ffmpeg |
| Persona Storage & Management | `src/lib/music-creator/persona.ts`, `store.ts`, `library.ts`, `src/app/api/music-creator/persona-asset` |

## Providers, and what each can actually do

| Job | Provider | Reality |
| --- | --- | --- |
| Song (sung lead, arrangement) | **YuE2** on the music GPU | Cannot clone a singer. The persona steers it through the style line. |
| Instant cloned speech | **AuK** on the music GPU | Reference-conditioned, no training; speaks, cannot sing. |
| Persistent trained voice | **Fish Audio** (`POST /model`) | Real trained model; speaks, cannot sing. Fast-train models are usually ready in seconds. |
| Pronunciation ASR | **Fish transcribe-2-pro** | Paid endpoint; off unless `FISH_ASR_ENABLED=1`. |
| Vocal isolation | **AuK/Demucs separation** through the existing music server | Only runs when the GPU is awake; otherwise raw mixes are used and the quality report says so. |
| Mastering | **ffmpeg loudnorm** | Local, no provider. |
| Web research | **Jarvis Search** if `JARVIS_SEARCH_URL` is set, otherwise Bing RSS + Wikipedia + MusicBrainz | The public fallback exists so the feature still works before the central service is configured. |

**The singing clone is not faked.** The interface states that YuE2 performs the sung lead,
while the cloned voice performs spoken ad-libs, previews and tests. A "trained voice model"
means the Fish model exists and passed the tests; an "instant reference" means no training
job was created.

## Persona memory

`ArtistPersona` now carries:

- `research`: summary, findings with evidence URLs, sources and confidence
- `voiceModel`: provider, state, model id, `fish:<id>` checkpoint, samples, tests, checks,
  training log and settings
- `adlibs`: structured library with category, placement, frequency and audio asset path
- `performance`: emotion, vibrato, breathiness, grit, ad-lib frequency, harmony density,
  doubles, runs, phrasing and notes
- the original voice/writing/production profile

Audio assets live in the private `music-creator` bucket under
`personas/<personaId>/{samples,tests,adlibs}/…` and are served owner-only by
`/api/music-creator/persona-asset?path=…`.

## Quality gates

Studio training records:

- provider state `trained`
- one or more prepared samples (isolated when the GPU was available)
- three generated tests: neutral, emotional and rhythmic
- level consistency (LU)
- spectral brightness difference (centroid) against the references
- natural pacing (syllables per second)
- optional ASR word match for pronunciation/intelligibility

These are technical consistency checks, not a biometric identity verdict. The test clips
are playable in the Lab.

## Environment

```
FISH_API_KEY=            # persistent voice models + TTS
FISH_MODEL=s2.1-pro-free
FISH_ASR_ENABLED=0       # optional paid pronunciation check
JARVIS_SEARCH_URL=       # central Jarvis Search service, e.g. https://hub/api/search
JARVIS_SEARCH_KEY=
MUSIC_SERVER_URL / MUSIC_POD_ID / MUSIC_TOKEN   # GPU separation and song rendering
```

## Honest limits

- Fish Audio models are hosted; the account stores the model id/checkpoint, not the weights.
  Embeddings are not exposed by the provider.
- Fish's public API accepts `train_mode=fast`; there is no offline fine-tune here.
- With the GPU asleep, training uses raw catalogue mixes. The warning says exactly that and
  recommends waking the GPU and retraining.
- Pronunciation ASR is paid and therefore disabled by default; the pacing/level/brightness
  checks still run, and the clips are there to audition.
- Ad-lib cues are timed by section position; YuE2 does not report exact section timestamps, so
  the placement is planned, not sample-accurate.

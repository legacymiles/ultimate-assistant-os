---
name: music-video-vfx
description: Cut or re-cut a music video with professional VFX editing - beat map first, transitions designed across both shots, masks and mattes, speed ramps, collage, split screen, type behind people, and a quality check. Use for any music video edit, VFX edit, transition work, "edit these clips to this song", or when changing the VFX editing styles in Music Video Studio.
---

# Music video VFX editing

The owner's standard, kept word for word in `references/owner-library.md`: act as a VFX supervisor, not a filter.
In the plugins app the same library is code: `src/lib/seedance/vfx/library.ts` (every named transition, tied to what is
really built), `techniques.ts` (what each is), `styles.ts` `STYLE_JOINS` (which style uses which),
`tools/studio-bridge/vfx/transitions.py` (the pixels).

## Order of work
1. **Measure the song.** Tempo to 0.01 BPM, bar one, kicks and snares, where drums leave and return, every silence. The
   timeline is built from that. Loudness alone lies: deep bass makes a quiet intro read loud, so weigh drums and top end.
2. **Watch every clip** and write down the best seconds, the way things move, what to avoid.
3. **Lay the cut.** Quiet: a shot every 4 to 8 beats, slow masks, focus, light. Lift: 2 to 4 beats. Build: cuts shorten.
   Silence before a drop: hold one picture still. Drop: a place change, then mix long and short. Never cut on every beat.
4. **Design each transition from the last frames of one shot and the first of the next**: which way each moves, where the
   people are, what is bright. A moon opens a portal; matching poses take a figure match; a pan leaves the way it arrives.
5. **Finish**: one grade for the whole film, grain, a little halation.
6. **Look at it.** A contact sheet every half second and stills of every transition's middle.

## Rules
- Never the same transition twice running, and no more than three times in a song.
- Nothing crosses a face: no ink blot, no flat colour, no solid white shape over a close-up.
- No shaking or flashing on the beat. One knock on the drop is plenty.
- No loose rocks, money, diamonds or stars unless the shot itself has them.
- Every added layer has a shadow, the room's light, motion blur, an entrance and an exit.
- Empty black panels read as a mistake: divide a full picture instead of filling an empty page.
- Pale lettering disappears on white; check the word against the shot behind it.
- Ask of each effect: would the edit be better without it? If yes, take it out.
- If the engine cannot do something, say so and use the nearest real thing. Never claim it was done.

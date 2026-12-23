# Motion Lab — Design system

> The single source of truth for the look (Prompt-to-UI's DESIGN.md pattern). Written FIRST in
> Phase 3, before any screen. Every screen and every component uses only these tokens; a colour or
> size not in this file is a bug. Paste the Tokens section into every screen-writing or screen-edit
> brief. `design/tokens.css` is this file as CSS variables.

## Creative direction
{{2-3 sentences: who it is for, the feeling, the one idea that makes it not-generic. Named reference(s).}}
Theme: {{dark | light | both}} — chosen because {{audience/purpose, not habit}}.
Lead design skill: {{interactive-web-studio | taste-skill | hallmark | …}} · Look floor: house-standard (scale + Obvious Features Law always; glass only where it fits — see house-standard §2c).

## Colour tokens
| Token | Hex / value | Usage |
|---|---|---|
| --bg | {{…}} | page background |
| --surface | {{…}} | cards, sheets |
| --surface-2 | {{…}} | raised / hover |
| --ink | {{…}} | body text (never pure #000 on light, never below 0.58 alpha on glass) |
| --ink-2 | {{…}} | secondary text |
| --line | {{…}} | hairlines |
| --primary | {{…}} | the one action colour |
| --on-primary | {{…}} | text on primary |
| --danger / --ok / --warn | {{…}} | status |

## Typography
| Role | Font | Size (phone / desktop) | Weight | Tracking |
|---|---|---|---|---|
| Display | {{…}} | {{…}} | {{…}} | -0.02em |
| Heading | {{…}} | {{…}} | {{…}} | {{…}} |
| Body | {{…}} | 16-17 / 17-18 | 400 | 0 |
| Label / button | {{…}} | ≥ 15 | 600 | {{…}} |

## Space, radius, depth, motion
- Space scale: {{4 8 12 16 24 32 48 72}} · Radius: {{…}} · Shadow / glass: {{…}}
- Motion: {{durations, easing, what moves and why}} · reduced motion: {{…}}
- Tap targets ≥ 44 px · primary buttons ≥ 52 px tall.

## Components (real, sourced — name the registry item)
| Component | Source | Used on |
|---|---|---|
| {{Button}} | {{shadcn button}} | all |
| {{standout}} | {{@magicui/… · @aceternity/… · 21st.dev …}} | {{page}} |

## Do / don't
- Do: {{…}}
- Don't: {{centred card grid on grey · emoji as icons · Inter at one weight · primary-blue on white · glass with nothing behind it}}

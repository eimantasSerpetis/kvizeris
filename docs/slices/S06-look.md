# S06: Look and polish

## Goal

The game stops looking bland: the R5 palette, large TV type and a bundled Inter font on
both views, a QR code large enough to scan from across the room, a fullscreen toggle on the
TV, and CSS transitions for the states that change. No game logic changes.

## Scope

`src/web/` (CSS, TV view, phone view, shared components), `index.html`, `package.json`
(only `@fontsource/inter` may be added), `tests/` if a helper is added.

## Inputs

- `docs/research/R5-style.md` sections 2, 3, 5 (palette, type sizes, motion, reduced motion).
- `docs/decisions.md`: D002, D004, D031.

## Constraints

- CSS custom properties for the R5 palette: `--ink #0E1B2A`, `--panel #17293D`,
  `--paper #F5F7FA`, `--brand #6C4CE0`, `--accent #35C6E8`, `--correct #2FBF71`,
  `--wrong #E4572E`, `--timer #FFC145`, `--muted #8A9BAE`. Dark background, paper text.
- Font: self-host Inter via the `@fontsource/inter` npm package (OFL 1.1, latin-ext + latin
  subsets imported in CSS). No remote font URL at run time; the built `dist/web` must stay
  free of external URLs. Fallback stack `Inter, system-ui, sans-serif`.
- TV type: question 64-72 px, answer tiles 36-44 px, labels 24-28 px, room code 96 px or
  more, weights 600-800. Contrast at least 7:1 for text on panels.
- QR code at least 320 px wide on the TV lobby (about 2.5x the current size), with white
  quiet zone so it scans from a couch.
- Fullscreen: a button on the TV (`Visas ekranas`, top right) that toggles
  `document.documentElement.requestFullscreen()` / `document.exitFullscreen()`; the `F` key
  does the same; the button is hidden when `document.fullscreenEnabled` is false. Button
  text switches to `Išeiti iš viso ekrano` while fullscreen.
- Motion, all wrapped so `@media (prefers-reduced-motion: reduce)` disables it: answer tile
  hover/press scale, reveal correct tile pop and wrong tiles fade, countdown ring already
  animated, scoreboard rows fade/slide in, podium blocks rise, wrong answer shakes the
  tile briefly, bubble/player chip pops when it lights up.
- Phone: tap targets at least 48 px tall, buttons full width, comfortable spacing, the same
  palette; all states (join form, waiting, answer buttons, result) restyled consistently.
- No new Lithuanian strings other than the two fullscreen labels; keep existing strings
  unchanged. Code and comments English (D004). No innerHTML with player data.
- All existing tests still pass; no protocol or server change in this slice.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. `grep -rE "https?://" dist/web/` shows only the SVG namespace, no font or CDN URL.
3. `ls dist/web/assets` contains the Inter woff2 files.
4. Manual: open the TV view and a phone view; QR is visibly ~2.5x larger, room code is very
   large, `Visas ekranas` toggles fullscreen and `F` does too; the phone and TV both show the
   Inter font; transitions play and disappear with reduced motion enabled.

## OUT OF SCOPE

Sound, timer warning colours (S08), settings, player bubbles (S07), fibbage, question
authoring, image questions, any server or protocol change.

## RETURN

`AGENTS.md` result format with the commands and their output, and file sizes of the font
assets added.

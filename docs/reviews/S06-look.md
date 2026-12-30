# S06 look and polish review

Reviewed the uncommitted S06 change against `docs/slices/S06-look.md`,
`docs/research/R5-style.md` sections 2, 3 and 5, `docs/decisions.md` (D002, D004, D031)
and the files named in the task: `src/web/style.css`, `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `index.html`, `package.json` (`@fontsource/inter`), plus
`src/web/main.ts`, `vite.config.ts`, `node_modules/@fontsource/inter` and `tests/`
(read only, to check the import paths and asset resolution).

I have no shell: I could not run `git status`/`git diff` to confirm the exact file list or
which lines are new, could not run `npm run typecheck`, `npm test`, `npm run build`,
could not run the `grep -rE "https?://" dist/web/` or `ls dist/web/assets` acceptance
checks, and could not do the manual TV/phone run. The contrast ratios below are hand
calculations with the WCAG 2.x relative-luminance formula on the sRGB hex values in
`style.css`; confirm them with a contrast tool before changing tokens.

## What checks out

- **Palette.** All nine R5 tokens are defined exactly once with the exact values
  (`style.css:12-20`: `#0e1b2a`, `#17293d`, `#f5f7fa`, `#6c4ce0`, `#35c6e8`, `#2fbf71`,
  `#e4572e`, `#ffc145`, `#8a9bae`), `color-scheme: dark`, `--ink` background and `--paper`
  text on `html, body` (`:33-40`). Every other colour in the file is an `rgba()` of a
  palette token (`style.css:112-113`, `:219`, `:388`, `:690`, `:781`, `:797`), so no
  off-palette hue crept in.
- **Font.** `@fontsource/inter` is the only added dependency (`package.json:17`), the eight
  subset/weight CSS files are imported at the top of `style.css:1-8` (latin-ext + latin,
  weights 600/700/800), each `@font-face` in those files points at a relative
  `./files/inter-*-normal.woff2` with `font-display: swap`, and the `exports` map in
  `@fontsource/inter@6.0.1` does expose `./latin-ext-600.css` and the rest, so Vite can
  resolve the bare specifiers and rewrite the `url()`s to hashed assets. Stack is
  `Inter, system-ui, sans-serif` (`style.css:39`); every button and input sets
  `font-family: inherit` (`:116`, `:235`, `:647`, `:693`, `:711`, `:787`). No remote font
  URL anywhere in `src/`.
- **TV type.** `question-prompt` 4.5rem (72 px, `:277-282`), `answer-tile` 2.5rem
  (40 px, `:327-339`), `.tv .label` 1.5rem (24 px, `:55-57`), `room-code` 6.5rem
  (104 px, `:158-166`), all weights 700/800 (`font-weight` in the whole file is only
  600, 700 or 800). Room code, counters and player rows are inside the bands.
- **QR.** `.qr` is 38rem outer with 1rem of `--paper` padding leaving a 576 px square
  (`style.css:167-182`), well over the 320 px floor and roughly 3.6x the S04 size; the
  SVG is stretched to the box (`width/height: 100%`) so `scale: 8` in
  `encodeQR(joinUrl, 'svg', { scale: 8, border: 2 })` (`tv.ts:247`) does not limit it.
- **Fullscreen.** Button is created with `Visas ekranas` (`tv.ts:41-45`) and placed last in
  the topbar with `margin-left: auto` (`style.css:108-120`), so it sits top right even when
  `title.hidden` hides the title on non-lobby screens (`tv.ts:207`). `hidden` is set when
  `document.fullscreenEnabled` is false (`tv.ts:45`) and `[hidden] { display: none
  !important }` (`style.css:29-31`) makes it stick. `toggleFullscreen` uses
  `document.documentElement.requestFullscreen()` / `document.exitFullscreen()`
  (`tv.ts:523-535`) inside the click/keydown gesture, the label switches on
  `fullscreenchange` via `document.fullscreenElement` (`tv.ts:519-522`, `:541`), and the `F`
  handler ignores modifier combos and `INPUT`/`TEXTAREA`/`SELECT`/`contenteditable`
  targets (`tv.ts:543-556`). Only the two allowed Lithuanian labels were added.
- **Reduced motion.** Every `transition` and `animation` in the file sits inside
  `@media (prefers-reduced-motion: no-preference)` (`style.css:866-958`); the `@keyframes`
  after it are inert unless referenced. `no-preference` is the equivalent of a
  `reduce` guard. The reveal end states are also written in the base rules
  (`style.css:389-395`), so a reduced-motion TV still shows the same dimming, not a
  re-animated one. The countdown ring stays JS-driven (`tv.ts:446-460`), which matches
  "already animated".
- **Phone targets and layout.** `answer-button` min-height 4.5rem (72 px) and full width
  (`style.css:776-793`), `join-button` and `nickname-input` 3.25rem (52 px) and full width
  (`:685-697`, `:703-716`), `phone`/`join-form`/`phone-game` use `max-width` + `width: 100%`
  with no fixed px widths, so the 320 px case has 224 px of inner width and the 4-char room
  code at 3rem + 0.25em tracking is about 176 px. `[hidden] { display: none !important }`
  fixes the flex-vs-hidden conflict for `.waiting`, `.answer-button` and the score panels.
  No responsive breakage found on the phone path.
- **innerHTML.** The single `innerHTML` is the QR SVG at `tv.ts:247`, built from the
  server's `/api/info` `lanUrl` plus a server-generated room code and the output of the
  `qr` package — no player data, and unchanged from the S03/S04/S05 reviews. Nicknames and
  choices still go through `textContent` (`tv.ts:634`, `tv.ts:688`, `phone.ts:290`,
  `phone.ts:465`).
- **No server or protocol change.** None of the S06 requirements needed one, and the
  files named in the task are all web-side.

## Must-fix

1. **Error messages are ~4.0:1 on the panel, below the slice's 7:1 rule and below WCAG AA.**
   `.error { color: var(--wrong) }` (`src/web/style.css:723-730`) renders inside the phone's
   `.join-form` panel (`style.css:665-674`, text node at `phone.ts:92-96`, `:217`) and, via
   `class="error lobby-error"` (`tv.ts:75-78`, `style.css:247-250`), inside the TV's
   `.players-panel`. `--wrong #e4572e` on `--panel #17293d` is
   `(0.2351 + 0.05) / (0.0211 + 0.05) = 4.01:1`. The text is 1.125rem/600 (18 px, not
   WCAG large text), so this also fails WCAG AA 4.5:1, and the S06 constraint says
   "Contrast at least 7:1 for text on panels". These strings (`Blogas kambario kodas`,
   `Toks slapyvardis jau užimtas`, `Kambarys pilnas`, `Nėra klausimų žaidimui`) are the
   only feedback a host or player gets when something is rejected.
   Small fix: keep `--wrong` as an accent (a 2 px border or a `rgba(228, 87, 46, 0.2)`
   chip background) and set the text to `--paper` (13.8:1 on panel), or use
   `color-mix(in srgb, var(--wrong) 30%, var(--paper))` for the text (≈9.6:1 on panel).

2. **The reveal dimming drops the answer text to ~4.5:1 (wrong) and ~2.9:1 (unanswered).**
   `src/web/style.css:389-395`: `.answer-tile.state-wrong { opacity: 0.5 }` and
   `.answer-tile.state-dimmed { opacity: 0.35 }`, set by `renderReveal` in
   `src/web/tv/tv.ts:319-331`. Because `opacity` composites the whole tile (panel fill and
   paper text) over the ink page, the effective pairs are `#818992` on `#122333` ≈ 4.5:1
   and `#5f6873` on `#112131` ≈ 2.9:1. The tiles are 40 px bold ("large text"), so 2.9:1
   fails even the WCAG AA large-text floor of 3:1, and both are well under the S06 7:1 rule
   and R5's "keep text contrast at 7:1 or better". On a TV from the couch the three
   non-correct answers become unreadable during the 5 s reveal, which defeats the S04
   requirement "wrong picks dimmed" — the point is to show what else was on offer.
   Small fix: dim less (`opacity: 0.7` still measures ≈7.5:1 for paper-on-panel over ink),
   or dim only the tile's background/border/letter badge and keep `.tile-text` at full
   `--paper`. Either way keep the same values in the unguarded base rule so the
   reduced-motion view is unchanged.

3. **`--correct`, `--wrong` and `--muted` used as text on `--panel` are under 7:1.**
   `style.css:431-434` `.reveal-point-score { color: var(--correct) }` → 6.2:1 on panel
   (`#2fbf71` on `#17293d`), which is the points figure of the reveal screen.
   `style.css:508-524` inside the panel-coloured `.scoreboard-row` (`:478-487`):
   `.arrow-up` (`--correct`) 6.2:1, `.arrow-down` (`--wrong`) 4.0:1, `.arrow-flat`
   (`--muted`) 5.2:1. The arrows are `aria-hidden` glyphs but they are still rendered text
   on a panel, and the S06 constraint is written for text on panels. (Same pattern, outside
   the literal rule: ink on `--muted` letter badges `style.css:341-370` is 6.1:1 and
   `--paper` on `--brand` buttons `:226-239`, `:639-653`, `:703-716` is 5.2:1.)
   Small fix: keep the raw tokens for fills, borders and strokes and introduce paper-tinted
   text variants, e.g. `color-mix(in srgb, var(--correct) 60%, var(--paper))` (≈8.4:1 on
   panel) and `color-mix(in srgb, var(--wrong) 30%, var(--paper))` (≈9.6:1); switch the
   flat arrow to `--paper` or a lighter tint.

## Nice-to-have

1. **Scoreboard row names are 32 px, above the 24-28 px band.** `.scoreboard-row`
   (`style.css:478-487`) sets `font-size: 2rem`. Over-size is not a readability defect, but
   the slice lists names and labels at 24-28 px; `.player-row` and `.podium-card` are 28 px
   and `.standings-row` is 24 px, so this one row is the outlier. `1.75rem` puts it in band.

2. **The 400-weight font imports are never used.** `style.css:1` and `:5` import
   `latin-ext-400.css` and `latin-400.css`, but every `font-weight` in the file is 600, 700
   or 800 and no element renders visible text at the inherited 400 default. Vite still
   emits `inter-latin-ext-400-normal.woff2` and `inter-latin-400-normal.woff2` into
   `dist/web/assets`, so two of the eight font assets ship without ever being fetched.
   Dropping those two `@import`s leaves exactly the six 600-800 files the slice asks for.

3. **QR quiet zone is about 3 modules, not the 4 modules of ISO 18004.** `tv.ts:247` passes
   `border: 2` and `.qr` adds 1rem of paper padding (`style.css:168-176`); at 576 px for a
   29-33 module code that is roughly 3 modules of white in total. It is white and will
   scan in practice, so this is only a hardening step: `border: 4` (and trimming the CSS
   padding to ~0.5rem to keep the code the same size) gives the full quiet zone.

4. **The F key stays active when fullscreen is unavailable and on key repeat.**
   `tv.ts:543-556` attaches the handler even when `document.fullscreenEnabled` is false
   (the button is hidden at `:45`), so `F` is still `preventDefault`ed at `:554` for an
   action that silently returns at `:525`. A held `F` also fires repeated keydowns, each
   calling `requestFullscreen()`/`exitFullscreen()`. Two-line fix:
   `if (!document.fullscreenEnabled) return;` at the top of the handler and
   `if (event.repeat) return;` after the key check.

5. **The TV lobby is a fixed 38rem QR and is close to the 1080p limit.** Static arithmetic
   from the CSS: `.qr` 608 px + `.panel` padding 64 + room code 104 + label ≈29 + join URL
   ≈29 + three 16 px gaps ≈ 882 px for the join panel; plus `.tv` padding 32/48, the 52 px
   topbar and the 20 px gap ≈ 1034 px total. That fits a fullscreen 1080p window with ~45 px
   to spare, but overflows a windowed browser on the TV and any 768p/900p mirrored display,
   where the join URL drops below the fold. A clamp such as
   `max-width: min(38rem, 55vh)` (aspect-ratio stays 1:1) keeps the whole lobby on one
   screen. I could not render this, so the numbers are from the CSS alone.

6. **`.join-url` opts out of the Inter stack.** `style.css:184-191` renders the host address
   in `ui-monospace, SFMono-Regular, Consolas, monospace`. Defensible for URL legibility,
   but the slice's font rule is `Inter, system-ui, sans-serif` and this is the one TV string
   that will not render in Inter. Keep it deliberately or drop `font-family`.

7. **"Bubble/player chip pops when it lights up" is only partly covered.** Today
   `.answer-button.chosen` (`style.css:882-884`) and `.reveal-point` (`:946-948`) pop.
   `.player-row` (`style.css:215-224`, appended in `tv.ts:215-228`) and the phone
   `.player-identity` (`style.css:745-751`) appear with no motion. If the lobby rows count
   as the player chip, add a guarded `chip-pop` there; if the motion list meant the answer
   chip only, nothing to do. S07 owns player bubbles proper.

8. **`transition: transform` on four buttons has no matching rule.** `style.css:950-958`
   lists `.start-button`, `.play-again-button`, `.fullscreen-button` and `.join-button`
   with a transform transition, but only `.answer-button` and `.answer-tile` have
   hover/active scale (`:874-880`, `:894-896`). Harmless, just dead CSS. Relatedly,
   `.fullscreen-button:hover` changes `color` (`:122-126`) which is not in its transition
   list, so the colour snaps while the border fades; add `color` or trim the list.

## Could not verify without a shell

- `git status` / `git diff`: the exact changed-file list, that `phone.ts` and `index.html`
  actually changed, which lines are new in S06 (the contrast and size findings above apply
  to the current tree regardless), and that nothing outside the S06 scope was touched.
- `npm run typecheck`, `npm test`, `npm run build` (acceptance items 1, 3): in particular
  that Vite resolves the `@fontsource/inter/*.css` bare specifiers through the package
  `exports` map and emits the six (currently eight) `inter-*.woff2` files into
  `dist/web/assets`, and that the built CSS contains no external URL.
- `grep -rE "https?://" dist/web/` (acceptance item 2). Reading the sources, the only
  URL strings in `src/web` are the SVG namespace constants (`tv.ts:28`, `avatar.ts:3`),
  which the acceptance check allows.
- The manual run (acceptance item 4): that Inter really renders on both views (no fallback
  flash), that the QR scans from a couch at the new size and quiet zone, that `Visas
  ekranas` and `F` toggle fullscreen in the target browser and that the hidden state shows
  when `fullscreenEnabled` is false, that the transitions play and disappear with reduced
  motion on, and the lobby overflow question in nice-to-have 5.
- The contrast ratios in Must-fix 1-3 are hand-computed; no tool confirmed them, and the
  dimmed-tile figures depend on the opaque `--ink` page behind the tile.

# S26: UI pass — timer bar, name overflow, full layout audit

## Goal

Fix the layout problems found in the first play test and sweep every TV and phone screen for
the same class of bug: the round timer becomes a horizontal bar across the screen so it is
unmissable, no player name wraps one character per line or overflows its panel anywhere
(TV lobby, scoreboard, fibbage reveal, co-host row, phone co-host panel), and every screen
is checked with long text and full rooms (15 players, long names, long fibbage lies, long
prompts) at 1920x1080, 1280x720 and a small phone screen.

## Scope

`src/web/style.css`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `tests/`, and
`tests/ui/` when S25 has landed (new guards and screenshots for the changed screens).

## Inputs

- `docs/decisions.md` D048 (this pass), D031, D041, D036 (motion/reduced-motion), D034,
  D038, D040.
- `docs/research/R5-style.md` (palette, type sizes, 7:1 contrast, tone).
- Reported bugs, as observed in the play test:
  - the countdown ring is easy to miss: it should become a bar spanning the width of the
    screen;
  - on the TV lobby the player list names overflow into the next line one character at a
    time, so a name reads vertically (`.player-list` grid `minmax(18rem, 1fr)` plus
    `.player-name { overflow-wrap: anywhere }`);
  - the same character-per-line overflow appears in the co-host area on the phone;
  - several panels have fixed heights or grid tracks that look fine with short Lithuanian
    names and break with long ones.
- `docs/slices/S19-phone-question.md` (question text on phones) is a separate slice that
  follows this one; its prompt area must be covered by this pass's long-text review.

## Constraints

- **Timer bar.** TV question screen, fibbage lie screen, fibbage vote screen and fibbage
  reveal timer all use one shared horizontal bar that spans the full width of the screen
  (or the full width of the game area if the screen has a margin); keep the number of
  seconds visible, keep `data-level` colour changes (`accent` -> `timer` -> `wrong`), keep
  the pulse near the end and the reduced-motion guard, keep contrast >= 7:1 for the bar
  against its track and for the seconds text. Before the timer runs (waiting for an image)
  the bar shows the empty/idle state. Keep the server authoritative `endsAt` behaviour and
  the S16 `scoreboard` countdown (that one stays a display countdown, not a play timer).
- **Name treatment.** One shared rule for user text: names never wrap one character per
  line. Short labels (player names, co-host names, nicknames) stay on one line with an
  ellipsis or shrink/clamp rule; if a name must wrap, it breaks only at word boundaries and
  at most two lines. Remove the `overflow-wrap: anywhere` that causes mid-word single-letter
  columns on short user text and apply truncation where the box is narrow. Ship the same
  treatment to the TV lobby list, the TV scoreboard rows, the fibbage reveal/vote rows, the
  co-host badge/row, the phone co-host panel, the phone nickname and the phone result rows.
- **Full audit.** Walk every TV and phone screen with worst-case data: 15 players, a 40
  character nickname and a 40 character single-word nickname, a long fibbage lie (2 lines),
  a long classic prompt (2-3 lines), a long category name, a long image alt. At 1920x1080,
  1280x720 and 360x640 (phone). No horizontal scroll, no clipped button, no panel that
  pushes the primary action off screen (the TV lobby with 15 players and all selector rows
  must show `Pradėti žaidimą` without scrolling at 1080p; if it cannot, compact the rows).
- Keep the R5 tokens and the 7:1 contrast rule; no new dependency; no game rule, protocol
  or scoring change; no new strings other than what the timer bar or the truncation needs;
  list any new Lithuanian string in the result.
- Add regression guards in `tests/` (source/CSS assertions as today, plus the S25 browser
  guards when they exist) for the timer bar and the name rule.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. The timer bar is present on the classic question screen and the fibbage lie, vote and
   reveal screens, spans the width, shows the seconds, and changes colour level.
3. A 40 character name and a 40 character single-word name show correctly in the TV lobby,
   TV scoreboard, fibbage reveal, co-host row and phone co-host panel: no vertical
   character stacking, no overflow past the panel.
4. Every screen in the audit list was checked and either fixed or named as already correct
   in the result, with the viewport sizes used.
5. The S25 browser guards (if present) pass; if S25 has not landed, the CSS/source guards
   cover the new rules.
6. Contrast of the new/changed text and bar states stated as >= 7:1 arithmetic in the
   result.

## OUT OF SCOPE

Question text on the phone (S19), fibbage images (S20), content, new game features,
protocol changes.

## RETURN

`AGENTS.md` result format with the audit list and the new/changed Lithuanian strings.

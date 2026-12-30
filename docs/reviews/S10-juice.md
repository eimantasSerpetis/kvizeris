# S10 juice review

Reviewed the uncommitted S10 change against `docs/slices/S10-juice.md`, `docs/decisions.md`
(D002, D004, D031, D035, D036) and `docs/research/R5-style.md` sections 2, 4 and 5, in these
files: `src/web/shared/particles.ts` (new), `src/web/shared/sound.ts`, `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `src/web/style.css`, `src/server/app.ts`, `tests/juice.test.ts`
(new), `tests/fibbageRound.test.ts` (the approved 10_000 -> 10_050 tolerance line).

I have no shell. I could not run `git status`/`git diff` (so I cannot confirm the exact
changed-file list or which lines are new), could not run `npm run typecheck`, `npm test` or
`npm run build` (acceptance 1), could not run the `dist/web` audio grep (acceptance 3, but I
did confirm no `*.mp3`, `*.ogg`, `*.wav` file exists in the tree) and could not do the manual
TV/phone run (acceptance 4). Every contrast ratio below is static arithmetic on the hex
values in `style.css` and the alpha of the gradient stops, not a rendered check; treat them
as "this needs a contrast checker", not as measured pixels.

## What checks out

- **Particle cap and cleanup.** `MAX_PARTICLES = 200` (`particles.ts:10`); `spawnParticles`
  (`particles.ts:133`) computes `room = MAX_PARTICLES - live.length`, returns 0 when full and
  never adds more than `room`; `stepParticles` (`particles.ts:172`) iterates backwards and
  splices every particle whose `life` reached 0, and clamps `dt` to 0.05 s so a long frame
  cannot teleport the field. Covered by `tests/juice.test.ts:31-96`.
- **Reduced motion.** `spawnParticles` returns 0 before creating anything when the gate is
  true (`particles.ts:134-136`), and the layer checks `prefersReducedMotion()` before
  `ensureContext()` in `burst` (`:342`), `startAmbient` (`:390`) and `spawnAmbientShapes`, so
  under `prefers-reduced-motion: reduce` no canvas element is even created. Tests:
  `tests/juice.test.ts:76-110`.
- **Canvas is inert and cleaned up.** `aria-hidden="true"` and `pointer-events: none` are set
  both inline (`particles.ts:246-247`) and in `.particle-canvas` (`style.css:67-74`); the
  canvas is created lazily on the first effect (`ensureContext`, `:241`); `showScreen` clears
  it on every real screen change (`tv.ts:443`); a `visibilitychange` listener clears and stops
  the ambient timer while hidden and resumes the lobby shapes on return (`particles.ts:405-413`).
- **All seven cues are present and synthesized.** `answerIn` (`sound.ts:236`), `roundStart`
  (`:244`), `finalBeep` (`:252`), `scoreboard` (`:260`), `pointTick` (`:268`), `fibReveal`
  (`:273`) and the extended three-note `fanfare` (`:221`). Every one goes through `playTones`
  (`:167`), which uses the shared lazy `context` and returns early on `isMuted()` or a
  non-running context, so the S08 mute state and the no-op-when-locked behaviour are
  preserved. No audio element, no file fetch, no new entry in `package.json`.
- **`answerIn` throttle.** `ANSWER_IN_GAP_MS = 150` (`sound.ts:17`), `answerInAllowed`
  (`sound.ts:66-69`) returns false strictly inside 150 ms, `answerIn` (`sound.ts:236-242`)
  only advances the stamp when it actually plays, and the TV calls it once per progress frame
  that added an answer (`tv.ts:628-629`). Tested at `tests/juice.test.ts:171-181`.
- **TV wiring of the cues.** `roundStart` on `question`/`lie`, `scoreboard` on `scoreboard`,
  `fibReveal` on `fibreveal` (`tv.ts:445-447`); `finalBeep` replaces the last-second tick
  (`tv.ts:930-932`); `pointTick` is throttled to 130 ms during the 400 ms count-up
  (`tv.ts:72-73`, `:836-843`); `fanfare` plus `burst('podium')` fires on the finished
  scoreboard frame (`tv.ts:677-686`), which `game.ts:868-878` always emits after the
  `finished` phase frame, so the ordering assumption in the comment holds.
- **Score count-up.** `renderScoreboard` starts every row at the value it showed last time
  (`shownScores`, `tv.ts:795-820`) and `startScoreCount` (`tv.ts:825-845`) eases to the new
  value over `SCORE_COUNT_MS = 400`; under reduced motion it writes the final numbers
  immediately. `shownScores` is cleared on the return to the lobby (`tv.ts:552-556`).
- **Motion is inside the guard.** Every `animation:`/`transition:` in `style.css` sits between
  lines 1339 and 1513, inside `@media (prefers-reduced-motion: no-preference)`; the
  `@keyframes` blocks outside it are only definitions and are unreachable without the
  guarded rules. Screen enter, prompt drop-in, staggered tiles, reveal chip pop and `+N`
  float, scoreboard row slide, podium rise, press bounce and ripple are all there.
- **Copy exactly as specified, one exclamation per screen.** `Pasiruošę? Pradedam!`
  (`tv.ts:608`, only when `message.index === 0`, `tv.ts:609`), `Laimėtojas!` (`tv.ts:364`),
  `Kitas klausimas!` (`tv.ts:339`), `Dar kartą?` (`tv.ts:378`), `Oi, nepataikei!` and
  `Teisingai!` + `+N` on both phone reveals (`phone.ts:537-547`, `:573-575`). No other
  exclamation mark exists in `src/web`.
- **Heartbeat.** `HEARTBEAT_INTERVAL_MS = 10_000` and `HEARTBEAT_TIMEOUT_MS = 5_000`
  (`app.ts:23-24`), wired on every connection (`app.ts:133`); the interval pings only OPEN
  sockets, arms a 5 s timer (`app.ts:175-181`), terminates the socket when it has not ponged
  (`app.ts:180-183`) and the `pong` handler clears the timer (`app.ts:190`); `close` clears
  both timers (`app.ts:191-194`); both timers are `unref()`ed (`app.ts:180`, `:187`).
  `terminate()` is safe because `socketHub.ts:82-84` already swallows socket `error`, and the
  resulting `close` runs `registry.handleClose(socket)` (`socketHub.ts:80`), which is what
  actually drops the phone from the connected set. Only the heartbeat was added to `app.ts`;
  no protocol or game file is in the changed list.
- **Acceptance 2's tests.** `tests/juice.test.ts` covers the cap, the partial-fill case, both
  reduced-motion paths, finished-particle removal, and the 150 ms throttle.
  `tests/fibbageRound.test.ts:194-195` carries the delegator-approved 50 ms tolerance line and
  nothing else of note.

## Must-fix

1. **The lobby's floating shapes never start on a fresh page load.** `tv.ts:412` initialises
   `let screen: Screen = 'lobby'` and the mount call is `showScreen('lobby')` (`tv.ts:1109`).
   `showScreen` computes `changed = screen !== next` (`tv.ts:434`) and returns before the
   effects block (`tv.ts:442-448`), so that first call — and the first `applyRoom` for phase
   `lobby` (`tv.ts:574`) — never reaches `particles.startAmbient()` at `tv.ts:444`. The shapes
   only appear after a game ends and the room returns to the lobby. That fails acceptance 4's
   "TV lobby shows moving background shapes". Small fix, one of:
   - change `tv.ts:412` to `let screen: Screen | null = null;` (every other use is an
     `=== '...'` comparison or the `changed` test, so nothing else needs touching), or
   - add `particles.startAmbient();` right after `showScreen('lobby');` at `tv.ts:1109`
     (`startAmbient` already no-ops while its interval is live, `particles.ts:392`).

2. **The page glows drop accent and correct text on the TV below 7:1.** `style.css:50-59`
   puts a brand glow (`rgba(108,76,224,0.38)` at `12% 0%`) behind the left column, where the
   TV sets `--accent` and `--correct` text straight on the page rather than on a `--panel`:
   `.tv-title` (`style.css:130`), `.question-counter` (`:403`), `.scoreboard-heading` (`:762`),
   `.fib-vote-heading` (`:660`), `.finished-heading` (`:850`) and `.reveal-heading` (`:644`).
   My arithmetic: on the flat `--ink` the ratios were about 8.6:1 for `#35c6e8` and 7.3:1 for
   `#2fbf71`; over the glow's composited fill, which lands around `rgb(50,45,115)` in the
   top-left band, they fall to roughly 5.5-6.0:1 for `--accent` and about 4.7:1 for
   `--correct`. The spec constraint is "every text-on-panel contrast at 7:1 or better" and R5
   section 2 says "Keep text contrast at 7:1 or better", so this is a regression against both.
   Small fix: keep the glows but stop colouring page-level text with the raw
   `--accent`/`--correct` tokens — add the text variant the file already uses for
   `--correct-text`/`--wrong-text`/`--muted-text`, e.g.
   `--accent-text: color-mix(in srgb, var(--accent) 45%, var(--paper));` (feasible at about
   7.2:1 on the composited glow) and use `color-mix(in srgb, var(--correct) 40%, var(--paper))`
   or plain `--paper` for `.reveal-heading`; alternatively move the brand glow to
   `circle at 50% 45%` so it sits behind the panels and tiles, which have an opaque `--panel`
   base. Please re-check the final pair with a contrast tool.

3. **The join panel's new gradient puts its own label under 7:1.** `.label` is `--accent`
   (`style.css:82`) and `.join-panel` now paints
   `linear-gradient(165deg, rgba(108,76,224,0.35), ...)` over `--panel` (`style.css:209-222`).
   At the top of that panel the fill composites to about `rgb(44,61,111)`, which drops the
   `Kambario kodas` label from 7.3:1 on plain `--panel` to roughly 5.2:1. Because `--accent`
   on `--panel` is only 7.3:1 to begin with, no tint keeps it legal — the colour has to
   change, not the alpha. Small fix: `.join-panel .label { color: var(--paper); }` (about
   9.8:1 on that fill), or use the `--accent-text` token from Must-fix 2. `.room-code` and
   `.join-url` are fine (`--paper`, and a part of the panel where the tint has faded).

## Nice-to-have

1. **Answer-tile letter badges sit under 7:1.** `.tile-0 .tile-letter` (`style.css:541-544`)
   is `--paper` on `--brand`, about 5.2:1, and `.tile-3 .tile-letter` (`:558-560`) is `--ink`
   on `--muted`, about 6.1:1 — the same ratio the existing `.start-button`/`.join-button`/
   `.play-again-button` labels already carry, so if those were accepted, the tile badge is
   consistent and this can wait. If the 7:1 rule is meant to cover the A-D letters too, the
   smallest fix is `background: color-mix(in srgb, var(--brand) 50%, var(--paper));
   color: var(--ink);` for tile 0 (about 7.7:1) and a darker `--muted` for tile 3.

2. **The heartbeat has no test.** Acceptance 2 only asks for the particle and cue helpers, and
   a 15 s real-time test would be slow, so this is optional. If you want coverage of the new
   server behaviour, export the two intervals as options on `KvizerisServerOptions`
   (`app.ts:29-38`) and drive `createKvizerisServer` in a test with a 100 ms interval and a
   50 ms timeout against a raw `ws` client that never installs a pong responder — the server
   socket should close and the player should leave the connected set.

3. **A TV that reconnects during `finished` never gets the podium fanfare or confetti.**
   `rooms.host` sends `sendActiveState` (the scoreboard frame) *before* the `room` frame
   (`rooms.ts:174-177`), so on a fresh page load `handleScoreboard` runs with `currentPhase`
   still `lobby`, takes the `showScreen('scoreboard')` branch (`tv.ts:687-688`), and the later
   `finished` room frame clears the canvas. Harmless — a reconnecting TV arguably should not
   replay the fanfare — but the comment at `tv.ts:680-682` implies the phase frame always
   lands first, which only holds for the live game. Either leave it or note the reconnect
   case in that comment.

4. **Minor CSS redundancy.** `.answer-button.chosen.is-pressed` (`style.css:1392-1394`)
   repeats the `button-bounce` declaration already given to `.answer-button.is-pressed`
   (`:1386-1390`); the extra rule does nothing. Deleting it is cosmetic.

5. **`.fib-option.is-truth` votes line is borderline.** `.fib-option-votes` is `--timer`
   (`style.css:718-725`) and `.fib-option.is-truth` replaces the panel fill with a translucent
   `rgba(47,191,113,0.25)` (`style.css:689-692`), which composites over the page to roughly
   6.4:1 for `--timer`. The base `.fib-option` fill (`style.css:676-687`) and its 7:1 comment
   are correct; only the truth row is short. I could not tell from the code whether that
   translucent `is-truth` fill predates S10 — if it does, leave it; if S10 touched it, giving
   the truth row `--paper` votes (or the opaque `--panel` base under the tint, as the answer
   tiles do) closes it.

## Checks the delegator must run

- `npm run typecheck`, `npm test`, `npm run build` (acceptance 1) — I could not run any of
  them. `tests/juice.test.ts` is a new file the typecheck now covers.
- `grep -rE "\.(mp3|ogg|wav)" dist/web/` (acceptance 3), and re-read `package.json` against
  the previous commit to confirm no dependency was added.
- `git diff --stat` to confirm the changed-file list matches the slice scope (I could only
  read the files I was pointed at).
- The manual run in acceptance 4, with two extra things to look at: the TV lobby on a **fresh
  page load** (Must-fix 1 — expect no shapes until it is fixed), and the TV title "Kvizeris"
  plus the reveal heading against the glow (Must-fix 2) with a real contrast checker.

## Resolutions (delegator, after the must-fix batch)

- **Must-fix 1** — fixed in `src/web/tv/tv.ts`: `particles.startAmbient()` is called right
  after the mount `showScreen('lobby')`, so the lobby shapes start on a fresh page load.
  Every real screen change still calls `particles.clear()`, which stops them.
  Delegator checks after the fix: `npm run typecheck`, `npm test` (12 files, 92 tests),
  `npm run build` all exit 0; `grep -rE "\.(mp3|ogg|wav)" dist/web/` finds nothing.
- **Must-fix 2** — fixed in `src/web/style.css`: new `:root` tokens `--accent-text`
  (40% `--accent` + 60% `--paper`) and `--correct-heading` (30% `--correct` + 70% `--paper`)
  applied to `.tv-title`, `.question-counter`, `.scoreboard-heading`, `.fib-vote-heading`,
  `.finished-heading`, `.reveal-heading`. Worker arithmetic: 7.5:1 and 7.7:1 at the
  worst-case glow composite. The glow layer and gradient are unchanged.
- **Must-fix 3** — fixed in `src/web/style.css`: `.join-panel .label { color: var(--paper); }`
  (10.2:1 on the top gradient fill, 13.8:1 on `--panel`).
- **Nice-to-have items** — moved to `docs/backlog.md` (B015-B019), not fixed in S10.

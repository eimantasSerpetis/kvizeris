# S26 review: UI pass — timer bar, name overflow, full layout audit

Reviewer: `reviewer`. Read-only inspection of the working tree (no shell, no git commands run).

Files inspected: `docs/slices/S26-ui-pass.md`, `docs/decisions.md` (D031, D034, D036, D038, D041,
D048), `docs/research/R5-style.md`, `docs/research/R6-ui-testing.md`,
`docs/reviews/S25-ui-test-automation-setup.md`, `docs/development.md`, `docs/backlog.md`,
`package.json`, `src/web/style.css`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts`,
`src/web/shared/sound.ts`, `src/shared/protocol.ts`, `src/server/game.ts` (constant uses only),
`tests/uiPolish.test.ts`, `tests/ui/audit.ui.ts`, `tests/ui/tv.ui.ts`, `tests/ui/phone.ui.ts`,
`tests/ui/screenshots.ui.ts`, `tests/ui/guard.ui.ts`, `tests/ui/layoutGuard.ts`,
`tests/ui/harness.ts`, `tests/ui/playwright.config.ts`,
`tests/fixtures/long/questions-long.json`, `tests/fixtures/questions/lt-basics.json`,
`tests/ui/screenshots.ui.ts-snapshots/` (7 PNGs), `test-results/.last-run.json`.

## Constraint-by-constraint check

| Spec / task constraint | Verdict | Evidence |
|---|---|---|
| One shared horizontal timer bar on classic question, fibbage lie, vote and reveal | pass | One factory `createTimer()` (`tv.ts:1592-1616`) builds `.timer` + `.timer-track` + `.timer-progress` + `.timer-value`; four instances: `timer` (`tv.ts:311`, appended `:357-367`), `fibLieTimer` (`:370`, appended `:383`), `fibVoteTimer` (`:387`, appended `:407`), `fibRevealTimer` (`:412`, appended `:431`). The old SVG ring is gone: no `.timer-ring`, no `strokeDashoffset` anywhere in `src/` (grep: only `docs/research/R6-ui-testing.md:122-123` mentions them) and no dead ring CSS left in `style.css`. |
| Bar is horizontal and spans the screen / game area width | pass | `.timer { width: 100% }` (`style.css:582-589`) as a flex child of `.screen` (`style.css:479-484`, flex column), so it spans the content box of the screen: 1856 px of 1920 at 1080p and 1232 px of 1280 at 720p (`.tv` padding `style.css:130`, `:1701`). Track is `position: absolute; inset: 0` (`:601-608`), no transform scaling anywhere (`@keyframes timer-pulse` `style.css:2458-2466` animates `opacity` only). |
| Seconds stay visible | pass | `.timer-value` `textContent = String(Math.ceil(remaining / 1000))` (`tv.ts:1205`) inside an opaque `--ink` pill on the right end (`style.css:619-633`). Browser guard: `expect(bar.locator('.timer-value')).toHaveText(/^\d+$/)` (`audit.ui.ts:68`). |
| `data-level` colour levels accent -> timer -> wrong preserved | pass | `timerLevelFor()` unchanged (`src/web/shared/sound.ts:55-59`); the level is still written to `target.box.dataset.level` for every target, including the reveal bar (`tv.ts:1207-1208`). CSS maps the levels onto `--timer-color`: default `--accent` (`style.css:588`), `[data-level='timer'] -> --timer` (`:591-593`), `[data-level='wrong'] -> 60% --wrong + 40% --paper` (`:595-599`). |
| End pulse + reduced-motion guard | pass | `.timer.timer-pulse .timer-progress { animation: timer-pulse … }` at `style.css:2394-2396`, inside the `@media (prefers-reduced-motion: no-preference)` block that opens at `:2225` and closes at `:2401` (verified by brace position, not just textual order); the colour transition sits in the same block (`:2389-2391`), so the colour level survives `reduce`. Pulse window `PULSE_AT_MS = 3000` (`sound.ts:10`) applied in `runCountdown` (`tv.ts:1209`). |
| Contrast >= 7:1 for the bar against the track and for the seconds text | pass | Re-derived from the tokens with the WCAG formula (sRGB linearisation, then `(L1+0.05)/(L2+0.05)`): `--ink #0e1b2a` L=0.01046; `--accent #35c6e8` L=0.46974 -> **8.60:1**; `--timer #ffc145` L=0.59840 -> **10.73:1**; 60/40 mix of `--wrong #e4572e` + `--paper #f5f7fa` = rgb(234.8, 151, 127.6) L=0.41310 -> **7.66:1**; `--paper` on `--ink` = **16.18:1**. Raw `--wrong` on `--ink` is **4.71:1**, which is why the mix is needed: the comment at `style.css:595-598` is correct, as are the numbers at `style.css:578-580`. `.fib-option-author` in `--muted-text` on `--panel` is 8.0:1. |
| Idle state before the timer runs | pass | `resetTimerIdle(waiting)` (`tv.ts:848-855`) sets `progress.width = '0%'`, `value.textContent = '–'`, clears `data-level` and the pulse; called from `handleQuestion` with `message.endsAt === null` (`tv.ts:784`), i.e. an image question waiting for the TV. Guarded at source level (`uiPolish.test.ts:273-275`). |
| Fibbage reveal bar is display-only 8 s with a mirror comment | pass with a comment defect | `FIB_REVEAL_DISPLAY_MS = 8000` (`tv.ts:77`), `startFibRevealCountdown()` uses `Date.now() + FIB_REVEAL_DISPLAY_MS` with `cues = false` (`tv.ts:1178-1190`), the server still ends the phase (`game.ts:1313`). The comment names the constant but points at the wrong file and does not state the drift risk — see Must-fix 2. |
| Server authoritative `endsAt` and the S16 scoreboard countdown unchanged | pass | `runCountdown` still derives everything from the server deadline (`tv.ts:1193-1209`); `startScoreboardCountdown`/`scoreboard-countdown-value` untouched (`tv.ts:1246-1275`); the scoreboard does **not** use the timer bar. No edit to `src/server/*` or `src/shared/protocol.ts` (grep `S26` in `src/`: only `style.css` and `tv.ts`). |
| Shared name rule: one line with an ellipsis, no mid-word wrap | pass | `.player-name { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }` (`style.css:92-102`); the `overflow-wrap: anywhere` that B074 named is gone from `.player-name`. `overflow-wrap: anywhere` remains only where the text is not a name: `.join-url` (`:280`, a URL), `.tile-text` (`:716`), `.fib-option-text` (`:926`, clamped to 2 lines). |
| Name rule applied to every place user text renders | pass | Every nickname goes through `createPlayerName` (`tv.ts:1618-1625`) or `createName` (`phone.ts:1209-1215`): TV lobby row + co-host tag/button (`tv.ts:605-620`), question chips (`:690`), reveal points (`:1002`), scoreboard rows (`:1084`), finished scoreboard (`:1166`), podium cards (`:1564`), fibbage reveal author (`:1030-1034`, `.fib-option-author` gets the same one-line ellipsis at `style.css:941-953`); phone identity on waiting and on the game/reveal panels (`phone.ts:564-571`, `:733`, `:744`, `:761`, `:824`), co-host panel (`phone.ts:344-349`). The phone's result panel shows no other names, so "phone result rows" is the phone's own `player-identity`, covered. |
| Audit covers 1920x1080, 1280x720 and 360x640 with worst-case data | pass with gaps | Full per-screen table below. Long pack `tests/fixtures/long/questions-long.json`: 39-character category, 3-line classic prompt, long fibbage prompt; 15 `ROOM_NICKNAMES`; 41-character single-word lie and a long sentence lie. Gaps listed in Nice-to-have 7. |
| TV lobby shows `Pradėti žaidimą` without scrolling at 1080p | pass | `expectStartButtonOnScreen(page, 1080)` (`audit.ui.ts:55-61`, called `:82`, `:96`) asserts `.start-button` bottom <= viewport height, combined with the layout guard's no-page-scroll rule for TV (`layoutGuard.ts:101-112`). `startButton.textContent = 'Pradėti žaidimą'` (`tv.ts:282`). |
| The 9 S25 `test.fail()` annotations removed | pass (9 exactly) | `grep -n "test.fail" tests/ui` returns only the comment at `guard.ui.ts:6`. All nine tests now assert `problems === []`: `tv.ui.ts:90, 100, 111-112, 122-123, 131, 139, 149, 158, 176, 186, 238-239, 246-247` and `phone.ui.ts:45-46, 68-69`. No `test.skip`/`test.fixme`/`.only` anywhere under `tests/ui/`. `test-results/.last-run.json` is `{"status":"passed","failedTests":[]}` and `test-results/` holds no failure directories. |
| New guards and screenshots are real assertions | pass | `tests/uiPolish.test.ts:217-277` (timer bar structure, level selectors, contrast arithmetic, pulse placement, name rule, source wiring); `audit.ui.ts` 11 tests with 34 `expect(problems).toEqual([])`-style checks plus explicit width/text assertions; `layoutGuard.ts:238-247` now requires **every** `[data-timer]` to be >= 50% of the viewport width on TV (this closes S25 Nice-to-have 4 and 5); 7 committed pixel baselines with `mask: [locator('[data-timer]')]` (closes S25 Nice-to-have 2) and the run-specific room code/QR/URL hidden rather than removed. |
| No game rule, protocol or server change | pass | No `src/server/**`, `src/shared/**` or scoring/timer edit. The views only read the existing frames; the reveal bar is display-only and derived client-side. |
| No new dependency beyond S25 | pass | `package.json` unchanged from S25: `dependencies` = `@fontsource/inter`, `qr`, `ws`; `devDependencies` adds only `@playwright/test: 1.65.1`. |
| New Lithuanian strings listed | pass (none) | The only new UI glyph is the en dash `–` in the idle timer (`tv.ts:852`), which the timer-bar exception allows and which is not Lithuanian copy. No new Lithuanian UI string in `style.css`, `tv.ts` or `phone.ts`. The test fixture pack carries Lithuanian prose (not shipped UI). |

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — not run by the reviewer (no shell).**
   By inspection nothing should fail: the new `tests/uiPolish.test.ts` imports `phoneVoteGridClass`,
   `fibRevealListClass`, `voteGridClass` (all already exported, `phone.ts`, `tv.ts`), reads
   `src/web/style.css`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts` and the pack JSON with
   `node:fs` (root `tsconfig.json` includes `tests/`), and `audit.ui.ts` only uses APIs already
   typed in `@playwright/test` 1.65.1. `test-results/.last-run.json` is `passed`, and `test:ui`
   runs `npm run build` first (`pretest:ui`), so the build succeeded at least once. The delegator
   must still run all three and confirm exit 0.
2. **Timer bar present on the four screens, spans the width, shows seconds, changes level —
   satisfied.** Structural proof in the constraint table; browser proof in `audit.ui.ts` for
   `question` (`:107`, `:115`), `lie` (`:156`, `:161`) and `fibreveal` (`:185`, `:192`) with an
   explicit `width >= 960` / `>= 640` assertion and a `^\d+$` seconds assertion; the fibbage `vote`
   screen carries the bar by the same factory (`tv.ts:407`) and is measured by
   `layoutGuard.ts:241-246` in `tv.ui.ts:131` / `:139`. Colour levels are asserted at CSS level
   (`uiPolish.test.ts:219-225`) and the level writer is unchanged. Caveat: the guards prove
   "at least half the viewport", not "full width" — see Nice-to-have 1.
3. **40-character name and 40-character single-word name show correctly in TV lobby, TV
   scoreboard, fibbage reveal, co-host row and phone co-host panel — satisfied.** The server caps
   nicknames at 20 (`NICKNAME_MAX_LENGTH`, `protocol.ts:5`), so the audit does both halves:
   real-server runs with the 20-character maximum (`audit.ui.ts:25`, `LONGEST_NICKNAME`) and a
   synthetic DOM with a 41-character single-word name and a 34-character spaced name rendered with
   the **built** CSS (`audit.ui.ts:197-281`), covering `.player-row` + `.cohost-tag` +
   `.cohost-button` (co-host row), `.scoreboard-row`, `.fib-option` + `.fib-option-author`
   (fibbage reveal), `.standings-row`, the phone `.player-identity` and the phone `.phone-cohost`
   panel, at 1920x1080, 1280x720 and 360x640. `layoutProblems` requires exactly one line box per
   `[data-player-name]` and no clipped/overflowing element.
4. **Every screen in the audit list checked and fixed or confirmed correct, with viewports —
   satisfied with the gaps named in Nice-to-have 7.** See the table below; the long image alt has
   no visual surface (see the note under the table).
5. **S25 browser guards pass; CSS/source guards cover the new rules — satisfied as far as the run
   artefacts show.** `test-results/.last-run.json` = `passed`, no failure directories, the 7
   baselines exist in `tests/ui/screenshots.ui.ts-snapshots/`. The delegator should re-run
   `npm run test:ui` and expect **34 passed** (13 `tv.ui.ts` + 2 `phone.ui.ts` + 1 `guard.ui.ts` +
   11 `audit.ui.ts` + 7 `screenshots.ui.ts`).
6. **Contrast stated as >= 7:1 arithmetic — satisfied.** 8.60:1, 10.73:1, 7.66:1 and 16.18:1 in
   the CSS comment (`style.css:578-580`), asserted in `uiPolish.test.ts:230-240` with the same sRGB
   arithmetic, and independently re-derived by this review (see the constraint table).

## Audit verdict (screen x viewport)

"fixed" = one of the 9 S25 `test.fail()` measurements, now passing; "pass" = checked and correct.

| Screen (worst-case data) | 1920x1080 | 1280x720 | Test |
|---|---|---|---|
| TV lobby (15 players, 39-char category, all selector rows) | fixed | fixed | `audit.ui.ts:71`, `:85`; `tv.ui.ts:84`, `:93` |
| TV classic question (long prompt, 15 chips, timer bar) | pass | fixed | `audit.ui.ts:99`; `tv.ui.ts:103`, `:115` |
| TV classic reveal (4 tiles + scored names) | pass | pass | `audit.ui.ts:121` |
| TV fibbage lie (long prompt, timer bar) | pass | pass | `audit.ui.ts:146` |
| TV fibbage vote (16 options incl. 41-char single-word lie, timer bar) | pass | fixed | `tv.ui.ts:126`, `:134` |
| TV fibbage reveal (16 options, authors, timer bar) | pass | fixed | `audit.ui.ts:167`; `tv.ui.ts:142`, `:152` |
| TV scoreboard (15 players) | pass | fixed | `tv.ui.ts:162`, `:179` |
| TV finished / podium (15 players, 15-row standings, top three) | fixed | fixed | `tv.ui.ts:235`, `:242` |
| Shared name rule, synthetic 41-char single word | pass | pass | `audit.ui.ts:197` |

| Phone screen (worst-case data) | 360x640 | 390x844 | Test |
|---|---|---|---|
| Join form (20-char nickname) | pass | pass (S25) | `audit.ui.ts:283`; `phone.ui.ts:27` (game) |
| Waiting (20-char nickname) | pass | pass (S25) | `audit.ui.ts:283` |
| Co-host lobby (15 players, 39-char category) | fixed | fixed | `audit.ui.ts:302`; `phone.ui.ts:52` |
| Game: classic answer (timer + answers) | pass | pass | `audit.ui.ts:328`; `phone.ui.ts:27` |
| Game: classic reveal (own result) | pass | pass | `audit.ui.ts:328` |
| Game: fibbage lie (41-char single-word lie by another player) | pass | — | `audit.ui.ts:328` |
| Game: fibbage vote (6 options, 5 players) | pass, not the 16-option worst case | — | `audit.ui.ts:328` (see Nice-to-have 7) |
| Game: fibbage reveal (own result) | pass | — | `audit.ui.ts:328` |
| Scoreboard (between two classic questions) | pass | — | `audit.ui.ts:407` |
| Finished (with and without a place) | pass | — | `audit.ui.ts:328`, `:407` |

Note on the "long image alt": the alt text is only ever set on the `<img>` element
(`tv.ts:810`, `:866`); the failure label is the fixed string `Nuotrauka neįkelta`
(`tv.ts:333`), so a long alt has no visual surface. No image question exists in either fixture
pack (`tests/fixtures/questions/lt-basics.json`, `tests/fixtures/long/questions-long.json`); the
image-question screens belong to S20 and are out of scope here. The image-question `endsAt: null`
idle path is still covered in code (`tv.ts:784`, `:848-855`) and at source level
(`uiPolish.test.ts:273-275`).

## Must-fix

1. **Two comments in the changed CSS no longer describe the rules beneath them.**
   - `src/web/style.css:256-260`: the comment still says "38rem outer with 1rem of paper leaves a
     36rem (576px) QR" and "the 55vh clamp", while the rule is
     `width: min(34rem, 46vh); padding: 0.75rem;` — S26 shrank both (the test even notes it at
     `tests/uiPolish.test.ts:169`). At 1080p `46vh` = 497 px, not 576 px. Fix: retitle the two
     lines to the actual clamp, e.g. "`min(34rem, 46vh)` keeps the QR at 497 px on a 1080p screen
     and the whole lobby on screen with 15 players".
   - `src/web/style.css:199-200`: "15 rows fit in three columns at 1080p and 720p". At 1280x720
     the players panel content box is about 694 px and the tracks are `minmax(17rem, 1fr)` with a
     4 px gap, so it lays out **two** columns (8 rows), not three; at 1080p it is three. Fix: say
     "three columns at 1080p, two at 720p".

2. **The fibreveal mirror comment points at the wrong file and does not state the drift risk.**
   `src/web/tv/tv.ts:72-77` says it mirrors "the server's default `FIBREVEAL_DURATION_MS` (8000 ms,
   `game.ts`)". The constant is defined in `src/shared/protocol.ts:25` (and merely consumed by
   `game.ts:534`). Two options, the first cheaper and strictly better:
   - import `FIBREVEAL_DURATION_MS` from `../../shared/protocol.js` (that module is already
     imported by `tv.ts:2-26`, so it is in the client bundle and this is not a protocol change,
     a new dependency or a behaviour change) and drop `FIB_REVEAL_DISPLAY_MS`; the drift risk
     disappears and `uiPolish.test.ts:271-272` becomes `expect(tvSource).toContain('FIBREVEAL_DURATION_MS')`;
   - or, if the delegator wants the literal kept as approved, correct the file pointer to
     `src/shared/protocol.ts` and add the sentence the slice asked for: "if the server default
     changes, the TV bar drifted; the server still ends the phase on time".

## Nice-to-have

1. **The timer width guard proves half the viewport, not full width.** `layoutGuard.ts:241`
   (`minWidth = viewport.width * 0.5`) and `audit.ui.ts:61-66` (`960` at 1080p, `640` at 720p)
   would still pass if the bar covered only half the screen. A stronger, equally cheap guard:
   compare the `[data-timer]` box width with its visible screen's content width
   (`clientWidth - padding`) within 2 px, or assert `>= viewport.width - 2 * 32` (the `.tv`
   padding).
2. **The ellipsis exemption in the clip guard is axis-blind.** `layoutGuard.ts:139`
   (`if (style.textOverflow === 'ellipsis') continue;`) skips an element even when its content
   overflows *vertically*; today only `.player-name`, `.fib-option-author` and
   `.standings-row .player-name` carry the property and all are `nowrap`, so there is no live
   hole, but scoping it to `clipsX` (or still checking `scrollHeight`) keeps the guard honest.
3. **`uiPolish.test.ts:242-245` checks textual order only.** `css.indexOf('.timer.timer-pulse
   .timer-progress') > css.indexOf('@media (prefers-reduced-motion: no-preference)')` would also
   pass if the pulse rule sat *after* the media block. Counting braces, or asserting the rule
   text appears inside the media block slice, makes the reduced-motion guard real.
4. **`.fib-option-author` is 1.25rem (20 px) on the TV.** R5 gives 24-28 px for names and labels
   (`docs/research/R5-style.md:15`); every other name surface is 1.5rem+ (`.player-row` 1.5rem,
   `.scoreboard-row` 1.75rem, `.reveal-point` 1.75rem). Contrast is fine (8.0:1). 1.5rem with the
   existing `max-width: 35%` ellipsis would match the scale.
5. **The small-phone media query is broader than its comment.** `style.css:2061-2063` is
   `@media (max-width: 400px), (max-height: 700px)`, so the "small-phone pass (360x640)" also
   applies to the S25 390x844 phone and to any window under 700 px tall (all selectors inside are
   phone-only, so nothing breaks). Either narrow it to
   `(max-width: 400px) and (max-height: 700px)` or update the comment to say it also covers
   390x844.
6. **`.standings-row .player-name` repeats the shared rule.** `style.css:1230-1235` re-declares
   `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` that `.player-name`
   (`:95-102`) already sets. Keeping only `flex: 1` keeps the shared rule the single source.
7. **Three audit gaps worth a follow-up test.** (a) The phone fibbage vote at 360x640 is exercised
   with 5 players / 6 options (`audit.ui.ts:334`), not the 16-option worst case the spec's "full
   rooms" implies; that is the one screen whose S15 dense grid has not been measured at 360x640.
   (b) The TV 16-option vote and reveal use the S25 pack's short prompt (`tv.ui.ts:126-159`), so
   "16 options + long prompt" is never combined. (c) No test puts a long name in `.winner-name`
   (`style.css:1103-1109`), which is the one name-bearing element outside `[data-player-name]`;
   it is safely `overflow-wrap: break-word` today, but a 15-way tie would be the worst case.
8. **`audit.ui.ts:200-201` picks the CSS asset with `readdirSync(...).find(name =>
   name.endsWith('.css'))`.** With one emitted stylesheet this is fine; a second asset would make
   the choice order-dependent. Filtering to the Vite entry name or asserting exactly one CSS file
   would keep the synthetic-name test deterministic.
9. **Forward note for S20.** `resetTimerIdle` only exists on the classic question path
   (`tv.ts:784`). When fibbage images land (D042) and a `lie` frame can arrive without a running
   timer, `handleLie`/`handleVote` (`tv.ts:900-927`) will need the same idle call; today
   `LieMessage.endsAt` and `VoteMessage.endsAt` are non-null (`protocol.ts:329`, `:342`), so
   nothing is broken now.

## Handoff notes for the delegator

- Run and confirm: `npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui`
  (expect 34 passed, 0 failed; the 9 previously `test.fail()` guards now pass normally).
- Docs outside the worker's scope are now stale and need a delegator edit:
  `docs/development.md:127-132` still says the nine guards are marked `test.fail()` and that
  pixel baselines are added "after S26" (they are committed now, and the suite also has
  `tests/fixtures/long/questions-long.json` and a 360x640 phone pass — the doc currently says
  "phones at 390x844"); `docs/backlog.md:11-13` still lists B073/B074/B075 as open.
- The 7 committed baselines are `-win32`-suffixed (`tv-fibreveal`, `tv-lobby`, `tv-podium`,
  `tv-question`, `tv-vote`, `phone-answer`, `phone-cohost`), which matches R6's recommendation and
  is fine for this dev machine, but they will not match on Linux or macOS.
- The worker's RETURN should state "no new Lithuanian UI string" (the only new glyph is the
  en dash `–` for the idle seconds) and list the audit screens with viewports; the table above
  can be copied into it if the worker's own list is thinner.

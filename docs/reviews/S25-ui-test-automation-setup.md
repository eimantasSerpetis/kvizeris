# S25 review: UI test automation setup

Reviewer: `reviewer`. Read-only inspection of the working tree (no shell, no git commands run).

Files inspected: `docs/slices/S25-ui-test-automation-setup.md`, `docs/slices/S24-ui-test-automation.md`,
`docs/research/R6-ui-testing.md`, `docs/decisions.md` (D046, D048), `docs/development.md`,
`docs/backlog.md`, `package.json`, `package-lock.json`, `.gitignore`, `tsconfig.json`,
`tsconfig.server.json`, `vite.config.ts`, `src/server/app.ts`, `src/server/rooms.ts`,
`src/server/game.ts` (`GameClock`, existing `random` option), `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `src/web/style.css` (attribute selectors only), `tests/ui/*`,
`tests/fixtures/questions/lt-basics.json`, `test-results/` (run evidence),
`node_modules/@playwright/test/package.json`, `node_modules/playwright-core/browsers.json`.

## Constraint-by-constraint check

| Spec / task constraint | Verdict | Evidence |
|---|---|---|
| Only `@playwright/test` added, as a devDependency, exact pin, nothing in `dependencies` | pass | `package.json:18` `"@playwright/test": "1.65.1"` (exact, no range); `dependencies` unchanged (`@fontsource/inter`, `qr`, `ws`). `package-lock.json:16` matches; `playwright@1.65.1` and `playwright-core@1.65.1` are the only new transitive packages, both `"dev": true` (lock lines 80, 1549, 1562, 1567). |
| Version matches an R6-named option | pass with a documented deviation | R6 named `@playwright/test@1.66.1` (or `1.64.0` + `channel: 'chromium'`); the slice pins **1.65.1**. Verified in `node_modules/playwright-core/browsers.json`: 1.65.1 expects `chromium` rev **1255** and `chromium-headless-shell` rev **1255**, which is exactly what `%LOCALAPPDATA%\ms-playwright` already holds (delegator's machine note and `docs/development.md:113-115`), so no browser download was needed and the default headless shell launch works. Same tool, same licence, less disk; see Nice-to-have 1 for recording the deviation. |
| `npm test` (vitest) does not pick up the UI tests and keeps working without a browser | pass (by inspection; command not run) | Specs are `tests/ui/*.ui.ts`; vitest's default `include` is `**/*.{test,spec}.?(c|m)[jt]s?(x)` and there is no `vitest.config.ts` and no `test` block in `vite.config.ts`. Playwright config restricts itself with `testDir: here` + `testMatch: '**/*.ui.ts'` (`tests/ui/playwright.config.ts:11-12`). No existing vitest spec reads `package.json` or enumerates `tests/`; the one `.gitignore` assertion (`tests/questionsCli.test.ts:1046-1049`, `.env.*` immediately followed by `!.env.example`) still holds with the two new entries. |
| UI suite runs via `npm run test:ui` | pass | `package.json:11-13`: `pretest:ui` → `npm run build`, `test:ui` → `playwright test -c tests/ui/playwright.config.ts`, `test:ui:update` → `--update-snapshots`. Matches R6 section 6 verbatim. |
| Determinism: injected clock and random, no sleeps | pass, one residual | `tests/ui/harness.ts:105-113` starts the real server on `listen(0)` with `FakeClock`, `seededRandom(12345)` (same LCG as `tests/game.test.ts:69-75`), the fixture pack and fixed round durations; every phase change is driven by `fixture.clock.advance(...)`. No `waitForTimeout`/`setTimeout` anywhere under `tests/ui/` (grep: no matches). `reducedMotion: 'reduce'` in the config (`playwright.config.ts:29`) and on the phone contexts (`phone.ui.ts:17`); `workers: 1`, `fullyParallel: false`. Residual: `FakeClock` starts at `Date.now()` (`harness.ts:29-32`) so the TV/phone display-only countdown runs on real wall time — harmless for geometry guards, relevant for the S26 pixel baselines (Nice-to-have 2). |
| Geometry guards are real assertions with readable messages | pass | `tests/ui/layoutGuard.ts:201-259` builds one message per problem (viewport, visible screens, actual vs limit px, element tag/class, name text and line-box count). Every guard asserts `expect(problems, formatProblems(label, problems)).toEqual([])`: `tv.ui.ts:90`, `:101`, `:113`, `:125`, `:133`, `:142`, `:152`, `:163`, `:180`, `:197`, `:245`, `:254` and `phone.ui.ts:46`, `:69`. Real failures in `test-results/*/error-context.md` show the actual messages, e.g. `player name "Jonas Jonaitis" occupies 4 line box(es) instead of 1 (box 58x136px on lobby)`. |
| Guards key off stable `data-*` hooks, not class names or state | pass | `layoutGuard.ts:76` `[data-screen]:not([hidden])`, `:154` `[data-player-name]`, `:172` `[data-timer]`, `:180` `[data-player-count]`. The timer hook sits on the `.timer` container (`tv.ts:1557`), so S26's bar can replace the ring without touching the guard. |
| 9 known-bug guards annotated `test.fail()` with B-ids and S26 | pass (9 exactly) | 8 in `tv.ui.ts` (`:84`, `:94`, `:117`, `:137`, `:156`, `:184`, `:241`, `:249`) and 1 in `phone.ui.ts` (`:57`); each names B-ids and S26. `test.fail(condition, description)` inside the body is a documented runtime annotation in the installed typings (`node_modules/playwright/types/test.d.ts:2421`, `:5494-5503`). Not self-fulfilling: `test-results/` holds exactly those 9 failure dirs and `.last-run.json` is `passed` with no failed tests, and each error-context shows a layout failure matching the annotation (see the un-xfail table below). |
| Hooks in tv/phone are only `data-*` attributes, no visual/behaviour change | pass | 18 assignments, all `dataset.*` writes: `tv.ts:300, 352, 377, 401, 421, 449, 479, 504` (`data-screen`), `tv.ts:695` (`data-player-count`), `tv.ts:1557` (`data-timer`), `tv.ts:1591` (`data-player-name`), `phone.ts:112, 117, 416, 443, 477` (`data-screen`), `phone.ts:355` (`data-timer`), `phone.ts:1212` (`data-player-name`). No `style.css` rule targets those attribute names (only `data-level` exists), and no view script reads them. Both views funnel `.player-name` through one helper (`tv.ts:1588-1594`, `phone.ts:1209-1215`), so the name hook covers lobby rows, chips, scoreboard, podium and standings. |
| No game logic or protocol change; `random` is a test seam like `clock` | pass | `src/server/app.ts:43-44` (option) and `:77` (pass-through); `src/server/rooms.ts:53-54`, `:167`, `:180`, `:461` (option, field, keep, pass to `Game`). `Game` already accepted `random` (`game.ts:290`, `:530` `options.random ?? Math.random`). No edit to `src/shared/protocol.ts`, validation, scoring, timers or frames. |
| Docs updated | pass | `docs/development.md:77-78` (script rows), `:102-132` (run and baseline-update commands, pin + browser cache, fixture pack, determinism, hooks, xfail/baseline plan). Small inaccuracy: Nice-to-have 3. |
| `.gitignore` covers artifacts only | pass | Only `test-results/` and `playwright-report/` added; `tests/ui/*-snapshots/` deliberately not ignored so S26 can commit baselines. |
| Fixture pack has no image questions | pass | `tests/fixtures/questions/lt-basics.json` (2 `multiple_choice` + 1 `fibbage` in Geografija, 1 `multiple_choice` + 1 `true_false` + 1 `fibbage` in Istorija, no `image`). With Istorija unticked the classic pool is exactly 2 questions, which is what makes the podium flow two rounds and terminate. |

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — pending delegator confirmation (not run by the reviewer, no shell).** By inspection nothing should fail: `tests/ui/**/*.ts` is covered by the root `tsconfig.json:14` include, `@playwright/test` 1.65.1 ships its own typings, the DOM lib in the installed TypeScript 7 declares `DOMRectList[Symbol.iterator]` (`lib.dom.d.ts:45496-45498`) so `[...range.getClientRects()]` in `layoutGuard.ts:159` typechecks, `FakeClock` matches `GameClock` (`game.ts:44-48`), and `tsconfig.server.json` does not emit anything from `tests/`, so `dist/server/app.js` is unchanged in shape. `npm test` is unaffected (no spec matches `*.ui.ts`, and the `.gitignore` assertion still holds). The delegator must run all three and confirm exit 0.
2. **The new browser suite runs and passes with `npm run test:ui` — satisfied by the run artefacts.** `test-results/.last-run.json` is `{"status":"passed","failedTests":[]}` and `test-results/` contains error contexts for exactly the 9 `test.fail()` guards and no other test, i.e. 7 tests passed normally + 9 expected failures, which Playwright reports as passed. The scripts and config match R6. The delegator should re-run `npm run test:ui` once before handoff to confirm 16 passed / 0 failed.
3. **Required cases covered — satisfied.** TV lobby with 15 players: `tv.ui.ts:73` (counts and hooks) + `:83`/`:93` (geometry, 1080p and 720p). TV classic question with timer: `:104`/`:116` (4 tiles, `requireTimer`). TV fibbage vote: `:128`/`:136` (16 options, `requireTimer`). TV fibbage reveal: `:145`/`:155` (16 `.fib-option`). TV podium: `:240`/`:248` (2 classic rounds, 15 staggered scorers, `.podium-card`). Phone answer screen: `phone.ui.ts:27` (`requireTimer`, ≥2 answers). Phone co-host lobby: `phone.ui.ts:52` (15 players, promote, `.cohost-start-button`). Six of the listed cases have an un-xfailed 1920x1080 test; all nine xfail guards are known bugs, not missing coverage.
4. **A deliberate long nickname makes the guard fail with a readable message — satisfied.** `tests/ui/guard.ui.ts:9-52` renders a name in a `1.2ch` box plus no timer, runs `collectLayoutReport`/`layoutProblems`/`formatProblems` and asserts on the message text (`player name "BartolomeušasIlgas" … line box`, `missing timer`). This test is intentionally **not** `test.fail()`. The 9 real-app failures independently show the same message quality.

## Must-fix

None. No defect found that blocks the slice or any acceptance criterion. The two things the
delegator still owes are actions, not code: run the four commands (acceptance 1 and 2) and
file backlog ids for the four 720p overflows the suite just measured (see Handoff notes).

## Nice-to-have

1. **The R6 version deviation is not on record anywhere but `docs/development.md`.**
   R6 named `@playwright/test@1.66.1` (or `1.64.0` + `channel: 'chromium'`); the slice pins
   `1.65.1` (`package.json:18`) because the machine cache holds chromium/headless-shell 1255
   (`node_modules/playwright-core/browsers.json`), so the install is a no-op. Good call and
   correctly documented at `docs/development.md:113-115`, but D046 says the choice comes from
   R6, so a one-line note in the slice notes or `docs/backlog.md` ("R6 named 1.66.1; S25 pinned
   1.65.1 to reuse cached rev 1255") keeps the trail intact.
2. **`FakeClock` starts at wall-clock time, so the visible countdown is not deterministic.**
   `tests/ui/harness.ts:29-32` starts at `Date.now()` so `endsAt - Date.now()` reads a real
   remainder; the TV repaints the ring every frame (`tv.ts:1159-1179`, `strokeDashoffset` from
   the real clock) and the phone repaints every 250 ms (`phone.ts:868-891`). Geometry is
   unaffected today, but the S26 pixel baselines will diff on the timer. Decide before those
   baselines are committed: either start the fake clock at a fixed origin and pin the question
   start (so `remaining` is a constant at assert time), or `mask` the `[data-timer]` element in
   `toHaveScreenshot`.
3. **Annotation B-ids cite three closed backlog items and `docs/development.md` lists only
   three ids.** `tv.ui.ts:137` cites `B013` (Done in S15, `docs/backlog.md:76`) and `:156`
   cites `B048` (Done, `docs/backlog.md:50`); `B060` (lobby panel on 1080p, `docs/backlog.md:24`)
   is cited on the question, vote, reveal and scoreboard screens. The "D048/S26 720p audit"
   prefix makes the intent clear, but S26 gets a better brief if the closed ids are dropped and
   the four measured 720p overflows get their own open ids. `docs/development.md:128-129` says
   the guards carry "(B073/B074/B075, S26)" while the code also carries B060/B072/B013/B048 —
   make the doc say "the B-ids of the known D048 bugs (e.g. B073-B075, B060, B072)" or list
   them all.
4. **R6's timer geometry assertion is only half implemented.** `layoutGuard.ts:227-239` requires
   a positive `[data-timer]` box of at least 8x8 px ("missing timer"), but R6 section 4 also
   asked for "timer bar width a large fraction of the viewport and height ≥ 8 px". Today's
   timer is a 120 px ring (`tv.ts:1559-1560`), so a width fraction would fail now — correct to
   defer, but S26 must add it (e.g. `width ≥ 0.5 * viewport.width`) in the same change that
   turns the ring into the D048 bar, while keeping `data-timer` on the bar's container.
5. **`layoutProblems` only inspects the first timer.** `layoutGuard.ts:232` looks at
   `report.timers[0]`; if a future screen carries two `[data-timer]` elements only one is
   measured. `report.timers.filter(...).length === 0` / checking every entry would be sturdier.
6. **Co-host failures are labelled `on waiting`.** The co-host panel lives inside the
   `data-screen="waiting"` section (`phone.ts:117`, `:349`), so the message reads
   `player name "Aleksandra Ilgiauska" occupies 2 line box(es) instead of 1 (box 146x68px on waiting)`.
   A `data-panel="cohost"` hook on `cohostPanel` (`phone.ts:344-347`) — or reporting the panel
   name in `screenLabel` — would point S26 straight at the co-host layout.
7. **Drivers locate controls by Lithuanian copy and join order.** `tv.ui.ts:34`
   (`.category-option` with `hasText: 'Istorija'`), `:41` (`hasText: 'Fibbage'`) and
   `phone.ui.ts:65` (`.cohost-button` `.last()`) depend on label text and on the phone joining
   last. The assertions themselves correctly use `data-*` hooks; for the drivers, selecting the
   co-host row by its nickname (`hasText`) and the category checkbox by its value would not
   break on a copy tweak or a reordered roster.
8. **`test.fail(true, '…')` at the top of the body instead of in the declaration.** Works and is
   documented, but Playwright recommends `test.fail(title, details, body)`; with the runtime form
   the reason only appears as an annotation, not in the test title, so the list reporter output
   shows the test name without the B-id. Cosmetic.
9. **Unscoped count assertion.** `tv.ui.ts:77` and `phone.ui.ts:35`/`:63` query
   `[data-player-count]` without the `[data-screen="lobby"]` prefix that the surrounding
   assertions use. Only one such element exists today; scoping it costs nothing.

## Guards to un-xfail in S26 (the 9 xfail-marked tests)

Measured failures are copied from `test-results/<test>/error-context.md` of the last run. When
S26 fixes the layout, Playwright reports each of these as "passed unexpectedly"; remove the
`test.fail()` line and the test must pass unchanged (no other edit).

| # | Location | Test | Measured failure | Annotation text |
|---|---|---|---|---|
| 1 | `tests/ui/tv.ui.ts:84` (test at `:83`) | TV lobby with 15 long names fits 1920x1080 | page 2680px > 1080px tall; screen `lobby` 2526px > 1080px; all 15 names 4-7 line boxes | `B074/B060/B072: S26 fixes the lobby grid, its height with 15 rows and name wrapping` |
| 2 | `tests/ui/tv.ui.ts:94` (test at `:93`) | TV lobby with 15 long names fits 1280x720 | page 2549px > 720px; screen `lobby` 2395px > 720px; names 2-4 line boxes | `B074/B060/B072: S26 fixes the lobby grid, its height with 15 rows and name wrapping` |
| 3 | `tests/ui/tv.ui.ts:117` (test at `:116`) | TV classic question with timer fits 1280x720 | page 1245px > 720px; screen `question` 1091px > 720px | `D048/S26 720p audit: B060/B072 question screen with 15 player chips` |
| 4 | `tests/ui/tv.ui.ts:137` (test at `:136`) | TV fibbage vote with 16 options fits 1280x720 | page 809px > 720px | `D048/S26 720p audit: B013/B060 vote screen with 16 options` |
| 5 | `tests/ui/tv.ui.ts:156` (test at `:155`) | TV fibbage reveal with 16 options fits 1280x720 | page 836px > 720px | `D048/S26 720p audit: B048/B060 fibbage reveal with 16 options` |
| 6 | `tests/ui/tv.ui.ts:184` (test at `:183`) | TV scoreboard fits 1280x720 with 15 players | page 724px > 720px | `D048/S26 720p audit: B060 scoreboard page height at 720p` |
| 7 | `tests/ui/tv.ui.ts:241` (test at `:240`) | TV podium fits 1920x1080 with 15 players | page 1357px > 1080px; screen `finished` 1203px > 1080px; 3 names 2 line boxes | `B074/B060: S26 fixes the podium and 15-row standings overflow at 1080p` |
| 8 | `tests/ui/tv.ui.ts:249` (test at `:248`) | TV podium fits 1280x720 with 15 players | page 1357px > 720px; screen `finished` 1203px > 720px; 3 names 2 line boxes | `B074/B060: S26 fixes the podium horizontal overflow and name wrapping at 720p` |
| 9 | `tests/ui/phone.ui.ts:57` (test at `:52`) | phone co-host lobby fits 390x844 with a 20-character name | `player name "Aleksandra Ilgiauska" occupies 2 line box(es) instead of 1 (box 146x68px)` | `B075: S26 gives the co-host name the shared one-line name treatment` |

The 7 tests that must keep passing unmodified: `tv.ui.ts:73` (15 players and count),
`:104` (classic question 1920x1080), `:128` (fibbage vote 1920x1080), `:145` (fibbage reveal
1920x1080), `:166` (scoreboard 1920x1080), `phone.ui.ts:27` (phone answer 390x844),
`guard.ui.ts:9` (guard self-check).

## Handoff notes for the delegator

- Run and confirm: `npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui`
  (expect 16 passed, 0 failed; the 9 `test.fail()` guards report as passed and still leave
  error contexts under the gitignored `test-results/`). A second `npm run test:ui` run is the
  cheapest determinism check.
- Four measured 720p overflows from this suite have no open backlog id: question screen
  (1245px), fibbage vote (809px), fibbage reveal (836px) and scoreboard (724px) at 1280x720.
  D048 covers the 720p audit, but adding ids (and citing them in the 4 annotations above)
  gives S26 a concrete checklist.
- No pixel baselines were committed (correct: R6 says after S26). `npm run test:ui:update` and
  the `tests/ui/*-snapshots/` location are documented at `docs/development.md:110-111`,
  `:130-132`.

# S16 round options review

Reviewed the S16 working-tree change against `docs/slices/S16-round-options.md`, `AGENTS.md`
and `docs/decisions.md` (D021, D034, D038), in these files: `src/shared/protocol.ts`,
`src/server/game.ts`, `src/server/rooms.ts`, `src/web/tv/tv.ts`, `src/web/style.css`,
`tests/roundOptions.test.ts` (new), and the changed tests `tests/game.test.ts`,
`tests/fibbage.test.ts`, `tests/imageRound.test.ts`, with `src/server/socketHub.ts`,
`src/server/questions.ts`, `src/web/phone/phone.ts`, `schemas/question-pack.v1.schema.json`,
`package.json`, `docs/development.md`, `README.md` and the other WebSocket tests
(`tests/classicRound.test.ts`, `tests/results.test.ts`, `tests/options.test.ts`,
`tests/fibbageRound.test.ts`, `tests/imageQuestions.test.ts`, `tests/questionLoader.test.ts`)
as reference. Unrelated S14/S15/fix-batch changes are ignored.

I have no shell. I could not run `git status`/`git diff` (so I cannot confirm the changed-file
list or that nothing is staged), and I could not run `npm run typecheck`, `npm test` or
`npm run build` (acceptance 1) or the manual TV run (acceptance 4). Everything below is
static reading of the code and tests.

## What checks out

- **Fisher-Yates with the injected random, deterministic.** `Game.start` shuffles the
  filtered pools through the existing `shuffleList` with `this.random` (`src/server/game.ts:688`,
  `:695`; helper `src/server/game.ts:443-453`). The loop runs `index = n-1 .. 1` with
  `swapWith = Math.min(index, Math.floor(random() * (index + 1)))`, a correct descending
  Fisher-Yates that returns a new array and never mutates the source, so `this.questions` /
  `this.fibbageQuestions` stay in pack order and every game draws a fresh permutation. With
  `random = () => 0.999999` (the identity random the older tests inject) the shuffle is a
  no-op for any realistic pool size (`floor(0.999999 * (index + 1)) === index` up to 999 999
  items), which is why the pre-existing pack-order tests still read in order. Fibbage uses the
  same call, so the random draw is identical for both modes.
- **`difficulty` parsing for classic and fibbage.** `parseDifficulty`
  (`src/server/game.ts:329-333`) accepts only `easy|medium|hard`; it is wired into
  `parseClassicQuestion` (`:350-351`) and `parseFibbageQuestion` (`:405-406`), and the field
  lands on `ClassicQuestion`/`FibbageQuestion` (`:70`, `:92`) and in the returned objects
  (`:371`, `:418`). Every pack in `data/questions/` and the test fixture carries a valid
  `difficulty` (the schema requires it, `schemas/question-pack.v1.schema.json:42,50-53`), so
  no real question is silently dropped by the new rule.
- **Difficulty filtering and empty pool.** `filterQuestionsByDifficulty`
  (`src/server/game.ts:175-182`) returns a copy for `mixed` and filters otherwise; it runs
  after the category filter (`:683-685`, `:690-692`). An empty filtered pool returns `false`
  from `start` without touching the room (`:687`, `:694`), and `RoomRegistry.startGame` turns
  that into `no_questions` on the host socket only (`src/server/rooms.ts:356-365`). The
  classic-only and fibbage-only `no_questions` tests in `tests/classicRound.test.ts:352-386`
  and `tests/options.test.ts:290-294` still describe this path.
- **`questionCount`, `total` and the short-pool case.** `start` borrows
  `shuffleList(pool, random).slice(0, questionCount)` (`src/server/game.ts:688`, `:695`), and
  `total` in the frames is the planned length (`src/server/game.ts:893` classic, `:1066` lie,
  `:1128` vote), so `total = min(questionCount, pool.length)` exactly as the spec says. A pool
  smaller than the requested count still starts and plays what exists — covered by
  `tests/roundOptions.test.ts:259-266` (`questionCount: 20`, pool 2) and documented in the
  `start` JSDoc (`src/server/game.ts:669-675`) and the TV comment (`src/web/tv/tv.ts:227`).
  `advanceAfterReveal` / `advanceAfterFibReveal` compare the next index against the planned
  array length, so the run finishes after the capped count.
- **Validation of the new fields.** `parseStartGameOptions` drops the frame (`null`) for a
  `difficulty` outside `DIFFICULTY_CHOICES` and for a `questionCount` outside
  `QUESTION_COUNTS` (`src/server/game.ts:141-151`), and keeps `mixed`/`10` when the fields are
  missing (`:141`, `:147`, verified by `tests/roundOptions.test.ts:268-288`). `null`, numbers,
  `'Easy'`, `'mixed '`, `10.5`, `'10'`, `0`, `-5`, `7`, `25` are all rejected. `socketHub`
  hands the whole frame object to `RoomRegistry.startGame` (`src/server/socketHub.ts:57-60`),
  which passes it straight to the parser (`src/server/rooms.ts:360`), so the new fields reach
  the validator with no middle layer to update.
- **Protocol surface.** `QuestionDifficulty`, `DifficultyChoice`, `DIFFICULTY_CHOICES`,
  `QUESTION_COUNTS`, `QuestionCount` and `DEFAULT_QUESTION_COUNT` are added
  (`src/shared/protocol.ts:13-21`), `StartGameRequest` carries both optional fields with an
  up-to-date JSDoc (`:125-138`), and `StartGameOptions` makes them required after parsing
  (`src/server/game.ts:107-110`). Both are optional on the wire, so an older TV or a bare
  `{ "type": "startGame" }` still starts the game with the defaults — every existing
  WebSocket test (`classicRound`, `results`, `options`, `fibbageRound`, `imageQuestions`,
  `questionLoader`) sends frames without the new fields and keeps the same expected `total`
  (4 classic questions in the fixture pack, well under the default 10, so nothing is capped).
- **TV lobby selectors.** Difficulty row (`Visa`, `Lengva`, `Vidutinė`, `Sunki`, default
  `mixed`) at `src/web/tv/tv.ts:187-225` and count row (`5`, `10`, `15`, `20`, default
  `DEFAULT_QUESTION_COUNT`) at `:227-255`, both appended to `.lobby-settings` in the existing
  order (`:274`), both carrying `type="button"`, `aria-pressed` and a `.selected` class like
  the mode and duration rows, both living behind a setter that repaints every button so the
  selection cannot desync from the highlight. They travel in `startGame` at
  `src/web/tv/tv.ts:1313-1319`. The reset on return to the lobby sits next to the S09 mode
  reset (`src/web/tv/tv.ts:686-692`), guarded by `previousPhase !== 'lobby'`; `currentPhase`
  starts at `'lobby'` (`:528`), so the initial frame does not reset anything and the defaults
  hold. `playAgain` resets the mode server-side (`src/server/game.ts:718-743`) and the lobby
  frame that follows resets all three selectors on the TV.
- **Styling matches the duration row.** `.difficulty-row`/`.count-row` are grouped with
  `.duration-row`/`.mode-row` (`src/web/style.css:341-348`), the buttons with
  `.duration-button`/`.mode-button` (`:350-365`), the `.selected` state (`:367-374`) and the
  `:focus-visible` outline (`:183-184`). Same pill, height, font and contrast as the existing
  duration buttons, so no new colour or contrast question.
- **Scoring, reveal, fibbage and image flow untouched.** `scoreForAnswer`, `submitAnswer`,
  `endQuestion`, `buildProgress`, `submitLie`, `endLie`, `endVote`, `submitVote`,
  `phoneRevealFor`, `phoneFibRevealFor`, the image `imageReady`/fallback path and the
  `shuffleChoices` helper are unchanged; the image round still opens with `endsAt: null` for
  an image question, and the image tests pin pool order with the identity random
  (`tests/imageRound.test.ts:109-113`), so they still read in pack order. B012 (no truth
  bonus with no lies) is still in place.
- **`game.ts` stays pure.** It imports only `../shared/protocol.js`; no sockets, no fs, no
  timers of its own beyond the injected `GameClock`, and the pool shuffle uses the injected
  `random`. `rooms.ts` keeps owning the sockets and the `no_questions` reply.
- **No dependency or script change.** `package.json` still has the same three dependencies
  and the same scripts; S16 adds no import beyond the already-imported protocol constants.

## Must-fix

None.

## Nice-to-have

1. **Stale `questionCount` after `playAgain`** (`src/server/game.ts:536-542`, `:718-743`). The
   new getter reads `playQuestions`/`playFibbageQuestions`, but `playAgain` resets `mode` to
   `classic` without clearing the two plans, so right after `playAgain` it reports the last
   classic game's capped length rather than anything meaningful. Nothing in `src/` reads it
   (only tests: `tests/game.test.ts:845`, `:860`, `tests/fibbage.test.ts:248`,
   `tests/roundOptions.test.ts:202`, `:213`, `:241`, `:264`), so this is not a defect today;
   a sentence in the getter JSDoc ("of the last started game") or clearing both arrays in
   `playAgain` removes the ambiguity before S17 adds recent-question memory on top.
2. **`Game.start` would return `true` without opening a question for a zero-length plan**
   (`src/server/game.ts:687-695`). The emptiness guards run on the filtered pool, before the
   `.slice(0, questionCount)`; `questionCount: 0` would leave `playQuestions` empty,
   `openQuestionAt(0)` returns early on `source === undefined`, and `start` still returns
   `true` with the phase stuck in `lobby`. `parseStartGameOptions` rejects `0`, so the
   WebSocket path cannot reach it; a future direct `Game.start({ questionCount: 0 })` test
   could. Cheap fix: hold the slice in a local and `if (planned.length === 0) return false;`
   after it, or re-check `QUESTION_COUNTS.includes(questionCount)` inside `start`.
3. **The invalid `difficulty`/`questionCount` drop is pinned only at unit level**
   (`tests/roundOptions.test.ts:268-288`). Acceptance 2 names the unit test, so this is met;
   the server wiring (`parseStartGameOptions` → `null` → no frame, no error, room still in
   `lobby`) is exactly the shape `tests/options.test.ts:286-298` already checks for
   `durationMs`/`mode`. One extra assertion there (or in the new WS block) would cover the
   `socketHub` → `rooms.startGame` hop for the two new fields too.
4. **Stale "lobby settings" comments** (`src/web/style.css:327`, `src/web/tv/tv.ts:124`).
   Both still say the panel holds "round duration and categories" (CSS) / "mode, round
   duration and categories" (TV); S16 adds difficulty and count. One line each keeps the next
   reader from thinking the list is complete.
5. **User-facing docs still describe the pre-S16 lobby** (`README.md:44` lists only
   "žaidimo režimą, klausimo laiką ir kategorijas"; `docs/development.md:171-174` still lists
   S16 under "Planned next"). Both files are outside the S16 scope, so this is a batch item
   rather than part of this change, but the spec's "document that a short pool still starts"
   currently lives only in code comments (`src/server/game.ts:669-675`,
   `src/web/tv/tv.ts:227`). A README line ("pasirenkamas sudėtingumas ir klausimų skaičius;
   jei klausimų mažiau, žaidžiama tiek, kiek yra") would cover the user-facing half.
6. **Lobby height on a 1080p TV now carries two extra selector rows**
   (`src/web/tv/tv.ts:274`, `src/web/style.css:341-374`). The players panel holds five setting
   groups plus up to ten category checkboxes and the start button; each new row is about
   5rem, roughly 10rem more than in S15. `.tv-lobby` uses `flex: 1` with no height lock, so
   the page scrolls rather than clips, but the host may have to scroll to reach
   `Pradėti žaidimą` with many categories ticked. Worth a glance during the acceptance 4
   manual run; if it does overflow, the smallest fix is to shrink the setting-row gap or the
   button `min-height` inside `.lobby-settings`, not to restructure the layout.

## Acceptance verdict

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — not verified (no shell).**
   Nothing I read should break them: the `DIFFICULTY_CHOICES`/`QUESTION_COUNTS` checks in
   `parseStartGameOptions` cast to `readonly unknown[]` so `includes(value)` type-checks under
   `strict`; `tv.ts` imports `DEFAULT_QUESTION_COUNT`, `QUESTION_COUNTS`,
   `type DifficultyChoice` and `type QuestionCount`, all exported by `protocol.ts`;
   `tests/roundOptions.test.ts` imports only symbols that exist (`shuffleList`,
   `parseStartGameOptions`, `createKvizerisServer`), and the pack it writes passes the
   loader's cross-field rules (no `source` needed for `multiple_choice`). The S16 shuffle also
   does not break the untouched suites: `tests/game.test.ts:109-111`,
   `tests/fibbage.test.ts:161-162` and `tests/imageRound.test.ts:109-113` pin pool and choice
   order with the identity random and say so in a comment, and the round tests that do use a
   seeded random only assert permutations. The delegator must run all three commands.
2. **Unit tests — satisfied on reading.** `tests/roundOptions.test.ts:152-288` covers each of
   the four bullets with an injected random: shuffled pool order rather than pack order for
   classic and fibbage (`:153-191`, with a seed asserted to differ from pack order),
   `difficulty: 'hard'` keeping only hard questions in both sets (`:193-219`),
   `questionCount: 5` capping `total` at 5 and finishing after exactly 5 questions
   (`:235-257`), the short pool still starting (`:259-266`), and the invalid/missing
   `difficulty`/`questionCount` parsing rules (`:268-288`). The two `no_questions` cases for an
   emptied difficulty pool are at `:221-233`.
3. **WebSocket test — satisfied on reading.** `tests/roundOptions.test.ts:358-429` writes a
   pack of 6 easy and 3 hard questions, starts with `difficulty: 'easy', questionCount: 5`
   (`:409`), then asserts `index` 0..4, `total === 5`, every prompt in the easy list, no hard
   prompt, `finished` right after the fifth reveal and no sixth `question` frame. The timings
   (`questionDurationMs: 40`, `revealDurationMs: 20`, `scoreboardDurationMs: 20`) keep the run
   around 400 ms inside the 15 s test timeout, and the temp dir is removed in `finally`.
4. **Manual run — not verified (no browser, no shell).** The selector rows and the shipped
   labels are in place (`Visa`/`Lengva`/`Vidutinė`/`Sunki`, `5`/`10`/`15`/`20`), the defaults
   are `mixed` and `10`, and the draw changes on every `startGame` because `shuffleList` runs
   per start against `Math.random` in production. The delegator or the user still has to
   confirm on the TV that a fresh classic game shows a mixed difficulty set and that changing
   the selector changes the draw — plus nice-to-have 6 while there.

## Commands the delegator must run

- `npm run typecheck`, `npm test`, `npm run build` (acceptance 1).
- `git status --short` / `git diff --stat` to confirm the changed-file list is exactly the
  S16 files plus this review, that `package.json`, `schemas/` and `src/web/phone/phone.ts`
  are untouched, and that nothing is staged.
- `git diff -- src/server/game.ts` as a spot-check that the scoring, reveal, fibbage and image
  branches carry no incidental edit beyond the imports, the two parsers, the two filters, the
  `questionCount` getter and `start`.
- A manual `npm run dev` classic game on the TV (acceptance 4): a mixed difficulty set on a
  fresh start, then change difficulty and count and confirm the draw and the
  `Klausimas X iš N` counter follow, and that `Dar kartą?` returns the lobby with `Visa`/`10`
  selected.

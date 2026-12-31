# S14 backlog (game, server, tests) review

Reviewed the uncommitted S14 change against `docs/slices/S14-backlog-game.md`
(authoritative), `AGENTS.md`, `docs/backlog.md` items B002, B004-B012, B016-B018, B037, B038,
B040, B041, `schemas/question-pack.v1.schema.json`, `scripts/questions.mjs` (read only) and
`docs/research/R5-style.md` section 4.

Files inspected: `src/server/questions.ts`, `src/server/game.ts`, `src/server/rooms.ts`,
`src/server/app.ts`, `src/server/socketHub.ts`, `src/shared/protocol.ts`,
`src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/style.css`,
`docs/research/R5-style.md`, `package.json`, `vite.config.ts`, `tsconfig.json`,
`tests/backlogView.test.ts` (new), `tests/heartbeat.test.ts` (new),
`tests/questionLoader.test.ts` (new), `tests/game.test.ts`, `tests/results.test.ts`,
`tests/fibbage.test.ts`, `tests/imageQuestions.test.ts`,
`tests/fixtures/questions/lt-basics.json`, `data/questions/geografija.json`
(geografija-601..603, read only).

I have no shell: I did not run `git status`/`git diff`, `npm run typecheck`, `npm test` or
`npm run build`, and I did not run `questions:check` over `data/questions/*.json`. The
changed-file list is therefore the task's, and the commands to run are in the last section.
Nothing below depends on an unrun command unless it says so.

## Item-by-item check

| B-id | Where the fix is | Covered by |
|---|---|---|
| B002 | `src/server/questions.ts:31-72` (`crossFieldProblem`), `:81-107` (`validPackQuestions`), `:134-142` (`loadQuestions`) | `tests/questionLoader.test.ts:153-205` |
| B004 | `src/server/game.ts:961-962` (`endsAt`), `src/shared/protocol.ts:334-340`, `src/web/tv/tv.ts:1088-1096`, `:1271-1274` | `tests/game.test.ts:511-543`, `tests/results.test.ts:501-541`, `tests/backlogView.test.ts:63-73` |
| B005 | `src/server/game.ts:1257-1272` (`buildProgress`), `src/server/game.ts:869`, `src/web/tv/tv.ts:643-645` | `tests/results.test.ts:413-439`, `:430-439` |
| B006 | `src/server/game.ts:983-985` (scoreboard before phase), `src/web/tv/tv.ts:812-822` | `tests/game.test.ts:546-565`, `tests/backlogView.test.ts:75-86` |
| B007 | `src/web/phone/phone.ts:335-341`, `:853-859` (`hasOwnPlace`) | `tests/backlogView.test.ts:88-100` |
| B008 | `src/server/game.ts:580-590` (`acceptingPlayers`) | `tests/game.test.ts:570-591` |
| B009 | `src/server/game.ts:571-578`, `:1177-1186` (`forgetPreviousRank`) | `tests/game.test.ts:593-619` |
| B010 | `tests/results.test.ts:48-96` (`ManualClock`), `:168-186` (clock forwarded) | the suite runs on the manual clock |
| B011 | `docs/research/R5-style.md:22` (`Taškai` added to the section 4 string list; `Taškai` stays at `src/web/phone/phone.ts:882`) | docs-only, as the spec allows |
| B012 | `src/server/game.ts:1110-1119` (`hasLie`: no lie -> no truth bonus for anyone) | `tests/fibbage.test.ts:440-464` |
| B016 | `src/server/app.ts:38-40`, `:139-144`, `:175-204` (`startHeartbeat(interval, timeout)`) | `tests/heartbeat.test.ts:68-146` |
| B017 | `src/web/tv/tv.ts:812-822` + `:1277-1282` (`isFinalScoreboard`) | `tests/backlogView.test.ts:75-86` |
| B018 | `src/web/style.css:1455-1461` (only `.answer-button.is-pressed` left) | `tests/backlogView.test.ts:102-108` |
| B037 | `src/server/app.ts:36-37`, `:73` (forwarded to `RoomRegistry`) | `tests/imageQuestions.test.ts:329-375`, `:377-410` |
| B038 | `src/shared/protocol.ts:229-233`, `src/server/rooms.ts:99-110`, `src/web/phone/phone.ts:6`, `:243` | `tests/imageQuestions.test.ts:215-232`, `tests/results.test.ts:491-493` |
| B040 | `src/web/tv/tv.ts:486-487`, `:704-707`, `:1262-1264` | `tests/backlogView.test.ts:52-61` |
| B041 | `src/server/socketHub.ts:67-70`, `src/server/rooms.ts:376-386` | `tests/imageQuestions.test.ts:348-360` |

### Cross-field rules: loader vs CLI validator

`questionCrossFieldProblems` in `scripts/questions.mjs` is the reference. The runtime
`crossFieldProblem` (`src/server/questions.ts:31-72`) matches it rule for rule:

- category is a key of the pack's `categories` (`questions.ts:37-43` vs `questions.mjs:112-121`).
  The loader is slightly stricter on purpose: a missing or non-object `categories` map, or a
  non-string `category`, is also a problem, because the runtime never runs the JSON Schema
  (the schema makes both required: `schemas/question-pack.v1.schema.json:7`, `:42-47`).
- `id` unique inside the pack (`questions.ts:88-95` vs `questions.mjs:210-222`).
- `answers[0]` in `choices` for `multiple_choice`/`true_false`, same `CHOICE_TYPES` list
  (`questions.ts:18`, `:55-61` vs `questions.mjs:22`, `:130-137`).
- fibbage: prompt contains `___` and no `choices` (`questions.ts:44-50` vs `:123-128`).
- image: `media.image` non-empty string and `source` object (`questions.ts:62-71` vs `:139-147`).

The only intentional divergence is that the CLI reports the category rule only when
`categories` exists and `category` is a string, because the schema reports the rest, while the
loader has to stand alone.

### Purity, protocol and dependencies

- `src/server/game.ts` stays pure: the only `Date.now()`/`Math.random()`/`setTimeout` calls are
  inside `systemClock` (`:44-50`) and the constructor defaults (`:471-472`). Every deadline and
  timer in the changed code goes through `this.clock` (`:961`, `:1112`).
- `src/shared/protocol.ts` changes only the two named items: `ScoreboardMessage.endsAt`
  (B004, `:336-339`) and `PhoneQuestionMessage` moved in from `rooms.ts` (B038, `:229-233`,
  the same `Omit<QuestionMessage, 'prompt' | 'imageUrl' | 'imageAlt'>`). No other frame, field
  or error code moved, and `rooms.ts` no longer declares `PhoneQuestionMessage`.
- `package.json` `dependencies`/`devDependencies` look unchanged (inter, qr, ws / ajv,
  ajv-cli, typescript, vite, vitest, @types). `autoPong`, which `tests/heartbeat.test.ts:84`
  relies on, is already in the pinned `ws` 8.23.4 and in `@types/ws`
  (`node_modules/@types/ws/index.d.ts:262`), so no dependency bump was needed.
- No changes to `scripts/`, `schemas/` or `data/questions/` were expected in this slice; the
  only docs edit is `docs/research/R5-style.md:22` for B011.

## Must-fix

None. I found no defect that breaks a named backlog item, the protocol, the server-authority
rules, or a slice acceptance criterion.

## Nice-to-have

1. **B002 — a question without a usable `id` is kept silently and counted in `/api/info`.**
   `src/server/questions.ts:88-95`: the duplicate check and the warning label both hang off
   `id !== null`, and `crossFieldProblem` (`:31-72`) has no `id` rule, so a question whose
   `id` is missing, empty or not a string passes the loader, is pushed into `valid`, and is
   then dropped anyway by `parseClassicQuestion`/`parseFibbageQuestion`
   (`src/server/game.ts:303`, `:355`) with no warning. Effect: `questionCount` from
   `loadQuestions` (`src/server/questions.ts:134-142`) can be higher than the number of
   playable questions, and that question vanishes without the one warning per skipped
   question the spec asks for. The CLI catches this case through the schema's
   `required: ["id"]`. Small fix: add
   `if (typeof record.id !== 'string' || record.id === '') return 'question needs a non-empty id';`
   at the top of `crossFieldProblem`, so the existing warn-and-skip path covers it.

2. **B002 — a pack whose `categories` map is unusable logs one warning per question.**
   `src/server/questions.ts:36-43`: when `readCategories` returns `null`, every question of
   that pack fails the category rule, so a 600-question pack logs 600 boot warnings for one
   pack-level defect. Small fix: when `categories === null`, log one pack-level warning
   (`Skipping pack <name>: missing categories map`) and return an empty list. Related and
   pre-existing: a pack file that is not valid JSON still throws at boot through the
   `JSON.parse` at `src/server/questions.ts:116`, and B002 does not cover it; worth one line
   in the result so nobody assumes it is handled.

3. **B004 — the scoreboard deadline is a server-clock value the TV compares with its own
   clock.** `src/web/tv/tv.ts:1093` (`scoreboardRemainingMs(current, Date.now())`) against
   `src/server/game.ts:961` (`this.clock.now() + this.scoreboardDurationMs`). A TV browser on
   another machine with a skewed clock shows the wrong remainder. This is exactly how the
   question timer already works (`tv.ts:1045`), so it is consistent and not a regression;
   worth a sentence in the result, or a `now` field on the frame later if it ever bites.

4. **B040 / B004 / B005 — the TV wiring is asserted only through the extracted helpers.**
   `tests/backlogView.test.ts` proves `questionAwaitsReady`, `scoreboardRemainingMs` and
   `isFinalScoreboard`; it does not prove that `showScreen` (`tv.ts:487`),
   `handleQuestionReady` (`tv.ts:707`), `startScoreboardCountdown` (`tv.ts:1088`) or the
   `progress` reset (`tv.ts:645`) actually use them, and the TV side of B005 has no assertion
   at all. The repo has no DOM test setup, so this is reasonable; if a cheap check is wanted,
   a source-text assertion needs no new dependency (the B018 test already does that).
   Otherwise say in the result that the TV half of B004/B005/B040 was verified by reading only.

5. **B005 — the TV shows `Atsakė 0 iš 0` for one frame.** `src/web/tv/tv.ts:645` resets the
   counter and `:655` renders it before the server's opening `progress` frame
   (`src/server/game.ts:869`) arrives. It is honest — the TV cannot know the participant
   count, because `PlayerView` carries no participant flag — and it lasts one frame.
   Cosmetically the counter would read better hidden until the first `progress` frame.

6. **B038 — the phone's narrow frame is enforced at compile time only.** The runtime guard is
   `phoneQuestion` (`src/server/rooms.ts:99-110`, an explicit field list), which is correct;
   the type move itself is not observable at run time. `tests/imageQuestions.test.ts:215-232`
   and `tests/results.test.ts:491-493` already assert the absence of `prompt`/`imageUrl`/
   `imageAlt` on every phone frame. Nothing to change; just name B038 in the result as a
   protocol + typing move whose behaviour the existing frame assertions cover.

7. **B011 / B012 — the two choices the spec asks the result to name.** `Taškai` is now in
   `docs/research/R5-style.md:22` (docs-only, as allowed). The B012 rule ("no lie -> no truth
   points for anyone") is recorded only in the code comment at
   `src/server/game.ts:1110-1111` and in the test title; it belongs in the worker's
   `ASSUMPTIONS`, or in a `docs/decisions.md` entry written by the delegator, since
   `docs/decisions.md` is off-limits to subagents.

8. **Backlog bookkeeping, for the delegator.** `docs/backlog.md` still lists B002, B004-B012,
   B016-B018, B037, B038, B040 and B041 under "Open", although the file's own convention is to
   move a fixed item to "Done" with the slice that fixed it. `docs/backlog.md` is not in this
   slice's `SCOPE`, so not touching it was correct; move the seventeen items in the commit
   handoff, and note there that B039, B042 and the S15/S22/S23 items are untouched.

## Acceptance criteria (spec section "Acceptance")

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — NOT VERIFIED by me.**
   Static reading found no type error in the new or changed code: `tsconfig.json` includes
   `tests/**/*.ts`; the new tests import `.js` specifiers from `src/web/*` exactly as
   `tests/sound.test.ts:14` already does; and `src/web/tv/tv.ts` / `src/web/phone/phone.ts`
   touch no DOM at module scope (everything lives inside the `mount*View` functions, and the
   three exported helpers are pure), so importing them in the Node test environment is safe.
   The three commands must still be run by the delegator (see below).
2. **Each named backlog item is fixed and covered by a test (or named as docs-only) — MET.**
   All seventeen items are fixed at the locations in the table above, and each has a test or
   a doc line: B011 is docs-only by the spec's own exception, B017 has both a code fix and a
   test. The residual gaps are items 1, 2 and 4 of "Nice-to-have"; none of them leaves a
   named backlog item unfixed.
3. **A boot test with a malformed pack question shows the loader keeps serving the valid
   questions — MET.** `tests/questionLoader.test.ts:62-151` builds one pack with two valid
   questions and one question per cross-field rule; `:153-205` boots a real
   `createKvizerisServer` on it and asserts exactly 7 `Skipping malformed question` warnings,
   `/api/info` `questionCount === 2`, then plays a question over `/ws` and checks the served
   prompt and `total === 1`. That fails if the loader stops filtering, if it drops a valid
   question, or if it warns more than once per skip.
4. **The heartbeat test runs in under 2 s and leaves no open handles — MET by reading, pending
   a run.** `tests/heartbeat.test.ts:68-146` uses the 100 ms/50 ms pair
   (`app.ts:38-40`, `:139-144`), a raw `ws` client with `autoPong: false` (`:84`), and asserts
   `closeCode === 1006` (`:123`), `pingsSeenBySilent >= 1` (`:124`) and
   `elapsedMs < 2000` (`:125`), with a 5000 ms vitest timeout for a slow machine. Both timers
   in `startHeartbeat` are `unref`'d and cleared on `close` (`app.ts:187-191`, `:198`,
   `:201-204`), and the player grace timer and the room idle timer are `unref`'d too
   (`rooms.ts:500`, `:655-656`); the test terminates every socket before `server.close()`.

## Commands for the delegator to run

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npx vitest run tests/heartbeat.test.ts` — confirms acceptance 4 (under 2 s, no
  open-handle warning from vitest).
- `npm run questions:check -- data/questions/gamta.json data/questions/geografija.json data/questions/istorija.json data/questions/kinas.json data/questions/kultura.json data/questions/lietuva.json data/questions/menas.json data/questions/mokslas.json data/questions/pasaulis.json data/questions/sportas.json`
  — `questions:check` runs the same cross-field rules (`scripts/questions.mjs:103-149`) the
  new loader runs, so a clean result proves the ten shipped packs lose no question at boot;
  then boot the server once and confirm no `Skipping malformed question` line appears.
- `git diff package.json src/shared/protocol.ts` — confirm, as I could not, that no dependency
  was added and that the only protocol edits are `ScoreboardMessage.endsAt` and
  `PhoneQuestionMessage`.

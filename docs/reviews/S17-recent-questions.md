# S17 recent-questions review

Reviewed the S17 working-tree change against `docs/slices/S17-recent-questions.md`,
`docs/decisions.md` (D039) and `AGENTS.md`, in these files: `src/server/game.ts`,
`src/shared/protocol.ts`, `tests/recentQuestions.test.ts` (new), with
`src/server/rooms.ts`, `tests/results.test.ts`, `tests/game.test.ts`,
`tests/roundOptions.test.ts` and the other WebSocket tests as reference on how a Game is
created, started and restarted.

I have no shell. I could not run `git status`/`git diff` (so I cannot confirm the exact
changed-file list or that nothing is staged) and I could not run `npm run typecheck`,
`npm test` or `npm run build` (acceptance 1). Everything below is static reading of the code
and the tests. All commands in `docs/slices/S17-recent-questions.md` acceptance 1 must still
be run by the delegator.

## What checks out

- **Constant exported and enforced.** `RECENT_QUESTION_LIMIT = 20` is exported from
  `src/shared/protocol.ts:31` with a comment that it never travels to clients; the only
  consumer is `rememberQuestion` (`src/server/game.ts:929-931`), which trims the front of the
  list whenever it exceeds the limit. `tests/recentQuestions.test.ts:200` pins the value.
- **Per-room, in-memory, newest-last ring buffer.** `recentQuestions: string[]`
  (`src/server/game.ts:520`) is an instance field of `Game`, so every new room starts empty
  (`RoomRegistry.createRoom` builds a fresh `Game`, `src/server/rooms.ts:414-427`) and the
  registry keeps no recent state of its own. `rememberQuestion` (`src/server/game.ts:924-932`)
  moves a repeated id to the newest position and pops the oldest past the cap, so the list
  stays duplicate-free, newest last and at most 20 long. Nothing on disk, no global list.
- **Survives `playAgain` and is shared by both modes.** `playAgain` (`src/server/game.ts:737-760`)
  resets players, scores and phase but does not touch `recentQuestions`. One array serves both
  `openQuestionAt` (classic, `src/server/game.ts:938`) and `openLieAt` (fibbage,
  `src/server/game.ts:1115`), and both draws exclude from that same array in `drawQuestions`.
- **Exclusion then oldest-first relaxation, only when the pool is too small.**
  `drawQuestions` (`src/server/game.ts:907-922`) builds the S16 pool first (category and
  difficulty filters in `start`, `src/server/game.ts:699-715`), computes
  `needed = min(questionCount, pool.length)` exactly as the spec words it, filters out the
  recent ids, and only while `available.length < needed` shifts the oldest id off the front
  (`shift()` = oldest first, since the newest is pushed last) and re-filters. The loop always
  terminates with `available = pool.length >= needed`, so a small pool never refuses to
  start; the rewording of the `start` JSDoc (`src/server/game.ts:685-692`) matches.
- **Recording on open.** Both `openQuestionAt` (`src/server/game.ts:938`) and `openLieAt`
  (`src/server/game.ts:1115`) call `rememberQuestion(source.id)` as the question/lie phase
  opens, before any frame is emitted — so an image question that waits for `imageReady` is
  still remembered, and a relaxed id is only re-remembered when it is actually shown again.
- **Nothing reaches clients.** `QuestionMessage`/`LieMessage`/`ProgressMessage`
  (`src/shared/protocol.ts:229-243`, `:285-292`, `:263-269`) carry no question id, and no
  server module serialises the `Game` object itself (`src/server/rooms.ts:83` only sends
  protocol frames, `src/server/app.ts:112` returns `{ roomCode, lanUrl, questionCount }`).
  `recentQuestionIds` (`src/server/game.ts:555-557`) returns a copy and is read only by the
  unit tests. The new unit test asserts no id and no `recent` substring in every emitted
  event (`tests/recentQuestions.test.ts:273-278`), and the WS test asserts it over every raw
  TV and phone frame (`tests/recentQuestions.test.ts:436-439`).
- **Determinism.** The draw consumes only the injected `this.random` through the existing
  `shuffleList` (`src/server/game.ts:921`, helper `:445-454`); the relaxation order is a pure
  function of the recent list, `rememberQuestion` uses no random or clock, and the tests
  inject `seededRandom` plus a `FakeClock`. No `Math.random`, no `Date.now` in the new code.
- **Scope.** The protocol change is the constant and its comment only; no client code, no
  frame shape, no dependency and no unrelated feature moved. `tests/results.test.ts:344-374`
  plays a second 4-question game in the same room and still expects `total: 4` — the
  relaxation path keeps that green because `needed = min(10, 4) = 4`.

## Must-fix

None.

## Nice-to-have

1. `src/server/game.ts:913-921` — the draw mutates the room's memory as a side effect: the
   relaxation `shift()`s ids off `this.recentQuestions` before the new game has recorded
   anything. A draw that relaxed ids and then did not end up opening a question would forget
   them. Corrective suggestion: work on a local copy (`const recent = [...this.recentQuestions]`),
   relax the copy, and write the relaxed list back only after `shuffleList` succeeds. Small
   and contained; today no failure path follows a successful draw, so this is hygiene.
2. `src/server/game.ts:915-920` — relaxation drops the oldest recent ids even when they are
   not in the current pool: drawing a short fibbage pool can forget classic ids, and a
   category/difficulty-filtered pool can forget ids that were filtered out for another reason.
   If that memory should survive, skip ids that are not in `pool` while relaxing (only drop an
   id when it actually unblocks `needed`). D039 is worded loosely enough that either is
   acceptable, so keep whichever the delegator prefers and document it.
3. `src/server/game.ts:915-920` — the loop re-filters the whole pool for every dropped id,
   which is O(recent × pool). With 20 ids and quiz-sized packs it is invisible, but a
   `Set` of pool ids and an incremental count reads more directly.
4. `src/server/game.ts:555-557` — `recentQuestionIds` is a public getter that exists for
   tests. Mark it `@internal` in the JSDoc so nobody mistakes it for a supported seam, or
   move that assertion to a narrower hook if `Game`'s surface should stay small.
5. `tests/recentQuestions.test.ts:223-251` — the shared-list test covers classic → fibbage,
   but nothing exercises the relaxation loop inside a fibbage draw (a fibbage pool smaller
   than `questionCount` after classic ids were remembered). One short case would cover the
   second half of the fibbage path.

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0** — **not verified by me** (no
   shell). The delegator must run all three; the change is type-clean by reading (only a new
   constant, a `string[]` field, two private methods and a getter), but that is not proof.
2. **Unit tests (no repeat after `playAgain`, 6-question pool with `questionCount: 5` still
   starts, cap 20, no id leak)** — **satisfied by static reading** of
   `tests/recentQuestions.test.ts:150-279`. The 12-question pool case asserts the two games
   are disjoint; the 6-question case asserts `secondIds` is exactly the pool without the
   single newest id (proving four-oldest relaxation, oldest first); the 30-question case
   asserts the list equals the last 20 shown ids and excludes game 1's newest; the event
   serialisation check proves no id and no `recent` field is emitted. Depends on acceptance 1
   actually passing.
3. **WS test (two games in one room share no id while enough questions exist)** —
   **satisfied by static reading** of `tests/recentQuestions.test.ts:352-445`: one TV, one
   phone, a 12-question pack, two 5-question games over `startGame`/`playAgain`/`startGame`
   with 7 questions still available for game 2, plus a raw-frame check that no question id or
   `recent` substring is ever sent to either socket.

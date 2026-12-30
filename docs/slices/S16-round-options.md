# S16: Round options — random draw, difficulty and question count

## Goal

Make the question draw random and let the host choose the difficulty and the number of
questions in a round. Today the game walks the filtered pack in file order, so every game
starts with the same easy questions, and a round plays every question of the chosen
categories.

## Scope

`src/shared/protocol.ts`, `src/server/game.ts`, `src/server/rooms.ts`, `src/web/tv/tv.ts`,
`src/web/phone/phone.ts` (only if the round total display needs it), `src/web/style.css`,
`tests/`.

## Inputs

- `docs/decisions.md` D034 (lobby options), D038 (this slice), D021.
- `docs/slices/S07-options-feedback.md`, `docs/slices/S09-fibbage.md`.
- Current seams: `parseStartGameOptions`, `Game.start`, `openQuestionAt`, `openLie`,
  `openVote` in `src/server/game.ts`; the TV lobby in `src/web/tv/tv.ts`; `startGame` in
  `src/server/rooms.ts`.

## Constraints

- **Random draw.** At `start`, shuffle the filtered question pool with the injected
  `random` (Fisher-Yates, like `shuffleList`) for classic and fibbage alike. Every game is
  then a random mix of types and difficulties instead of pack order. Keep the shuffle
  deterministic for tests via the injected random.
- **Difficulty.** New `startGame` field `difficulty?: 'mixed' | 'easy' | 'medium' | 'hard'`
  (missing = `mixed`, play everything). When `easy`/`medium`/`hard`, filter the pool to
  questions with that `difficulty` (packs carry it on every question; add it to
  `ClassicQuestion`/`FibbageQuestion` parsing). An invalid value drops the frame as today;
  an empty filtered pool answers `no_questions` as today.
- **Question count.** New `startGame` field `questionCount?: number`, one of
  `QUESTION_COUNTS = [5, 10, 15, 20]` (default `10`). Borrow up to that many questions; the
  game plays `min(questionCount, pool.length)` and then finishes. `total` in the question
  frames equals the number actually planned for the game. Validation: a value outside the
  list drops the frame.
- **TV lobby.** Add two selector rows styled like the duration row: difficulty
  (`Visa`, `Lengva`, `Vidutinė`, `Sunki`; default `Visa`) and question count
  (`5`, `10`, `15`, `20`; default `10`). Both travel in `startGame`; reset to defaults on
  `playAgain`/return to lobby like the mode.
- Keep the existing `durationMs`/`categories`/`mode` behaviour; a filtered pool smaller
  than the requested count still starts (plays what exists) — document that.
- No changes to scoring, reveal, fibbage rules or image flow.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests (injected random): the started pool order is the shuffled order, not pack
   order; `difficulty: 'hard'` keeps only hard questions for classic and fibbage;
   `questionCount: 5` caps `total` at 5 and the game finishes after 5 questions;
   invalid `difficulty`/`questionCount` frames are dropped; missing fields keep
   mixed/10.
3. WS test: start a classic game with `difficulty: 'easy', questionCount: 5` and confirm
   every question shown is easy and the run finishes after 5.
4. Manual: a fresh classic game shows a mixed difficulty set; changing the selector changes
   the draw.

## OUT OF SCOPE

Recent-question memory (S17), co-host (S18), phone prompt (S19), content.

## RETURN

`AGENTS.md` result format with the new Lithuanian labels listed and the defaults stated.

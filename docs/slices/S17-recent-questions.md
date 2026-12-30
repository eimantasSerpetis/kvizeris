# S17: Recent-questions memory

## Goal

Questions shown recently must not appear in the next game in the same room: keep a list of
the last 10-20 question ids and exclude them from the next draw.

## Scope

`src/server/game.ts`, `src/shared/protocol.ts` (constant only), `tests/`.

## Inputs

- `docs/decisions.md` D039.
- `docs/slices/S16-round-options.md` (shuffle + questionCount land before this).

## Constraints

- Constant `RECENT_QUESTION_LIMIT = 20` (exported). The Game keeps per-room, in memory, the
  ids of the most recently shown questions (ring buffer, newest last, at most 20), across
  games and across `playAgain`; a new room starts empty. No disk persistence.
- At `start`, build the pool as in S16 and then remove questions whose id is in the recent
  list. If what remains is smaller than `min(questionCount, pool size)`, drop the oldest
  recent ids one by one until enough remain (never refuse to start because of history).
  Record each shown question's id when it opens.
- Works for classic and fibbage (one shared list). The recent list never goes to clients
  (no protocol frame carries it); phones/TV frames unchanged.
- `random`/clock checks stay deterministic in tests.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests: play a 5-question game, `playAgain` and play a second game -> no id from
   game 1 repeats; with a pool of exactly 6 questions and `questionCount: 5`, the second
   game still starts (relaxes the oldest ids instead of failing); the list caps at 20; ids
   never leak to clients.
3. WS test: two games in one room share no question id while enough questions exist.

## OUT OF SCOPE

Persistence across server restarts, a global cross-room list, UI for the history.

## RETURN

`AGENTS.md` result format.

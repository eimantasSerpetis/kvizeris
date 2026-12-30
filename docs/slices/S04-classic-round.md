# S04: Classic round loop

## Goal

A full classic quiz run: the host presses `Pradėti žaidimą` on the TV, every question opens
on the TV with a countdown and answer tiles, each phone shows only answer buttons, the
server accepts the first answer per player until the deadline, scores correct answers
faster-is-more, and the TV shows the correct answer with points. Works with the seed pack
(its `multiple_choice` and `true_false` questions).

## Scope

`src/server/` (game state machine, scoring, protocol handling), `src/shared/protocol.ts`,
`src/web/tv/`, `src/web/phone/`, `src/web/` shared components and CSS, `tests/`.

## Inputs

- `docs/decisions.md`: D002, D006, D016, D020, D021, D031.
- `docs/research/R5-style.md` sections 1, 3, 4 (TV/phone split, screens, strings, pacing).
- `docs/slices/S03-rooms.md` for the protocol and room model already in place.

## Constraints

- Phases in the room state: `lobby` -> `question` -> `reveal` -> `question` ... -> `finished`.
  The `room` broadcast carries `phase`, `code`, `players[]` (each with `number`, `nickname`,
  `score`, `connected`, `color`, `shape`) and `maxPlayers`.
- Classic question set: every question in the loaded pack whose `type` is `multiple_choice`
  or `true_false`, in pack order. The seed pack's 2 fibbage questions are skipped. A pack
  with no classic question is an error shown on the TV, the room stays in `lobby`.
- TV -> server: `startGame {}` (only valid in `lobby`, only from the host socket; ignored
  otherwise). Server -> all: `question { index, total, questionType, prompt, choices, endsAt }`
  (the field is `questionType` because `type` is the frame discriminator). Phones get the
  same frame with `prompt` omitted and `choices` present so they can label buttons.
  `choices` is the question's `choices` shuffled server-side per question; the correct one
  is never sent to phones; the TV gets the same shuffled array plus `correctIndex` only in
  the reveal. `endsAt` is `Date.now() + durationMs` with `durationMs = 20000`.
- Phone -> server: `answer { index, choice }`, `choice` is a 0-based index into the
  `choices` shown. Reject silently (no score change, no state change, no error frame) when:
  the index is not the current question, the phase is not `question`, `Date.now() > endsAt`,
  the player already answered, or `choice` is not a valid index. The first accepted answer
  stands.
- Server -> TV: `progress { answered, total }` when a question opens and after every
  accepted answer.
- Question ends when the timer expires or every connected player answered, whichever comes
  first. A phone that drops while others finish loses the rest of the window (recorded
  assumption). Server then sends the full `reveal { index, correctIndex, choices, counts,
  points }` to TV sockets only, and `{ type: 'reveal', index }` to phones:
  `counts` = answers per choice index, `points` = map of `playerId` -> points gained this
  question (0 for wrong, absent or abandoned). Reveal lasts 5 s, then the next question or
  `finished`.
- Scoring (server only): correct -> `500 + round(500 * remaining / durationMs)` where
  `remaining = max(0, endsAt - answeredAt)`, so 500..1000 points; wrong or no answer -> 0.
  Points are added to `player.score` immediately on accept; `reveal` carries the delta.
- The server ticks with its own timers; client clocks are only for display. A client that
  reloads mid-question gets the current state from the `room`/`question` messages (TV) or
  the phone's answer screen if it has not answered.
- TV question screen: question text, `Klausimas N iš M`, countdown ring (CSS, driven from
  `endsAt`), answer tiles in a grid, `Atsakė K iš N`. Phone question screen: answer buttons
  only — the prompt and choices text are not repeated (R5: numbers/letters are fine on the
  buttons, but the choice text must be shown to answer a `multiple_choice` question; this
  is the one exception to R5 section 1 and is allowed). After answering:
  `Atsakymas priimtas` and a disabled button. No answer text on the phone in `reveal`.
- TV reveal screen: correct tile highlighted in green with a tick, wrong picks dimmed,
  `Teisingas atsakymas` and the points each answering player gained.
- Lithuanian strings from R5 section 4 only; any new string must match that tone and be
  listed in the result. D004: code and comments English.
- All rendering via `textContent` / Preact text nodes, no `innerHTML` with player data.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests on the pure game module (`src/server/game.ts`, no sockets, injected clock):
   - scoring: answered at t=0 of 20000 gives 1000, at the deadline gives 500, wrong gives 0;
   - the same player answering twice keeps the first answer and the first score;
   - an answer after `endsAt` or in `reveal` is ignored;
   - question ends early when all connected players answered;
   - the question list skips fibbage questions; choices are a permutation of the source
     choices and the correct choice text is preserved;
   - answers from a player who disconnected before the deadline are still counted (score
     applied at accept time).
3. WebSocket integration test (using the real server on an ephemeral port with the `ws`
   client, 1 host + 2 players): a full round over the seed pack goes `lobby -> question ->
   reveal -> ... -> finished`, the reveal's `correctIndex` points at `answers[0]`, and the
   two players end with different scores when one answered faster.
4. Manual: `npm run dev`, host on TV, two phones join, `Pradėti žaidimą`, answer on both
   phones, see the reveal with points, next question advances automatically, the run ends
   after the 4 classic questions.

## OUT OF SCOPE

Scoreboard between rounds and podium (S05), fibbage-style mode (S06), images, audio, fonts,
sound, question authoring CLI, results persistence.

## RETURN

`AGENTS.md` result format with the commands and their output lines, and a list of any new
Lithuanian strings added.

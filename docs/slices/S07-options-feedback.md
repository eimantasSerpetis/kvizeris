# S07: Game options and feedback

## Goal

The host can pick the round duration and the categories on the TV before starting; while a
question runs, the TV shows a bubble for every player that lights up when they answer; the
phone shows the time left at the top and its nickname at the bottom, and at the reveal the
phone says whether that player was right and how many points they got.

## Scope

`src/server/game.ts`, `src/server/rooms.ts`, `src/shared/protocol.ts`, `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `src/web/style.css`, `tests/`.

## Inputs

- `docs/slices/S04-classic-round.md` updated protocol (`questionType`, phone `reveal` is
  index only today, `progress`), `docs/slices/S05-results.md`, `docs/research/R5-style.md`
  sections 3 and 4, `docs/decisions.md` (D002, D006, D021, D031).

## Constraints

- `startGame { mode?, durationMs?, categories? }` from the host socket in `lobby` only.
  `durationMs` must be one of `10000`, `20000`, `30000`, `45000`; missing -> `20000`;
  anything else is ignored (frame dropped). `categories` is an array of category slugs from
  the loaded pack; missing or empty means all categories. Unknown slugs are ignored. The
  classic question set is filtered to questions whose `category` is in the chosen set.
- If the filtered set has no classic question (or none in the chosen categories), the
  server sends the host `error { code: 'no_questions' }` and the room stays in `lobby`; the
  TV shows `Pasirinktose kategorijose nėra klausimų` in Lithuanian.
- The TV lobby shows a settings row above `Pradėti žaidimą`: `Trukmė` with four buttons
  `10 s`, `20 s`, `30 s`, `45 s` (20 s selected by default) and `Kategorijos` with a
  checkbox per category in the pack, labelled with the Lithuanian label from the pack's
  `categories` map, all checked by default. Changing them changes nothing until start.
- `progress` gains `answeredIds: string[]` — the ids of participants who have answered the
  current question (not spectators, not disconnected ghosts).
- TV question screen keeps `Atsakė K iš N` and adds a bottom row of player bubbles: one
  chip per participant with number badge and nickname; unanswered chips dimmed, answered
  chips lit with a check mark, using the player's hue. Chips are text nodes, no innerHTML.
- Phone question screen: time left at the top in seconds (from `endsAt`, updated about four
  times a second, never below 0), the player's normalized nickname at the bottom, answer
  buttons in the middle. Time display must not use the server for ticking.
- Phone `reveal` becomes `{ type: 'reveal', index, correct, points, correctText }` — only
  that player's own result: `correct` boolean, `points` gained (0 if wrong or none),
  `correctText` the correct choice text (Lithuanian, from the pack, never a player string).
  The TV keeps the full reveal with `correctIndex`, `counts` and the `points` map. During
  the 5 s reveal the phone shows `Teisingai` (green) and `+N` or `Neteisingai` (red) with
  the correct answer text.
- Spectators get no `question` and no phone `reveal`.
- New Lithuanian strings: `Trukmė`, `Kategorijos`, `Teisingai`, `Neteisingai`,
  `Pasirinktose kategorijose nėra klausimų`. List any others in the result.
- Keep `game.ts` pure with an injected clock so tests drive options, progress and phone
  reveals.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests: duration validation (each allowed value, default, bad value dropped);
   category filtering (subset, all, unknown slug ignored, empty result -> `no_questions`);
   `answeredIds` in progress after one and after two answers, excludes spectators; phone
   reveal payload has only `correct`, `points`, `correctText`, never `correctIndex`.
3. WS integration test: host starts with `durationMs: 10000` and one category; the first
   `question` reaches the TV with `endsAt - now <= 10000`, phones receive the phone reveal
   with `correct` true/false and `correctText`, and none of their frames contains
   `correctIndex`.
4. Manual: TV lobby shows duration buttons and category checkboxes; pick one category, start,
   see player bubbles light up as each phone answers; phone shows time left at top,
   nickname at bottom, and `Teisingai`/`Neteisingai` with points at reveal.

## OUT OF SCOPE

Sounds and colour-changing timer ring (S08), look restyle (S06), fibbage (S09), question
authoring, images.

## RETURN

`AGENTS.md` result format with commands, output and new Lithuanian strings.

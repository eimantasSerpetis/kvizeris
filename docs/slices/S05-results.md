# S05: Scoreboard and podium

## Goal

Between questions the TV shows a scoreboard of the top players with movement arrows, and at
the end of the game the TV shows a podium with the winner and the full list, while each
phone shows its own place and score. The host can start another game in the same room
without players rejoining.

## Scope

`src/server/` (phase handling for scoreboard/podium/play again), `src/shared/protocol.ts`,
`src/web/tv/`, `src/web/phone/`, CSS, `tests/`.

## Inputs

- `docs/decisions.md`: D002, D019, D021, D031.
- `docs/research/R5-style.md` sections 2, 3, 4 (scoreboard, podium, strings, palette).
- `docs/slices/S04-classic-round.md` for the phases, scoring and protocol already in place.

## Constraints

- Phases become `lobby -> question -> reveal -> scoreboard -> question ... -> finished`
  where `scoreboard` follows every reveal except the last, and `finished` shows the podium.
  Reveal stays 5 s; `scoreboard` lasts 6 s; `finished` lasts until the host acts.
- Server -> all, at `scoreboard` and `finished`: `scoreboard { standings }` where
  `standings` is every player sorted by score descending, ties broken by `number`
  ascending, each entry `{ playerId, number, nickname, score, deltaRank }`, `deltaRank` =
  previous rank minus current rank (positive = moved up, 0 = unchanged, negative = down), 0
  before the first scoreboard.
- TV scoreboard screen: top 5 with rank, number badge, shape, nickname, score and an up or
  down arrow (`deltaRank`), heading `Rezultatai`, and `Kitas klausimas` as the label of the
  6 s countdown to the next question. Phone: own rank (`Tu esi 3 vietoje`), own score, and
  `Laukiama kito klausimo`.
- TV finished screen: podium of the top 3 (number badges, nicknames, scores; 2nd on the
  left, 1st raised in the middle, 3rd on the right), heading `Laimėtojas` with the winner's
  nickname when there is one, then the full list below, and a `Žaisti dar kartą` button.
  Phone: `Žaidimas baigtas`, own place and score, `Laukiama šeimininko`.
- TV -> server in `finished` from the host socket only: `playAgain {}`. It resets all scores
  to 0, keeps every player and their identity (number, shape, hue), sets phase to `lobby`,
  broadcasts `room`, and the TV shows the lobby again with its `Pradėti žaidimą` button
  enabled. Players need no action. Unknown or non-host `playAgain` is ignored.
- A player who joins while the game is running stays in the lobby list as a spectator for
  the current game: they are added with score 0, are not sent `question`, and take part in
  the next `playAgain`. Do not add spectators to `standings`.
- Ties on the podium: same score shows the same rank in a shared place and the podium lists
  them side by side; the rest keep their numeric rank. Rank is 1 + count of players with a
  strictly higher score.
- Numbers only on the TV scoreboard; no need to re-show the question. Keep 15-player lists
  readable: two columns if more than 7 rows.
- Lithuanian strings from R5 section 4 and the S04 list; list any new string in the result.
  D004: code and comments English.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests on the game module:
   - `standings` sorted by score then `number`; `deltaRank` correct across two rounds of
     scoring, including a player who overtakes another;
   - tie handling: two players with equal score share rank 1 and the next has rank 3;
   - `playAgain` zeroes scores, keeps players/identities, returns to `lobby`;
   - a late joiner during a round is not in `standings` and receives no `question`.
3. WebSocket integration test: a full classic game to `finished` (1 host + 2 players over
   the seed pack) emits `scoreboard` after each reveal except the last, emits `scoreboard`
   at `finished`, and `playAgain` from the host returns the room to `lobby` with zeroed
   scores and the same players.
4. Manual: `npm run dev`, run a game to the end, see the podium and full list, press
   `Žaisti dar kartą`, confirm the lobby returns with the same players and start a second
   game.

## OUT OF SCOPE

Fibbage-style mode (S06), persistent stats, images, audio, fonts, sound, question authoring.

## RETURN

`AGENTS.md` result format with the commands and their output lines, and new Lithuanian
strings if any.

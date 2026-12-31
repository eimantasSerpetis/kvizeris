# S32: Stop a running game and return to the lobby

## Goal

The TV and the co-host's phone get a control to stop a running game at any point and
return the room to the lobby (the TV "home" screen with the room code, QR, players and
lobby controls), with the same room and the same players, ready to start a new game.

## Scope

`src/shared/protocol.ts`, `src/server/rooms.ts`, `src/server/socketHub.ts`,
`src/server/game.ts` (only if a reset seam is needed), `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `src/web/style.css`, `tests/`, `tests/ui/`.

## Inputs

- `docs/decisions.md` D050 (proposed, to confirm), D040, D049.
- Current code: `startGame`/`playAgain`/`setCohost` in `src/server/rooms.ts`, host-only
  checks, `Game` phases (`lobby`, question/answer/reveal/scoreboard/fibbage, `finished`),
  TV screen switching in `src/web/tv/tv.ts`, co-host panel in `src/web/phone/phone.ts`.

## Constraints

- **Permission.** `stopGame` (new client frame, no payload) accepted from a host socket or
  the connected co-host player, in any non-lobby phase of a running game; in `lobby` it is
  a no-op; from any other socket it is ignored.
- **Effect.** The current game ends immediately: no scoring, no reveal, no further
  question frames; timers and image-ready waiters are cleared. The room returns to
  `lobby` with the same room code and the same players (participants keep their slots and
  reconnection tokens, spectators stay spectators — a spectator of the stopped game becomes
  a normal lobby player again, like a new join in the lobby). The lobby options reset to
  defaults per D049; the recent-questions memory is kept as per D039. The room idle timer
  restarts as on entering the lobby.
- **Frames.** Server broadcasts a room `phase: 'lobby'`-style frame to the TV (the TV
  shows the lobby screen with the room code and players) and to every phone (phones return
  to the waiting/nickname state; a co-host phone shows the co-host lobby controls again).
  No stale question/answer/scoreboard frames are left on any client.
- **UI.** A clearly labelled stop control: on the TV question/reveal/scoreboard/fibbage
  screens (not a tiny accidental tap target; styled to be distinguishable from the main
  play actions) and on the co-host phone during a running game. Suggested Lithuanian
  labels: TV `Sustabdyti žaidimą`, phone `Sustabdyti`. A short confirmation step on the TV
  is optional (state the choice); the co-host phone should confirm (one tap is too easy to
  hit mid-game).
- No change to game rules, scoring, reveal or the image flow; keep the 15-player cap;
  the server stays authoritative. List every new/changed Lithuanian string in the result.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui` exit 0.
2. WS tests: host `stopGame` mid-question -> room back in `lobby`, same room code, players
   kept, no further question/scoreboard frames, next `startGame` works; co-host `stopGame`
   works; a non-host/non-co-host phone's `stopGame` is ignored; `stopGame` in `lobby` is a
   no-op; `stopGame` during `finished` returns to the lobby cleanly.
3. UI tests: stop control present on the TV during a question and on the co-host phone;
   after stopping, TV shows the lobby (room code + players) and phones show the waiting
   state (co-host shows the lobby controls).
4. Existing tests still pass; new protocol frame and Lithuanian strings listed.

## OUT OF SCOPE

The TV server restart button (S33), pausing/resuming a game, image questions.

## RETURN

`AGENTS.md` result format with the new protocol frame and Lithuanian strings.

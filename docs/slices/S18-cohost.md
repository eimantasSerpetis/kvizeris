# S18: Co-host on the phone

## Goal

The host can promote one player to co-host; that player's phone then shows the game
controls (mode, duration, difficulty, question count, categories, start game / play again)
so the host does not have to stand at the TV.

## Scope

`src/shared/protocol.ts`, `src/server/rooms.ts`, `src/server/socketHub.ts`,
`src/server/game.ts` (only if a room-level flag is needed), `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `src/web/style.css`, `tests/`.

## Inputs

- `docs/decisions.md` D040; D034 (lobby options), D038 (difficulty/count from S16), D039.
- `src/shared/protocol.ts`, `src/server/rooms.ts` (host sockets, `startGame`, `playAgain`,
  `broadcast`), `src/web/tv/tv.ts` (lobby, player list), `src/web/phone/phone.ts` (waiting
  and finished panels).

## Constraints

- **Promote step.** TV -> server `setCohost { type: 'setCohost', playerId: string | null }`,
  accepted only from a host socket of the room, in `lobby` or `finished`. `null` clears.
  One co-host per room; promoting another player replaces the previous one. The flag lives
  on the player slot (a reconnect keeps it; a player who leaves clears it).
- **Frames.** `PlayerView` (or the room frame) carries `cohost: boolean` so the TV can show
  a badge; `PhoneRoomMessage` carries `youAreCohost: boolean`; when a phone is co-host it
  also receives the lobby options it needs to render the controls: categories
  (`CategoryOption[]`) and the current defaults/selection (mode, durationMs, difficulty,
  questionCount plus the checkbox ticks the TV has, or its own local selection synced the
  same way the TV does) — design the smallest frame that lets the co-host phone drive the
  same `startGame` payload.
- **Permissions.** The server accepts `startGame` and `playAgain` from a host socket OR
  from the co-host's socket (the co-host's player must be connected). Every other host-only
  frame stays host-only; a phone that is not co-host is ignored as today.
- **TV lobby.** Each player row gets a small control to set/clear co-host (e.g.
  `Vedantysis` button / badge); the current co-host is visibly marked. TV controls stay.
- **Phone UI.** For the co-host: lobby shows the same controls as the TV (mode, duration,
  difficulty, question count, category checkboxes) and `Pradėti žaidimą`; after a game it
  shows `Žaisti dar kartą` instead of `Laukiama šeimininko`. Non-co-host phones stay
  unchanged. The co-host phone shows a small note that it is co-host (`Tu esi vedantysis`).
  List every new Lithuanian string in the result.
- Do not change game rules, scoring or the reveal; a co-host is not a host socket (the TV
  still owns the TV view and the audio unlock).
- Keep the 15-player cap and the existing room lifecycle.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit/WS tests: host promotes a player -> TV frame shows the cohost flag; the co-host's
   socket can `startGame` and `playAgain`; a non-cohost phone cannot; promoting a second
   player replaces the first; a leaving co-host clears the flag; a non-host socket sending
   `setCohost` is ignored.
3. Manual: TV promotes a phone, that phone shows the lobby controls, starts a game, and
   offers `Žaisti dar kartą` at the end; other phones stay waiting.

## OUT OF SCOPE

Co-host controls during an active round, more than one co-host, moving the TV view to a
phone, changing the host reconnect logic.

## RETURN

`AGENTS.md` result format with the new protocol fields and new Lithuanian strings.

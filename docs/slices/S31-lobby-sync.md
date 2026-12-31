# S31: Lobby settings synced between TV and co-host phone (both ways)

## Goal

The lobby options (mode, duration, difficulty, question count, category ticks) live in one
place on the server and every change from the TV or from the co-host's phone updates both
views, so the TV and the co-host phone always show the same selection and whichever sends
`startGame` sends the same payload.

## Scope

`src/shared/protocol.ts`, `src/server/rooms.ts`, `src/server/socketHub.ts`,
`src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/style.css` (only if needed),
`tests/`, `tests/ui/`.

## Inputs

- `docs/decisions.md` D040 (co-host), D034 (lobby options), D038 (difficulty/count),
  D044/D049 (this sync).
- Current code: TV lobby option state in `src/web/tv/tv.ts`, co-host panel defaults in
  `src/web/phone/phone.ts` (`applyCohostDefaults`), `startGame`/`setCohost` in
  `src/server/rooms.ts`, `LobbyOptions` + `CategoryOption` in `src/shared/protocol.ts`.

## Constraints

- **Server-authoritative room lobby state.** Add a room-level lobby selection on the
  server: `{ mode, durationMs, difficulty, questionCount, categories: string[] }` with the
  existing defaults (classic, 20000, mixed, 10, all categories of the pack) when a room is
  created and reset to those defaults on return to the lobby (`playAgain`/`finished` ->
  `lobby`) — same lifecycle as today's TV reset.
- **Both ways.** TV -> server and co-host phone -> server send a new client frame
  `setLobbyOptions` (full selection object, validated server-side with the same rules as
  `startGame`: unknown mode/duration/difficulty/questionCount or a category not in the
  pack is rejected / frame dropped, no partial crash). The server stores the selection and
  broadcasts a room-level `lobbyOptions` frame to the TV socket and to the co-host's phone
  only. When the selection changes, the TV reflects it and the co-host phone reflects it.
  Only a host socket or the connected co-host player may send it; other phones ignored.
- **No double state.** The co-host phone renders the controls from the room lobby state
  (the `lobbyOptions` frame), not its own independent local copy; the TV does the same.
  Optimistic UI is allowed only if it reconciles from the frame (server is the source of
  truth).
- **startGame stays compatible.** Missing fields still default as today; the server uses
  the lobby state as the default when a field is absent, and accepts the explicit values
  in `startGame` as before. `playAgain` unchanged.
- Do not change game rules, scoring, reveal, timer or the image flow; keep the 15-player
  cap and the room lifecycle; keep the co-host controls hidden for non-co-host phones.
- List every new/changed Lithuanian string in the result.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui` exit 0.
2. WS tests: TV sends `setLobbyOptions` -> co-host phone receives the same `lobbyOptions`
   frame and non-co-host phones do not; co-host phone sends `setLobbyOptions` -> TV and
   co-host phone receive it; an invalid value (unknown mode/duration/difficulty/count or
   a category not in the pack) is dropped and the previous state stays; a non-host,
   non-co-host socket sending `setLobbyOptions` is ignored; the state resets to defaults
   when the room returns to `lobby` after a game.
3. UI tests: changing a setting on the TV updates the co-host phone view and vice versa
   (at least mode, duration, difficulty, count, one category tick), and both views show the
   same selection before `startGame`.
4. Existing tests (`tests/options.test.ts`, `tests/cohost.test.ts`, `tests/roundOptions.test.ts`)
   still pass; new protocol fields listed in the result.

## OUT OF SCOPE

Stopping a game (S32), the TV server restart button (S33), image questions, new modes.

## RETURN

`AGENTS.md` result format with the new protocol frames, fields and Lithuanian strings.

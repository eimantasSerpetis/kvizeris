# S03: Lobby

## Goal

A host opens the TV view, gets a room with a 4-character code and a QR code, and up to 15
players join from phones with a nickname and see themselves on the TV lobby together with
the player count. The server owns the room and the player list; the phone only asks to join.

## Scope

`src/server/` (rooms, WebSocket, validation), `src/web/tv/`, `src/web/phone/`, `src/shared/`
(the message types shared by both sides), `vite.config.ts` if a second entry is needed,
`tests/`, `package.json` scripts if needed.

## Inputs

- `docs/decisions.md`: D002, D003, D006, D021, D031; `docs/slices/S02-skeleton.md` for the
  layout and commands it set up.
- `docs/research/R5-style.md` sections 2, 3 (TV/phone screen split), 6 (player identity:
  5 hues x 3 shapes, always with a number badge).

## Constraints

- Routes: `GET /` = TV view, `GET /j/<CODE>` = phone view with the code prefilled,
  `GET /api/info` unchanged, `GET /how-to-join` optional. Static files from `dist/web/`.
- WebSocket at `/ws` on the same port and server. One JSON object per text frame:
  `{ "type": "...", ...fields }`. Unknown `type` or bad fields -> `{ "type": "error",
  "code": "..." }` to that socket only, never a crash, never a broadcast.
- Phone -> server: `join { code, nickname, token? }`, `updateNickname { nickname }`,
  `leave {}`. Server -> phone: `joined { playerId, token, color, shape, number }`,
  `room { code, players[], maxPlayers, hostConnected }` after every change, `error { code }`
  with codes `bad_code`, `bad_nickname`, `name_taken`, `room_full`, `room_not_found`,
  `bad_message` for a malformed or unknown frame.
  Server -> TV: `room { code, players[], maxPlayers }` on connect and after every change.
  The shared types live in `src/shared/protocol.ts` and are imported by both sides.
- Room: created when a TV socket sends `host { }` or when the TV page loads and asks for one
  over the socket; it survives the TV closing and is deleted when its last socket leaves
  for more than 10 minutes. One active room per host socket. Codes unique among live rooms.
- Player identity: a `token` (16 random bytes, hex) issued by the server on join a
  successful join; a `token` in a later `join` re-attaches to the same player if the room
  is still alive. Tokens never appear in the TV message. The phone stores its token in
  `localStorage` keyed by room code.
- Nickname rule, applied on the server: trim, collapse inner whitespace, reject
  control characters, length 1-20 after trimming, case-insensitive uniqueness within the
  room (`name_taken`), nothing else. Render as text (`textContent`), never as HTML.
- Max 15 players (`room_full`). Empty room codes are `bad_code`.
- Look: use the R5 palette, dark background, large type. Player on the TV: number badge,
  shape and hue from 5 hues x 3 shapes = 15, nickname beside it. Phone lobby: code, nickname
  field with the join button (`Prisijungti`), then `Laukiama žaidimo pradžios`. All
  Lithuanian strings the note gives in R5 section 4 are used as written.
- No game start, question, timer, score or mode logic. The TV shows `Žaidėjai: N/15` and a
  placeholder `Pradėti žaidimą` button that is disabled with the title `Netrukus`.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` all exit 0.
2. `npm test` covers: nickname trimming/limit/uniqueness/control-char rejection; 16th
   player rejected with `room_full`; `join` with unknown code -> `room_not_found`; rejoin
   with the saved token gives the same `playerId` and number; unknown message type ->
   `error` and the socket stays open (at least 6 tests).
3. Manual (delegator or user): `npm run dev`, open `http://<lan-ip>:3000/` on the host, see
   the code, QR and empty player list; open `http://<lan-ip>:3000/j/<CODE>` in a second
   browser or on a phone, join as `Jonas`, and the TV shows `Jonas 1` within a second;
   join a second player with the same name in different case and see the `name_taken` error
   in Lithuanian on the phone; a second browser tab using the same `localStorage` entry
   reconnects to the same player after the TV page reloads.
4. Reload the TV page: the same room code comes back while the room is alive and players
   remain listed.

## OUT OF SCOPE

Starting the game, questions, answers, timers, scoring, modes, sounds, fonts, question
authoring, image or audio questions, host controls beyond the disabled start button.

## RETURN

`AGENTS.md` result format, with the commands and the observed output.

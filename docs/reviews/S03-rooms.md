# S03 lobby review

Reviewed the uncommitted S03 change against `docs/slices/S03-rooms.md`,
`docs/decisions.md` (D002, D003, D006, D021, D031) and `docs/research/R5-style.md`.
Files inspected: `src/shared/protocol.ts`, `src/shared/protocol.js`,
`src/server/{app,identity,lan,main,nickname,paths,questions,roomCode,rooms,socketHub}.ts`,
`src/web/main.ts`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts`,
`src/web/shared/{avatar,socket}.ts`, `src/web/style.css`, `index.html`, `vite.config.ts`,
`package.json`, `tsconfig*.json`, `tests/{lobby,nickname,roomCode,questionPack}.test.ts`,
`smoke/s03-smoke.mjs`, and the `qr` package typings used by the TV.

I have no shell, so I could not run `git status`, `npm run typecheck`, `npm test`,
`npm run build` or the manual checks. Everything below is from reading the code.

Overall: the protocol, the server authority rules, the nickname rule, the 15 cap, the
identity mapping, the Lithuanian copy and the tests line up with the spec. Three real
defects: the phone lobby's `hidden` toggling does not work under the current CSS, a stray
`protocol.js` shadows `protocol.ts` at runtime, and player identity is dropped after 30 s
while the room is still alive.

## Must-fix

1. **Phone lobby shows both screens at once: the `hidden` attribute is overridden by
   `display: flex`.**
   - `src/web/style.css:190-191` `.join-form { display: flex; ... }` and
     `src/web/style.css:250-251` `.waiting { display: flex; ... }`. There is no `[hidden]`
     rule anywhere in `style.css`.
   - `src/web/phone/phone.ts:89` (`waiting.hidden = true`), `:137-138`
     (`waiting.hidden = true; form.hidden = false`), `:143-144`
     (`form.hidden = true; waiting.hidden = false`).
   - Why: the user-agent rule `[hidden] { display: none }` loses to any author `display`
     declaration, regardless of specificity. So the `hidden` toggles do nothing:
     before joining, the phone shows the join form **and** the waiting block ("Kambario
     kodas …", an empty identity div, "Laukiama žaidimo pradžios") together; after
     joining, the join form stays visible beside the waiting screen.
   - Breaks the S03 look rule ("Phone lobby: code, nickname field with the join button,
     then `Laukiama žaidimo pradžios`") and manual acceptance check 3.
   - Small fix: add one line to `src/web/style.css`:
     `[hidden] { display: none !important; }` (or scope the two rules as
     `.join-form:not([hidden])` / `.waiting:not([hidden])`).

2. **A stray `src/shared/protocol.js` shadows `protocol.ts` at runtime.**
   - `src/shared/protocol.js:1-6` re-declares `MAX_PLAYERS = 15`,
     `NICKNAME_MAX_LENGTH = 20` and `PLAYER_HUES` with no types.
   - Every import in the change uses the explicit specifier `.../shared/protocol.js`
     (`src/web/tv/tv.ts:2`, `src/web/phone/phone.ts:1`, `src/web/shared/avatar.ts:1`,
     `src/web/shared/socket.ts:1`, `src/server/rooms.ts:6-13`, `src/server/nickname.ts:1`,
     `src/server/identity.ts:1`, `tests/lobby.test.ts:12`).
   - Why it matters: `tsc` maps `protocol.js` to `protocol.ts` for types, but Vite and
     Vitest resolve the literal file and `src/shared/protocol.js` exists, so the browser
     bundle and the test run read the **values** from the JS copy, not from
     `protocol.ts`. The two agree today (15 / 20 / same five hex strings), so nothing fails
     now. The next edit to a value in `protocol.ts` would be silently ignored by the web
     build and the tests, with `npm run typecheck` still green. The server build emits its
     own `dist/shared/protocol.js` from `protocol.ts`, so the file in `src/` is unreachable
     there — dead weight plus a trap.
   - Small fix: delete `src/shared/protocol.js`. (I could not confirm via `git status`
     whether it is tracked or untracked.)

3. **Player identity is dropped 30 s after the phone drops, while the room is still alive —
   the token rejoin rule says otherwise.**
   - `src/server/rooms.ts:20` `PLAYER_GRACE_MS = 30 * 1000`, used at `:270-274`
     (`detach(socket, true)` from `handleClose`, and from `join` at `:167`), removal at
     `:283-289` (`removePlayer`). The room itself lives 10 minutes (`:17`, `:296-301`).
   - Spec: "a `token` in a later `join` re-attaches to the same player if the room is still
     alive."
   - Why it matters: the phone socket drops whenever the screen locks or Wi-Fi blips. A
     rejoin with the saved token more than 30 s later finds no player record and gets a new
     `playerId`, a new number, hue and shape, although the room is alive; the old number
     may already have been handed to someone else. `tests/lobby.test.ts:242-256` only covers
     an immediate rejoin, so the rule is untested across the boundary.
   - Small fix (pick one): (a) keep the player record for as long as the room lives
     (`PLAYER_GRACE_MS = ROOM_IDLE_TIMEOUT_MS`, removed only in `deleteRoom`), and in the
     `room_full` check at `:146` count connected players and evict the oldest
     disconnected player when the room is at 15 — this also fixes nice-to-have 1; or
     (b) if 30 s is what the user wants, say so in `docs/slices/S03-rooms.md` and
     `docs/decisions.md` so the written rule matches the code. Recommend (a).

## Nice-to-have

1. **Disconnected ghost players hold slots and nicknames but are hidden from the TV.**
   `src/server/rooms.ts:64-66` (`playersView` filters on `sockets.size > 0`) versus `:146`
   (`room.players.length >= MAX_PLAYERS`) and `:150` (nickname uniqueness). During the 30 s
   grace the TV can read `Žaidėjai: 14/15` while the 16th join is refused with `room_full`,
   and the dropped player's nickname is still blocked. Fix: count connected players for the
   cap (see must-fix 3), or render ghosts dimmed so the visible count matches the cap.

2. **`bad_message` is a sixth error code outside the spec's list.**
   `src/shared/protocol.ts:18`, emitted at `src/server/socketHub.ts:22,30,35,58`, rendered
   at `src/web/phone/phone.ts:16`. The spec names only `bad_code`, `bad_nickname`,
   `name_taken`, `room_full`, `room_not_found` for the phone and does not name a code for a
   malformed frame. The extension is sensible; write `bad_message` into the slice spec or
   the protocol comment so both sides stay in one list.

3. **The TV ignores `room.maxPlayers` and hardcodes the cap.**
   `src/web/tv/tv.ts:2,30,81` use the `MAX_PLAYERS` constant while `TvRoomMessage` already
   carries `maxPlayers`. Using `room.maxPlayers` keeps the counter honest if the cap ever
   changes on the server.

4. **The QR SVG is generated in the browser, not on the server.** `src/web/tv/tv.ts:89`
   calls `encodeQR(joinUrl, 'svg', …)` from the same `qr` package. `D027` and the S02 spec
   say "QR SVG generated on the server with `qr`". It is offline-safe and the typings match
   (`node_modules/qr/index.d.ts:132`), so this is only a decision-log gap: note it in
   `docs/decisions.md` or restore server-side generation.

5. **D027 says Preact; both views are plain DOM.** `package.json` still has no `preact`, and
   `src/web/tv/tv.ts` and `src/web/phone/phone.ts` build elements by hand. S02 deferred
   Preact to S03; S03 did not add it. Decide: accept plain DOM in the decision log, or carry
   Preact to the next view slice — do not leave the decision and the code disagreeing.

6. **`smoke/s03-smoke.mjs` is a scratch script outside the slice scope.** It is a new
   top-level directory that the S03 scope list (`src/server/`, `src/web/`, `src/shared/`,
   `vite.config.ts`, `tests/`, `package.json`) does not cover, and no npm script runs it.
   Delete it, or move it under `tests/` or `scripts/` with a line in the slice notes.

7. **Dead helper in the test file.** `tests/lobby.test.ts:102-106` declares
   `const track = async (client: Client) => …` and never calls it (`noUnusedLocals` is off,
   so it passes). Delete it.

8. **`wss.handleUpgrade` is not guarded.** `src/server/app.ts:114-127`: a throw inside the
   `upgrade` listener is an uncaught exception that ends the server process. `ws` aborts bad
   handshakes itself, so I found no reachable crash, but a `try { … } catch { socket.destroy(); }`
   around the call is cheap insurance for a server that must not go down mid-party.

9. **`maxPayload: 4096` closes the socket instead of answering.** `src/server/app.ts:112`:
   a frame over 4 KB gets a ws 1009 close, so the phone sees a drop and a retry instead of
   `{ type: "error" }` on that socket. No crash and the reconnect covers it; just noting the
   deviation from "bad fields -> error to that socket only".

10. **Zero-width characters pass as nicknames.** `src/server/nickname.ts:4-23`: U+200B,
    U+200C and U+2060 are neither `\s` nor C0/C1 control characters, so a nickname made of
    them is accepted and renders blank on the TV. The spec says "nothing else", so this
    complies; flagging it for a later decision.

11. **The phone's waiting screen shows the nickname as typed, not as normalized.**
    `src/web/phone/phone.ts:156` passes `desiredNickname` (raw `input.value`) to
    `showWaiting`, while the TV gets the trimmed, collapsed name. Typing `  Jonas  ` shows
    `Jonas` on the TV and `  Jonas  ` on the phone. Fix: on a `room` frame, show the
    `players` entry matching the joined `playerId`.

12. **Client length limit counts UTF-16 units.** `src/web/phone/phone.ts:70`
    `input.maxLength = 20` blocks a 20-code-point nickname containing astral characters
    (emoji) that the server accepts (`src/server/nickname.ts:22` counts code points).
    Cosmetic.

13. **`updateNickname` before joining answers `room_not_found`.** `src/server/rooms.ts:180-185`
    reuses a join error code for "this socket is not a player". Harmless today because the
    phone never sends `updateNickname` before `joined`; say so in the spec or use
    `bad_message`.

14. **Every `host` socket reuses the most recent live room.** `src/server/rooms.ts:100`
    (`this.latestRoom() ?? this.createRoom()`), so two TV tabs share one room and there can
    never be two live rooms at once. It is the simplest way to satisfy acceptance check 4
    and it matches "one active room per host socket"; noting it so it is a conscious
    choice.

## Verified as compliant (no action)

- **Protocol shapes match the spec** (`src/shared/protocol.ts`): phone→server `join`,
  `updateNickname`, `leave`; server→phone `joined { playerId, token, color, shape, number }`
  (`src/server/rooms.ts:168-176`) and `room { code, players, maxPlayers, hostConnected }`
  (`:329-337`); server→TV `room { code, players, maxPlayers }` (`:321-327`). Both sides
  import the shared types.
- **Tokens never reach the TV.** `playersView` (`src/server/rooms.ts:64-76`) whitelists
  `playerId, number, nickname, color, shape`; `token` appears only in `JoinedMessage`, sent
  to the joining socket. `tests/lobby.test.ts:176` asserts it.
- **All five spec error codes are produced**: `bad_code` (`rooms.ts:104`, empty and
  malformed codes), `bad_nickname` (`:110`, `:186`), `room_not_found` (`:117`, `:183`),
  `name_taken` (`:137`, `:151`, `:193`), `room_full` (`:147`).
- **15 cap and identity mapping.** `MAX_PLAYERS = 15` (`protocol.ts:4`);
  `identityForNumber` (`src/server/identity.ts:9-17`) walks colour = `(n-1) % 5` and shape =
  `floor((n-1)/5)`, so numbers 1-15 are 15 distinct hue/shape pairs from the R5 palette
  (`#6C4CE0`, `#35C6E8`, `#2FBF71`, `#E4572E`, `#FFC145`). Numbers are re-used at the
  lowest free slot (`rooms.ts:242-244`) and stay unique.
- **Nickname rule on the server** (`src/server/nickname.ts`): reject C0/C1 control
  characters, trim, collapse inner whitespace, 1-20 characters after trimming, case-insensitive
  uniqueness via `nicknameKey`. Covered by `tests/nickname.test.ts` (7 tests) and
  `tests/lobby.test.ts:184,228`.
- **Token and storage.** 16 random bytes hex (`rooms.ts:249`); the phone stores it in
  `localStorage` keyed by room code (`phone.ts:6,150-153`) with a guarded `try/catch` for
  private browsing.
- **Routes.** `/` and `/j/<CODE>` serve `dist/web/index.html` (`src/server/app.ts:68-75`,
  `PHONE_PATH` at `:20`); `/api/info` keeps its S02 shape plus `roomCode`
  (`app.ts:77-91`); static files come from `dist/web/` behind the traversal guard
  (`:38-47`, `:93-108`); `/ws` is on the same host and port (`:112-127`); `/how-to-join` is
  optional and omitted.
- **Copy.** `Prisijungti`, `Kambario kodas`, `Įvesti slapyvardį`, `Pradėti žaidimą` are the
  R5 §4 strings; `Laukiama žaidimo pradžios`, `Žaidėjai: N/15`, disabled
  `Pradėti žaidimą` with title `Netrukus` are the S03 strings; the phone's error strings are
  Lithuanian (`phone.ts:10-17`); code and comments are English.
- **No XSS path.** Every nickname is rendered with `textContent`
  (`tv.ts:130-135`, `phone.ts:196-200`, `avatar.ts:47`). The single `innerHTML` is the QR SVG
  (`tv.ts:89`), whose input is the server-derived `lanUrl`.
- **Malformed frames do not crash the server.** Binary frames, bad JSON, non-objects and
  arrays all answer `bad_message`; an unknown `type` answers and the socket stays open
  (`src/server/socketHub.ts:20-60`); `socket.on('error')` (`:63-65`) prevents an unhandled
  ws error; `sendJson` checks `readyState` and swallows send errors (`rooms.ts:43-52`).
- **Room lifecycle.** The idle timer starts only when the last host and player socket are
  gone and lasts 10 minutes (`rooms.ts:296-301`); it is cleared when a host or player
  arrives (`:101`, `:173`); `deleteRoom` clears pending player grace timers (`:309-312`);
  timers are `unref`'d, so tests exit cleanly.
- **Tests cover acceptance 2**: 10 tests in `tests/lobby.test.ts` plus 7 in
  `tests/nickname.test.ts` — trimming/limit/uniqueness/control characters, 16th player
  `room_full` (`:197`), unknown code `room_not_found` and empty code `bad_code` (`:212`),
  token rejoin with the same `playerId` and number (`:242`), unknown type -> error with the
  socket still open (`:257`), TV reload keeping the code (`:296`).

## Could not verify (delegator must run these)

1. `git status` — including whether `src/shared/protocol.js` and `smoke/s03-smoke.mjs` are
   tracked or untracked, and that nothing is staged.
2. `npm run typecheck` (exit 0).
3. `npm test` (exit 0). The 10 lobby tests each build a server, which calls
   `pickBestLanAddress()` (`src/server/app.ts:51`) once per test; on a host with no default
   route each call can hold the event loop up to 500 ms, so watch for a slow run.
4. `npm run validate:questions` (unchanged, but part of the suite's health).
5. `npm run build` (exit 0; `dist/server/main.js`, `dist/web/index.html`).
6. Manual acceptance 3 and 4 in a browser: open `/`, check code + QR + empty list; join as
   `Jonas` from `/j/<CODE>` and see `Jonas 1`; join `jonas` and see the Lithuanian
   `name_taken` text; reload the TV and see the same code with players intact. **This run
   will also show must-fix 1 immediately: the phone will display the join form and the
   waiting text at the same time.**
7. `node smoke/s03-smoke.mjs` against a running server, if the script is kept.
8. `grep -rE "https?://" dist/web/` after a fresh build (checked statically: the only URL
   in `src/web` is the SVG namespace at `src/web/shared/avatar.ts:3`).
9. QR scannability and TV layout at real screen size on a phone and a TV.

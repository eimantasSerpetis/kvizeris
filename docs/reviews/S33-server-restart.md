# S33 review: restart the server from the TV screen

Reviewer: `reviewer`. Read-only inspection of the working tree. No shell access, so no git
command was run and no `git diff` was read: the changed files below are what the task names
and what the code carries S33/D051 markers for, not a verified diff.

Files inspected: `docs/slices/S33-server-restart.md`, `docs/decisions.md` (D039, D040, D049,
D051), `src/shared/protocol.ts`, `src/server/app.ts`, `src/server/rooms.ts`,
`src/server/socketHub.ts`, `src/server/main.ts` (unchanged, read for the `PORT` and `argv`
path), `src/server/game.ts` (`dispose` only), `src/web/tv/tv.ts`, `src/web/phone/phone.ts`
(error and reconnect paths), `src/web/style.css` (the new selectors and the lobby grid),
`tests/restartServer.test.ts` (new), `tests/ui/restartServer.ui.ts` (new),
`tests/ui/harness.ts`, `tests/ui/screenshots.ui.ts` +
`tests/ui/screenshots.ui.ts-snapshots/tv-lobby-1080-win32.png`,
`tests/ui/audit.ui.ts`, `tests/ui/playwright.config.ts`, `package.json`,
`docs/development.md`.

## Constraint-by-constraint check

| Spec constraint | Verdict | Evidence |
|---|---|---|
| Restart control on the TV lobby screen only, not on gameplay screens, not on phones | pass | One DOM block built inside `joinPanel` (`tv.ts:309-344`, appended at `:344`), and `joinPanel` exists only inside `lobbyScreen` (`tv.ts:350-353`). No element is created in `src/web/phone/phone.ts` (grep for `restart` there: no matches). UI test: `tests/ui/restartServer.ui.ts:34-41` (visible in `[data-screen="lobby"]`, zero on the phone) and `:42-47` (hidden on `question`). |
| Confirmation step before restarting | pass | Two-step: the button opens a confirmation that replaces it (`tv.ts:1477-1486`, `renderRestartConfirm` at `:627-630`), `Taip, perkrauti` sends the frame (`:1488-1494`), `Atšaukti` returns to the button. An open confirmation is also dropped when the screen changes (`:637-640`) and when the socket closes (`:1504-1507`). UI test: `tests/ui/restartServer.ui.ts:56-71`. |
| `restartServer` accepted from a host/TV socket only, ignored from phones | pass | `socketHub.ts:85-91` gates on `registry.isHost(socket)` (`rooms.ts:246-253`: the socket must be in `room.hosts` of a live room). Phones, the co-host's phone and unbound sockets are not in `hosts`, so the frame is dropped with no state write, no broadcast and no `error` frame. Test: `tests/restartServer.test.ts:316-367` (co-host + plain phone + unbound stranger, `restarts === 0`, room code intact, TV received nothing new, and a later `updateNickname` still reaches the TV). |
| Rooms cleared, then hard respawn via detached spawn of the same node + args + env | pass | `socketHub.ts:89-90` clears first, then calls the handler. Default handler `app.ts:140-143` → `restartProcess()` (`app.ts:70-106`): defaults at `:71-75` (`process.execPath`, `process.argv.slice(1)`, `process.env`), spawned at `:91` as `spawnFn(execPath, [...argv], { detached: true, stdio: 'inherit', env })`. `rooms.ts:261-279` deletes every room (players, hosts, games via `deleteRoom` → `game.dispose()`), clears both socket maps and closes every attached socket. Test: `tests/restartServer.test.ts:274-314`. |
| Exit only after the spawn succeeds; failed spawn logs and keeps running | pass | `exit` is only called inside the `'spawn'` listener (`app.ts:97-104`, `exit(0)` at `:102`), never before; a synchronous throw (`:90-95`) and an async `'error'` event (`:96`) both go to `fail()` (`:79-87`), which logs to `console.error` (`:82-85`), resolves `false` and leaves the process, rooms-cleared, alive. Unit tests: `tests/restartServer.test.ts:178-201` (`exit` not called before `'spawn'`, `unref` then `exit(0)` after), `:203-218` (defaults), `:220-238` (`error` event), `:240-258` (throw). Integration test for the keep-alive path: `:369-411` (assertions at `:393-405`: server keeps answering `/api/info` and hosts a fresh room). |
| New process rebinds `PORT`; room code is fresh; nothing written to disk | pass | `main.ts:17-24` still reads `process.env.PORT` and `process.env` is forwarded unchanged (`app.ts:75`), so the replacement listens on the same port. Nothing in the restart path touches the filesystem. After the clear, `host()` finds no `latestRoom()` and creates a new room with a new `generateRoomCode()` (`rooms.ts:293`), so the old code is gone; the test asserts `room_not_found` for the old code (`tests/restartServer.test.ts:305-309`). |
| TV reconnects to a fresh room on its own | pass | The TV's existing reconnect (`tv.ts:1496-1511`: on close → `setTimeout(connect, 1500)`; `RECONNECT_DELAY_MS` at `:69`) re-sends `host` on open (`:1498`), and the new `room` frame with `phase: 'lobby'` repaints the lobby and calls `showScreen('lobby')` (`applyRoom`, `tv.ts:790-805`). No reload needed. UI test: `tests/ui/restartServer.ui.ts:75-86` (fresh empty lobby, player count 0, control visible again). |
| Phones land on the join form with the old code refused | pass | The phone reconnects (`phone.ts:606-620`), re-sends `join` with the old code, gets `room_not_found` → `desiredNickname = null` and `showForm('Kambarys nerastas')` (`phone.ts:1112-1135`, string at `:36`). Matches `docs/development.md:96-98`; asserted at `tests/ui/restartServer.ui.ts:88-91`. |
| No game rule / scoring / reveal / timer / image-flow change | pass | `src/server/game.ts` is untouched apart from S32's `stop()`; the restart only calls `deleteRoom` → `game.dispose()` (`game.ts:889-892`: sets `disposed`, clears the single timer — idempotent, so a double dispose from a stale idle timer is harmless). No scoring, reveal, question-draw, timer or `imageReady` code is in the S33 diff. |
| 15-player cap and room lifecycle intact | pass | `MAX_PLAYERS`, `join`, `takeNumber`, `deleteRoom` and the idle timer are unchanged; `clearRooms` only empties the maps and deletes rooms. `clearRooms` closes sockets with `socket.close()` rather than `terminate()`, and the later `close` events find no room (`handleClose` at `rooms.ts:440-448` returns early after the maps are cleared), so no stale idle timer is scheduled. |
| No new dependency, no process manager, no-internet rule kept | pass | `package.json` `dependencies` are still `@fontsource/inter`, `qr`, `ws`; no pm2/nodemon; the new server code imports only `node:child_process` and existing modules, and the TV control fetches nothing. |
| `docs/development.md` explains the button and what happens to phones/TV | pass | `docs/development.md:71-99`: the button and its strings, the host-socket-only rule, the three restart steps, the failure path, and a "What connected clients see" block (`:91-99`) for TV and phones. The "Features" bullet (`:36-37`) and the project-structure block (`:199-201`) were updated too. |
| New protocol frame and Lithuanian strings listed | pass | See the two lists below. |

## New protocol surface (for the slice RETURN)

- Client frame `restartServer` — `RestartServerRequest { type: 'restartServer' }`
  (`protocol.ts:190-199`), union entry `ClientMessage` at `protocol.ts:243`, routed at
  `socketHub.ts:85-91`, authorised by `RoomRegistry.isHost` (`rooms.ts:250-253`).
- **No new server frame** and no new `ErrorCode`: an ignored frame produces nothing back.
- New exported helper `restartProcess` and option `KvizerisServerOptions.restart`
  (`app.ts:46-61`, `:70-106`) — server-internal, not protocol.

## New Lithuanian strings

| String | Where | Role |
|---|---|---|
| `Perkrauti serverį` | `tv.ts:315` | TV lobby restart button |
| `Tikrai perkrauti serverį?` | `tv.ts:319` | confirmation prompt |
| `Taip, perkrauti` | `tv.ts:324` | confirmation, yes |
| `Atšaukti` | `tv.ts:329` | confirmation, cancel (same wording as the S32 stop confirm at `phone.ts:467`) |

Nothing Lithuanian was added to `rooms.ts`, `socketHub.ts`, `app.ts`, `protocol.ts` or
`style.css`; the server-side failure log (`app.ts:82-85`) is English, as a log should be.

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui` exit 0 — not run by
   the reviewer (no shell).** Commands are listed at the end. By inspection the new pieces are
   wired in: `tests/restartServer.test.ts` matches vitest's default include,
   `tests/ui/restartServer.ui.ts` matches `playwright.config.ts` `testMatch: '**/*.ui.ts'`,
   and the `tv-lobby-1080-win32.png` baseline **was** regenerated — the committed image now
   shows the `Perkrauti serverį` button at the bottom of the join panel, so the pixel test
   should match. The one layout risk is the extra row in the join panel at 720p: the audit
   case `tests/ui/audit.ui.ts:85-97` (15 players, long category, 1280x720) must still report
   no overflow; the 1080p baseline shows the panel has slack and the QR shrinks to `42vh` at
   720p (`style.css:1916-1919`), so it should hold. The delegator must confirm by running the
   suite.
2. **Integration + unit tests — satisfied for every case except the real new-process restart;
   see Must-fix 1.** `tests/restartServer.test.ts:274-314` (TV `restartServer` → rooms
   cleared, `restarts` counter 1, `/api/info` reports no room, TV reconnects and hosts a
   fresh room, old code answers `room_not_found`), `:316-367` (co-host, plain phone and
   unbound socket ignored, room untouched), `:369-411` (failed spawn logs, never exits, the
   server keeps serving and accepts a new TV), and `:177-258` (spawn args/env/options, exit
   only after `'spawn'`, keep-alive on both the `error` event and a throw). The gap is that
   the respawn itself is a counter (`startServer` at `:105-125`) or a fake child, so nothing
   exercises the real `spawn` + exit + new process binding the port.
3. **UI test — satisfied.** `tests/ui/restartServer.ui.ts:24-92`: the control is present on
   the lobby, is not on the phone, is hidden on the `question` screen, survives a
   stop-game round trip into the lobby, opens the confirmation with the three strings,
   `Atšaukti` leaves the room and players untouched, and `Taip, perkrauti` clears the rooms
   and brings the TV back to an empty lobby while the phone is told `Kambarys nerastas`.
   The harness injects a no-op restart (`tests/ui/harness.ts:109-112`, `:136`) so the UI
   suite never spawns or exits — the right call.
4. **`docs/development.md` — satisfied.** `:71-99` covers the button, its strings, the
   host-socket-only rule, the hard-restart steps, the failure path, and what the TV and the
   phones see afterwards; the overview and the project-structure block were updated too.

## Must-fix

1. **Nothing verifies the real hard restart end to end, and no manual check is documented.**
   Acceptance 2 asks for proof that "the new process serves `/api/info` with no rooms and a
   fresh code", allowing a *documented manual check* when spawning is not safe in the test
   runner. What exists is a unit test of `restartProcess` with a fake child
   (`tests/restartServer.test.ts:177-258`) and an integration test whose `restart` seam only
   increments a counter (`:105-125`, `:274-314`) — both run in the *same* process. So the
   parts only a real restart can break are untested and unrecorded: `process.argv.slice(1)`
   being the script path under `node dist/server/main.js` and `npm run dev`, `env` reaching
   the child, `detached` + `stdio: 'inherit'` on Windows, the child binding the same `PORT`,
   and the TV reconnecting to a genuinely new process. `docs/development.md:71-99` describes
   the behaviour but contains no verification step.

   Smallest fix (no new test infrastructure, and the path the spec already allows): add a
   short **"Manual check"** block under `docs/development.md` → "Restarting the server from
   the TV", for example: start with `npm run dev` on the host, open the TV view from a second
   device, note the room code, click `Perkrauti serverį` → `Taip, perkrauti`, and confirm that
   the terminal prints a new `Kvizeris server listening on port 3000`, that
   `http://<lan-ip>:3000/api/info` answers `"roomCode": null`, that the TV comes back on a
   different 4-character code, and that a phone from the old room shows `Kambarys nerastas`.
   Then record the outcome in the slice RETURN.

   If the host decides the risk is acceptable without the manual pass, record that decision
   instead — but the slice cannot claim acceptance 2 while "the new process serves
   `/api/info`" rests on a counter.

## Nice-to-have

1. **The default seam in the server factory can kill a test runner.** `app.ts:140-143` makes
   `restartProcess()` the default whenever `options.restart` is omitted, and every other test
   helper (`tests/lobby.test.ts:87`, `tests/results.test.ts:174`, `tests/options.test.ts:121`,
   `tests/cohost.test.ts:111`, `tests/heartbeat.test.ts:70`, ...) builds a server without it.
   No current test sends `restartServer`, so nothing is broken today, but one careless future
   test would spawn a real process and `process.exit(0)` the vitest worker. Small fix: make
   `restart` required in `KvizerisServerOptions` and pass `restartProcess` from
   `src/server/main.ts` (inside this slice's scope), so the real restart can only ever be
   wired by the entry point.
2. **`Taip, perkrauti` silently does nothing while the socket is down.** `tv.ts:1488-1494`
   sends through `socket?.send(...)`, and `socket` is `null` between the drop and the 1.5 s
   reconnect (`tv.ts:1500-1508`). In that window the button is back
   (`renderRestartConfirm`, `:627-630`), so a second confirm is swallowed with no feedback.
   Small fix: `restartButton.disabled = socket === null;` in `renderRestartConfirm`, or a
   short `Perkraunama…` label until the next `room` frame lands.
3. **No log line on the success path.** `app.ts:82-85` logs the failure, but a successful
   restart leaves the host with only the child's own startup line and nothing naming the
   trigger. One `console.log('Kvizeris: restarting the server (spawned pid …)')` before
   `exit(0)` would also make the manual check in Must-fix 1 unambiguous.
4. **The new room code is never asserted to differ from the cleared one.**
   `tests/restartServer.test.ts:300-302` checks only the alphabet, and
   `tests/ui/restartServer.ui.ts:84` only checks it is not `'----'`. Both would pass if the
   old code came back. Small fix: capture the old code and assert `fresh.code !== code` (the
   collision chance is 1 in 32⁴, so the assertion is safe), and assert the lobby code text
   changed in the UI test.
5. **The ignored frames produce no assertion about the phone's inbox.**
   `tests/restartServer.test.ts:347-351` checks `tv.received` and `stranger.received`, but not
   that `plain`/`cohost` received no `error` frame for their `restartServer`. Adding
   `expect(plain.received.filter((m) => m.type === 'error')).toEqual([])` pins the "ignored
   silently" wording of `socketHub.ts:86-87`.
6. **The restart inherits the existing `host` trust model.** Any socket that sends
   `{ type: 'host' }` joins `room.hosts` (`rooms.ts:282-298`), so a phone page could become a
   host socket and then restart the server. That is how `startGame`, `stopGame` and
   `setCohost` already work and matches the slice wording "(host)", so it is not a regression
   — but the restart is the most disruptive action that trust now unlocks. Worth one line in
   the slice RETURN (or a `docs/backlog.md` entry) if the LAN is not fully trusted.
7. **No Windows rebind retry if the port is still busy.** `main.ts:25-34` listens once. The
   parent exits on the `'spawn'` event (`app.ts:97-104`), milliseconds after the fork, while
   the child still has to boot Node and load the packs, so in practice the port is free in
   time — but on Windows a lingering `TIME_WAIT` can turn the replacement's `listen` into
   `EADDRINUSE`, and then no process is serving at all. Watch for it during the manual check
   in Must-fix 1; the small fix, if it ever shows up, is a few `listen` retries in `main.ts`
   before giving up.
8. **The UI test covers one gameplay screen.** `tests/ui/restartServer.ui.ts:42-47` checks
   `question` only. The control is structurally lobby-only (`tv.ts:344` inside
   `lobbyScreen`), so this is coverage polish; asserting it is also absent on `finished`
   would document the intent.

## Commands the delegator must run

```bash
npm run typecheck
npm test
npm run build
npm run test:ui
```

- `npm test` should pick up `tests/restartServer.test.ts` (vitest default include); the four
  `restartProcess` cases stub `spawn`/`exit`, and the three WebSocket cases inject the
  `restart` seam, so no test spawns a process or calls `process.exit`.
- `npm run test:ui` runs `npm run build` first via `pretest:ui`; its `testMatch: '**/*.ui.ts'`
  picks up `tests/ui/restartServer.ui.ts`. Watch `tests/ui/audit.ui.ts:85-97` (TV lobby, 15
  players, long category, 1280x720) and `tv-lobby-1080-win32.png` — the snapshot already
  contains the new button, the 720p lobby height is the only thing not confirmed here.
- Also worth a manual pass on Windows per Must-fix 1, since the `detached` spawn plus the
  `PORT` rebind is the one behaviour no automated test in this slice touches.

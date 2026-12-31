# S32 review: stop a running game and return to the lobby

Reviewer: `reviewer`. Read-only inspection of the working tree. No shell access, so no git
command was run and no `git diff` was read: the changed-file list below is what the task
names and what the code carries S32/D050 markers for, not a verified diff.

Files inspected: `docs/slices/S32-stop-game.md`, `docs/decisions.md` (D039, D040, D049,
D050), `src/shared/protocol.ts`, `src/server/game.ts`, `src/server/rooms.ts`,
`src/server/socketHub.ts`, `src/server/app.ts`, `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `src/web/style.css`, `tests/stopGame.test.ts` (new),
`tests/ui/stopGame.ui.ts` (new), `tests/ui/harness.ts`, `tests/ui/playwright.config.ts`,
`tests/ui/screenshots.ui.ts` + its 7 snapshot files, `tests/ui/audit.ui.ts`,
`tests/ui/layoutGuard.ts`, `tests/ui/tv.ui.ts`, `tests/ui/phone.ui.ts`,
`tests/game.test.ts`, `tests/uiPolish.test.ts`, `tests/cohost.test.ts`,
`tests/fixtures/questions/lt-basics.json`, `package.json`.

## Constraint-by-constraint check

| Spec constraint | Verdict | Evidence |
|---|---|---|
| `stopGame` is a new client frame with no payload | pass | `StopGameRequest` (`protocol.ts:180-188`), added to `ClientMessage` (`protocol.ts:231`), routed at `socketHub.ts:68-71` → `rooms.ts:506-515`. The handler takes no payload field, so extra fields are ignored. No new server message type and no new `ErrorCode`. |
| Accepted from a host socket or the connected co-host player, in any non-lobby phase | pass | `rooms.ts:507-509` gates on `mayControlRoom()` (`rooms.ts:707-712`: `room.hosts.has(socket)` or a room-bound player with `cohost && sockets.size > 0`) and on `phase !== 'lobby'` (`rooms.ts:509`), so `question`, `reveal`, `lie`, `vote`, `fibreveal`, `scoreboard` and `finished` are all accepted. |
| No-op in `lobby`; ignored from any other socket | pass | `rooms.ts:509` returns before any write or broadcast (no room frame, no `lobbyOptions`, no `error` frame). An unbound socket fails at `rooms.ts:507-508`. Tests: `tests/stopGame.test.ts:413-443` (plain phone + unbound stranger ignored, game keeps running) and `:445-458` (in `lobby` not a single frame arrives). |
| Game ends immediately: no scoring, no reveal, no further question frames | pass | `Game.stop()` (`game.ts:752-756`) → `resetToLobby()` (`game.ts:901-922`): `clearTimer()` first, then every open frame (`openQuestion`, `reveal`, `openLie`, `openVote`, `fibReveal`, `lastScoreboard`, `previousRanks`) is nulled and the only event emitted is `{ type: 'phase' }` (`game.ts:921`), which the registry turns into one `broadcast` (`rooms.ts:895`). Nothing scores because `submitAnswer`/`endQuestion`/`endVote` are never entered. Test: `tests/stopGame.test.ts:328-343` drains, advances the manual clock 120 s, then asserts that no `question`/`questionReady`/`progress`/`reveal`/`lie`/`vote`/`fibreveal`/`scoreboard` frame reached the TV or the co-host phone. |
| Timers and image-ready waiters cleared | pass | The single `this.timer` (`game.ts:1438-1442`) holds the question deadline, the 12 s image fallback (`game.ts:1021-1030`), the reveal, fibreveal, lie, vote and scoreboard timers, and `resetToLobby` clears it at `game.ts:902`. A late `imageReady` is refused by `Game.imageReady` because `phaseValue !== 'question'` (`game.ts:794-802`); the TV cancels its own pending report in `clearQuestionImage()` (`tv.ts:755` → `tv.ts:851-860`: `imageToken` bumped, `awaitingImageIndex` nulled). Not directly tested for the image wait — see Nice-to-have 4a. |
| Room returns to `lobby` with the same room code, players, slots and reconnection tokens | pass | `RoomRegistry.stopGame` touches neither `room.code`, `room.players` nor `player.token` (`rooms.ts:506-515`); it only resets `lobbyOptions`/`lobbyDurationChosen` (`:511-512`) and the game. Test: `tests/stopGame.test.ts:302-316` (same code, same three `playerId`s, everyone connected, scores 0, co-host flag kept) and `:398-406` (token rejoin after the stop returns the same `playerId` and still shows the co-host panel). |
| A spectator of the stopped game becomes a lobby player again | pass | `resetToLobby` rebuilds `participants`/`scores`/`connected` from the whole roster (`game.ts:916-920`), and the roster includes the late joiner because `rooms.ts:510` syncs the roster before `stop()`. Test: `tests/stopGame.test.ts:288-297` (Česlovas joins mid-game) and `:355` (he gets the next game's question). Same path as `playAgain` (`tests/game.test.ts:707-742`). |
| Lobby options reset to defaults per D049 | pass | `rooms.ts:511-512` writes `defaultLobbySelection()` (`rooms.ts:588-593`: classic / 20000 / mixed / 10 / every pack category) and clears `lobbyDurationChosen` (the S31 review's nice-to-have 3). The `phase` event's `broadcast` sends `lobbyOptions` to the TV and the co-host phone only (`rooms.ts:895`, `sendLobbyOptions`). Test: `tests/stopGame.test.ts:318-326` (exact defaults frame on TV + co-host, never on the two plain phones), `:496-502`, and the next `startGame` proving the reset (`:350-355`). |
| Recent-questions memory kept per D039 | pass | `resetToLobby` does not touch `recentQuestions` (`game.ts:901-922`). Test: `tests/stopGame.test.ts:552-594` — the id shown before the stop is still the room's memory and is skipped by the next draw. |
| Room idle timer restarted as on entering the lobby | pass (by parity) | The only room idle timer is the empty-room cleanup timer (`rooms.ts:45`, `scheduleIdleCleanupIfEmpty` at `:836`, `clearIdleTimer` at `:854`), which is only ever set when the room has no sockets. A socket that can send `stopGame` is bound to the room, so no idle timer can be pending; `rooms.ts:513` clears one defensively and `playAgain` does exactly the same (nothing). Worth stating in the slice result — see Nice-to-have 3. |
| TV gets the lobby screen with room code and players; phones return to waiting; co-host shows its lobby controls again | pass | Server sends the existing `room` frame with `phase: 'lobby'` to the TV and every phone (`rooms.ts:860-896`) plus `lobbyOptions` to TV + co-host. TV: `applyRoom` lobby branch (`tv.ts:742-757`) stops every local countdown, clears `shownScores`, nulls `question`/`reveal`/fibbage state, cancels the image load and switches to the lobby screen. Phone: `handleRoom` lobby branch (`phone.ts:1015-1040`) resets every local flag, `stopConfirming = false` (`:1032`), then `showWaiting()` (`phone.ts:642-653`), which shows the co-host panel when `youAreCohost && phase === 'lobby'`. |
| No stale frames left on any client | pass | TV: `tv.ts:743-756` stops the rAF countdowns (`stopCountdown`, `stopScoreboardCountdown`, `stopScoreCount`), cancels the pending image load, and `showScreen('lobby')` clears particles. Phone: `hidePanels()` → `stopTimeDisplay()` (`phone.ts:616-623`). A TV that reconnects after a stop gets nothing from `sendActiveState` because every `current*` getter is null in `lobby` (`rooms.ts:802-828`, `game.ts:562-600`), and the registry clears timers before the `phase` event, so nothing can be emitted after the lobby broadcast. |
| TV stop control on question/reveal/scoreboard/fibbage, not lobby/finished; not a tiny target; distinguishable from the play actions | pass | One `stopButton` in the topbar (`tv.ts:94-104`); visibility is a single rule in `showScreen` (`tv.ts:592`: hidden only in `lobby` and `finished`), so it shows on `question`, `reveal`, `lie`, `vote`, `fibreveal` and `scoreboard`. Label `Sustabdyti žaidimą`, `min-height: 2.75rem` (44 px), red border/tint and `--wrong-text` (`style.css:174-199`) — clearly different from the brand-coloured play buttons. No confirmation step on the TV (allowed as optional; the choice must be stated in the result — Nice-to-have 1). |
| Co-host phone stop control during a running game, with a confirmation step | pass with one gap | `cohostStopBox` (`phone.ts:448-477`) lives in `[data-screen="game"]` and shows for the co-host only (`renderCohostStop`, `phone.ts:662-665`), so it is present in `question`, classic `reveal`, `lie`, `vote` and `fibreveal`. Two-step confirm: the first tap swaps `Sustabdyti` for `Tikrai sustabdyti žaidimą?` + `Taip, sustabdyti` / `Atšaukti` (`phone.ts:1222-1238`). Gap: the phone's between-questions **scoreboard** screen (`phone.ts:677-693`, shown through `hidePanels` at `:616-623`) has no stop control although the room is still in a running game — see Must-fix 1. |
| No game rule / scoring / reveal / timer / image-flow change | pass | The `game.ts` changes are `stop()` plus extracting the previous `playAgain` body into `resetToLobby()`. `playAgain` still returns `false` outside `finished` (`game.ts:740`) and every behaviour the existing tests assert holds: scores zeroed, players and identities kept, mode back to classic, `currentScoreboard` null, spectator let in (`tests/game.test.ts:673-706`, `:707-742`, `tests/fibbage.test.ts:598-601`). `resetToLobby` also rebuilds `connected` from the roster (`game.ts:916-920`), which matches what `syncPlayers` derives, so `allConnected*` stays correct for the next game. No scoring, reveal, timer, image or question-draw code changed. |
| 15-player cap intact; no new dependency | pass | `MAX_PLAYERS` (`protocol.ts:5`) and the join/ghost-slot code in `rooms.ts` are untouched; `package.json` dependencies are still `@fontsource/inter`, `qr`, `ws`, and the S32 code imports nothing new. |
| New protocol frame and Lithuanian strings listed | pass | See the two lists below; the reviewer's list matches what the code contains. |

## New protocol surface (for acceptance 4)

- Client frame `stopGame` — `StopGameRequest { type: 'stopGame' }` (`protocol.ts:180-188`,
  union entry `:231`), routed at `socketHub.ts:68-71`, handled at `rooms.ts:506-515`.
  No payload, no new `ErrorCode`.
- **No new server frame.** The outcome travels in the existing `room` frame with
  `phase: 'lobby'` (TV and every phone) and the existing `lobbyOptions` frame (TV and the
  co-host phone only), which is exactly what the slice's "Frames" paragraph asks for.

## New Lithuanian strings

| String | Where | Role |
|---|---|---|
| `Sustabdyti žaidimą` | `tv.ts:99` | TV stop control on question/reveal/scoreboard/fibbage screens |
| `Sustabdyti` | `phone.ts:452` | co-host phone stop control |
| `Tikrai sustabdyti žaidimą?` | `phone.ts:457` | co-host confirmation prompt |
| `Taip, sustabdyti` | `phone.ts:462` | confirmation, yes |
| `Atšaukti` | `phone.ts:467` | confirmation, cancel |

All five are new (grep for `Sustabdy`/`Tikrai`/`Atšaukti` in `src/` returns only these
lines). No new string in `style.css`, `rooms.ts`, `game.ts`, `socketHub.ts` or `protocol.ts`
(comments only).

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui` exit 0 — not run by
   the reviewer (no shell).** Commands are listed at the end. By inspection nothing looks
   likely to break: the new tests are picked up automatically (`tests/stopGame.test.ts` by
   vitest's default include, `tests/ui/stopGame.ui.ts` by `playwright.config.ts`
   `testMatch: '**/*.ui.ts'`), the source-string assertions in `tests/cohost.test.ts:649-672`
   and `tests/uiPolish.test.ts` still match the code, and the TV screenshots exist
   (`tests/ui/screenshots.ui.ts-snapshots/`: 7 files). The stop button sits in the topbar,
   outside every `[data-screen]`, so the layout guard's per-screen checks do not change, and
   its height (44 px) matches the sound and fullscreen buttons, so the 720p TV screens should
   not gain a row.
2. **WS tests for every listed case — satisfied, with two small gaps.** `tests/stopGame.test.ts`:
   host `stopGame` mid-question with the same code, players, zeroed scores, co-host flag,
   spectator included, defaults reset, no stale frames and the next `startGame` working
   (`:247-360`); co-host `stopGame` + token rejoin (`:362-411`); plain phone and unbound
   socket ignored (`:413-443`); no-op in `lobby` with no frame at all (`:445-458`); stop from
   `finished` (`:461-550`); plus `Game.stop` unit cases for classic and fibbage `lie` with
   the recent-questions memory kept (`:552-620`). Every case named in acceptance 2 is
   present. Missing: a stop while an image question waits for `imageReady`, and stops in the
   `reveal`/`vote`/`scoreboard` phases (Nice-to-have 4).
3. **UI tests — satisfied as worded; one gap.** `tests/ui/stopGame.ui.ts:41-93` checks the TV
   control during a question (`Sustabdyti žaidimą`), the co-host phone control
   (`Sustabdyti`), that a plain phone has none, that clicking the TV control returns the TV
   to the lobby with the same room code, both players and the default `Klasika` / `20 s`
   selection, and that both phones are back on the waiting screen with the co-host controls
   restored for the co-host and the plain waiting line for the other phone.
   `:96-135` checks the phone confirmation: the first tap opens `Tikrai sustabdyti
   žaidimą?`, `Atšaukti` leaves the game running, `Taip, sustabdyti` stops it and both views
   land in the lobby. Not covered: the TV control's presence on `reveal`/`scoreboard`/fibbage
   screens and its absence in `lobby`/`finished` (only the question screen and the post-stop
   lobby are asserted), and the phone's missing scoreboard control (Must-fix 1).
4. **Existing tests still pass; new frame and strings listed — verified by inspection; the
   delegator must run the suites.** The only shared code that changed is `Game.playAgain`
   (now `resetToLobby`) and `rooms.ts` `stopGame`; `playAgain` semantics are unchanged
   against `tests/game.test.ts:673-742` and `tests/fibbage.test.ts:598-601`, and the S31
   `lobbyOptions` reset path still runs the same two lines. New frame and strings are listed
   above.

## Must-fix

1. **The co-host phone has no stop control on the between-questions scoreboard screen.**
   The slice Goal is "The TV and the co-host's phone get a control to stop a running game
   **at any point**", and the UI constraint says "on the co-host phone **during a running
   game**". A co-host phone shows `[data-screen="scoreboard"]` for the 6 s between questions
   (`phone.ts:677-693`, reached from `handleRoom` at `phone.ts:1040-1043`), and `hidePanels()`
   (`phone.ts:616-623`) hides `[data-screen="game"]`, which is the only place
   `cohostStopBox` exists (`phone.ts:483-501`, `renderCohostStop` at `:662-665`). The server
   accepts `stopGame` in `scoreboard` and the TV offers the button there, so one view can
   stop a running game in a phase where the other cannot. Smallest fix: keep one
   `cohostStopBox` element and append it to the visible phone screen (or add a second stop
   control inside `scoreboardScreen` at `phone.ts:513`), and call the existing
   `renderCohostStop()` from `showScoreboard` (`phone.ts:677`) as well as from `showGame`.
   Note: acceptance 3 as literally worded ("during a question") passes, so if the user's
   intent for D050 is question/reveal only, this can go to the backlog instead — but then
   the Goal wording should say so.

## Nice-to-have

1. **The TV stops on one tap, and the result must say that was the choice.**
   `tv.ts:1424-1427` sends `stopGame` immediately. The slice makes a TV confirmation optional
   but asks the worker to state the choice, so the slice result must record it in
   `ASSUMPTIONS`. The button is a 44 px topbar control away from the answer grid, so one tap
   is defensible; if a confirmation is wanted later, reuse the phone pattern
   (`Tikrai sustabdyti žaidimą?` / `Taip, sustabdyti` / `Atšaukti`).
2. **The phone's open confirmation survives a phase change and reappears on the next game
   screen.** `stopConfirming` is only reset on `'joined'` (`phone.ts:1086`) and on a `lobby`
   room frame (`phone.ts:1032`). A co-host who taps `Sustabdyti` during a question, does not
   confirm and lets the question end will see the confirm panel sitting on the reveal screen
   — and, after the scoreboard, still open on the next question. Cheap fix: set
   `stopConfirming = false` when a new `question`/`lie`/`vote`/`fibreveal` frame arrives (or
   inside `renderGame`/`renderFibFrame`), so the prompt belongs to the phase where it was
   opened.
3. **Say in the result what "room idle timer restarted" means here.** `rooms.ts:513` clears
   the empty-room cleanup timer (`rooms.ts:45`, `:836-858`), which can never be pending while
   a socket is bound, and `playAgain` (`rooms.ts:489-497`) does the same. The constraint is
   met by parity with entering the lobby through `playAgain`, not by restarting anything. If
   the slice actually meant a new lobby-inactivity timer, none exists and that is a separate
   change.
4. **Test gaps (all small).**
   a. WS: nothing stops the game while an image question is still waiting for the TV's
      `imageReady`, so "image-ready waiters cleared" rests on reading `clearTimer()` in
      `resetToLobby` (`game.ts:902`). One test with `endsAt: null` plus
      `clock.advance(12_000)`, asserting no `questionReady`/`question` frame after the lobby
      frame, would pin it.
   b. WS: no stop in the `reveal`, `vote` or `scoreboard` phases (only `question`, `finished`
      and the `lie` unit case at `tests/stopGame.test.ts:595`).
   c. WS: in `tests/stopGame.test.ts:275-277` the two `next('lobbyOptions')` reads are
      satisfied by the defaults frame the preceding `setCohost` broadcast already queued
      (`broadcast` sends `room` then `lobbyOptions`, `rooms.ts:860-896`), and the real ack is
      dropped by the `drain()` at `:278-280`. The non-default selection is then proven only
      by `total === 2`, and its 30 s duration is never asserted. Add `tv.drain();
      aiste.phone.drain();` before sending `setLobbyOptions`, or assert the returned frame's
      fields. (`tests/stopGame.test.ts:475-476` is fine — `setupCohostLobby` drains.)
   d. UI: assert the TV control is present on the `reveal`/`scoreboard`/fibbage screens and
      hidden on `finished`, not only on `question` and the post-stop lobby.
   e. UI/audit: no layout-guard case for the co-host's in-game screen with the stop control
      (and with the confirm open) at 360x640. `tests/ui/audit.ui.ts` game-screen cases all
      use a plain phone, and `tests/ui/stopGame.ui.ts` uses 390x844 with short fixture
      prompts, so the compact-height rules for the new block (`style.css:2246-2252`) are
      unverified. Add one `checkLayout` case as the co-host on a long-prompt fixture.
5. **`stopGame` syncs the roster before it stops, so a race can still emit a scoring frame.**
   `rooms.ts:510` calls `syncGame(room)` and then `room.game.stop()` (`:514`). If a player
   disconnects at that moment and the remaining connected participants have all answered,
   `syncPlayers` ends the question and emits `reveal`/`phase` frames that are broadcast before
   the lobby frame (`game.ts:671-682`). Scores are zeroed right afterwards by `resetToLobby`,
   so the damage is one transient reveal frame, but calling `room.game.stop()` before
   `syncGame` (or dropping the `syncGame` call, since `resetToLobby` rebuilds participants,
   scores and `connected` from the roster and `join`/`leave`/`handleClose` keep the roster in
   step) removes the window. `playAgain` has the same ordering, so this is not an S32
   regression.
6. **The TV's local `progress` snapshot is not cleared by the lobby frame.** `applyRoom`'s
   lobby branch (`tv.ts:742-757`) nulls `question`, `reveal` and the fibbage frames but
   leaves `progress` at the last question's counts; it is only repainted in
   `handleQuestion`/`handleProgress`, so nothing stale is visible. Clearing it with the other
   frames keeps the invariant "no state from the stopped game survives" obvious.
7. **TV stop control has no extra `aria-label` or `title`.** Fine as is: the visible text is
   the accessible name and `--wrong-text` is paper-tinted 30% wrong (`style.css:22-23`),
   well above the 7:1 the project uses elsewhere. Noted only so a later review does not have
   to re-derive it.

## Commands the delegator must run

    npm run typecheck
    npm test
    npm run build
    npm run test:ui

`npm test` should pick up `tests/stopGame.test.ts` (vitest default include). `npm run
test:ui` runs `npm run build` first via `pretest:ui`, and its `testMatch: '**/*.ui.ts'` picks
up `tests/ui/stopGame.ui.ts`. The TV snapshots `tv-question-1080.png`, `tv-vote-1080.png` and
`tv-fibreveal-1080.png` should have changed because the stop button is now in the topbar on
those screens; `tv-lobby-1080.png` and `tv-podium-1080.png` should not (the control is hidden
in `lobby` and `finished`). If the suite disagrees, `npm run test:ui:update` is the
delegator's call, not the reviewer's. `docs/decisions.md` D050 is still `proposed` — the
reviewer did not touch it.

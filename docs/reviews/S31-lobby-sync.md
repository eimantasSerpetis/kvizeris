# S31 review: lobby settings synced between TV and co-host phone (both ways)

Reviewer: `reviewer`. Read-only inspection of the working tree. No shell access, so no git
command was run and no `git diff` was read: the changed-file list below is what the code
carries S31/D049 markers for or what the slice names, not a verified diff.

Files inspected: `docs/slices/S31-lobby-sync.md`, `docs/decisions.md` (D034, D038, D040,
D044, D049, and D050 for the S32 follow-up), `docs/slices/S32-stop-game.md`,
`src/shared/protocol.ts`, `src/server/rooms.ts`, `src/server/socketHub.ts`,
`src/server/game.ts` (`parseStartGameOptions`, `filterQuestionsByCategory`, `playAgain`
only), `src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/shared/socket.ts`,
`src/web/style.css` (co-host/lobby selectors only), `tests/lobbySync.test.ts` (new),
`tests/ui/lobbySync.ui.ts` (new), `tests/cohost.test.ts` (S31 wiring case),
`tests/options.test.ts`, `tests/roundOptions.test.ts`, `tests/ui/playwright.config.ts`,
`tests/ui/harness.ts`, `tests/ui/tv.ui.ts`, `tests/ui/phone.ui.ts`,
`tests/ui/audit.ui.ts`, `tests/ui/screenshots.ui.ts`,
`tests/fixtures/questions/lt-basics.json`, `package.json`.

## Constraint-by-constraint check

| Spec constraint | Verdict | Evidence |
|---|---|---|
| Server-authoritative room lobby selection with the stated defaults | pass | `Room.lobbyOptions: LobbySelection` (`rooms.ts:86-88`) built by `defaultLobbySelection()` (`rooms.ts:569-575`) = `DEFAULT_LOBBY_OPTIONS` + `this.categories.map(slug)`, i.e. classic / 20000 / mixed / 10 / every pack category (`protocol.ts:66-80`). Set at room creation (`rooms.ts:562`) and never mirrored in a view (grep for local `selectedMode`-style state in `src/web` returns nothing). |
| Reset to defaults on return to `lobby` (`playAgain`/`finished` -> `lobby`) | pass | `rooms.ts:494-495` resets the selection and clears `lobbyDurationChosen` *before* `room.game.playAgain()`, whose `phase` event broadcasts `lobbyOptions` with the defaults (`rooms.ts:876-877`). `game.playAgain()` (`game.ts:739-748`) is the only `finished -> lobby` transition. Proven by `tests/lobbySync.test.ts:492-549`. |
| `setLobbyOptions` accepted only from a host socket or the connected co-host player, others ignored | pass | `rooms.ts:442-444` gates on `mayControlRoom()` (`rooms.ts:689-694`): `room.hosts.has(socket)` or a bound player with `cohost && sockets.size > 0`. Also ignored outside `lobby` (`rooms.ts:445`). Tests: `tests/lobbySync.test.ts:422-463` (plain phone, unbound stranger, selection unchanged afterwards) and `:465-490` (outside the lobby). |
| Validated with the same rules as `startGame`; invalid frame dropped, previous state kept | pass | `parseLobbySelection` (`rooms.ts:128-155`) mirrors `parseStartGameOptions` (`game.ts:122-164`) for mode / durationMs / difficulty / questionCount, and is stricter on categories: every slug must be in the loaded pack, no silent unknown slugs, no crash on non-strings. Returns `null` → early return with no state write and no broadcast. Duplicates and order are normalised to pack order (`rooms.ts:153`). Tests: `tests/lobbySync.test.ts:328-390` (11 invalid frames) and `:393-420`. |
| `lobbyOptions` frame goes only to TV/host sockets and the co-host phone, never non-co-host phones | pass | `sendLobbyOptions` (`rooms.ts:578-587`): `room.hosts`, then players with `player.cohost` only. Called from `setLobbyOptions` (`rooms.ts:453`) and from `broadcast` while `phase === 'lobby'` (`rooms.ts:877`), so a reconnecting TV and a reconnecting co-host also get it (`host()`/`join()` both end in `broadcast`). Never-leaks proof: `tests/lobbySync.test.ts:285-287`, `:318-319`, `:437-440`. |
| Both views render from the frame and both send changes; no independent local state | pass with one narrow gap | TV: `handleLobbyOptions` (`tv.ts:1278-1288`) → `renderLobbySelection` (`tv.ts:239-262`) paints all five control groups; every control handler funnels through `chooseLobbySelection` (`tv.ts:232-235`) which sends `setLobbyOptions`. Phone: `case 'lobbyOptions'` guarded by `youAreCohost` (`phone.ts:1076-1079`) → `applyLobbySelection` (`phone.ts:334-344`); every control goes through `sendLobbySelection` (`phone.ts:301-305`). The S18 `applyCohostDefaults` local seed is gone. Gap: the pre-first-frame fallback can write an empty category list into shared state — see Nice-to-have 1. |
| `startGame` still accepts explicit values and falls back to lobby state | pass | `rooms.ts:465-479`: each field is `fields.X ?? lobby.X`, then `parseStartGameOptions`. Explicit values still win and are still validated as before, so `options.test.ts` behaviour is unchanged. Fallback proven for all five fields at `tests/lobbySync.test.ts:379-386` and `:519-523`. The duration fallback is conditional on `lobbyDurationChosen` — see Nice-to-have 3. |
| `playAgain` unchanged | pass | Only the two reset lines were added (`rooms.ts:494-495`); the auth, phase check and `room.game.playAgain()` call are as in S18 (`cohost.test.ts:495-` still drives it from the co-host socket). |
| No game rule / scoring / reveal / timer / image-flow change | pass | `src/server/game.ts` carries no S31/D049 marker and no edit is visible in the paths S31 needed (`parseStartGameOptions`, `start`, `playAgain`, scoring and event code all unchanged); `socketHub.ts` only adds the `setLobbyOptions` route (`socketHub.ts:61-63`). No timer, reveal, score, `imageReady` or recent-question change. |
| 15-player cap and room lifecycle intact | pass | `MAX_PLAYERS` (`protocol.ts:5`) and the join/ghost-slot path (`rooms.ts` `join`/`takeNumber`) are untouched; `deleteRoom` and the idle timer are untouched; `lobbyOptions` lives on the `Room` object and dies with it. |
| No new dependency | pass | `package.json` `dependencies` = `@fontsource/inter`, `qr`, `ws`; `devDependencies` unchanged from S25/S26. Nothing new is imported: the new code uses only existing modules and `src/shared/protocol.ts` types. |
| No extra protocol fields beyond those named | pass | New types only: `LobbySelection` (`protocol.ts:76-80`), `SetLobbyOptionsRequest` (`protocol.ts:186-188`), `LobbyOptionsMessage` (`protocol.ts:252-254`), plus their union entries (`protocol.ts:206`, `:293`). Exactly `mode`, `durationMs`, `difficulty`, `questionCount`, `categories`. `StartGameRequest` gained no field, only a doc update (`protocol.ts:155-168`). `PhoneRoomMessage.lobbyDefaults` is pre-existing S18 data — see Nice-to-have 6. |
| Lithuanian strings: none new | pass | All lobby labels (`Žaidimo režimas`, `Trukmė`, `Sudėtingumas`, `Klausimų skaičius`, `Kategorijos`, `Visa`, `Lengva`, `Vidutinė`, `Sunki`, `Klasika`, `Fibbage`, `Pradėti žaidimą`, `Tu esi vedantysis`) already existed in S07/S09/S16/S18; the S31 code adds no new UI text to `tv.ts`, `phone.ts` or `style.css`. |

## New protocol surface (for acceptance 4's report)

- Client frame `setLobbyOptions` — `{ type, mode, durationMs, difficulty, questionCount, categories }`,
  routed at `socketHub.ts:61-63`, handled at `rooms.ts:442-454`.
- Server frame `lobbyOptions` — same payload, sent at `rooms.ts:578-587`.
- Shared type `LobbySelection` (`protocol.ts:76-80`), reusing `LobbyOptions` and its defaults.
- No new `ErrorCode`; an invalid or unauthorised frame is dropped silently, like `startGame`.

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui` exit 0 — not run by the
   reviewer (no shell).** Required commands are listed at the end. By inspection nothing looks
   likely to fail: `cohost.test.ts:649-663` asserts the *new* source strings, and all three it
   names exist verbatim (`tv.ts:235`, `phone.ts:304`, `phone.ts:330`) while the two strings it
   forbids (`setSelectedMode('classic');`, `applyCohostDefaults`) are gone. `lobbySync.ui.ts`
   matches `playwright.config.ts` `testMatch: '**/*.ui.ts'`.
2. **WS tests for every listed case — satisfied.** `tests/lobbySync.test.ts`: defaults to the TV
   (`:248-260`), TV change reaches co-host and never the plain phone (`:262-287`), co-host change
   reaches TV and co-host (`:293-319`), invalid mode/duration/difficulty/count/category dropped
   with the previous state intact (`:328-390`), non-host/non-co-host/unbound ignored
   (`:422-463`), outside-lobby ignored (`:465-490`), reset to defaults after the room returns to
   `lobby` (`:492-549`), category order/dedup (`:393-420`), optionless `startGame` uses the lobby
   selection (`:379-386`, `:519-523`). Every case in acceptance 2 is present.
3. **UI tests, both directions plus an equality check before `startGame` — satisfied.**
   `tests/ui/lobbySync.ui.ts:70-114` drives mode, duration, difficulty, count and one category
   tick from the TV to the co-host phone (`:71-85`) and all five back from the phone to the TV
   (`:88-99`), then compares the two painted selections field by field (`readSelection`,
   `:31-49`, asserted `:101-114`) and starts the game from the co-host with that selection
   (`:116-122`). That exceeds the "at least" bar.
4. **Existing tests still pass; new protocol fields listed — partly verified by inspection.**
   `tests/options.test.ts` and `tests/roundOptions.test.ts` carry no S31 marker and make no
   source-level assertions on the views (grep for `src/web`, `tv.ts`, `phone.ts` in both: no
   matches), so they only depend on server behaviour that this slice leaves alone.
   `tests/cohost.test.ts` was updated only in the S18 wiring block; its `lobbyDefaults`
   assertions (`:247`, `:419`) still hold because `rooms.ts:869` still sends the field. The new
   protocol fields are listed above. The delegator must still run the suite.

## Must-fix

None. Every constraint in `docs/slices/S31-lobby-sync.md` is met as written, and I found no
defect that makes the two views disagree in normal use.

## Nice-to-have

1. **A click before the first `lobbyOptions` frame can persist an empty category list in shared
   room state.** `tv.ts:223-229` (`currentSelection`) and `phone.ts:292-297`
   (`currentCohostSelection`) fall back to `categories: []` while `lobbySelection === null`, and
   the TV's mode/duration/difficulty/count buttons are live from mount (`tv.ts:1443-1450`), i.e.
   before the first `room` frame builds `categoryBoxes`. A click in that window sends
   `setLobbyOptions` with `categories: []`, which `parseLobbySelection` accepts (`rooms.ts:143`),
   so both views then paint zero category ticks. Narrow (the window is one socket round-trip on
   the TV; the phone's panel only appears after a `room` frame that already carries the pack
   categories) but it is a write into shared state from uninitialised local data. Small fix:
   make `chooseLobbySelection`/`sendLobbySelection` return early while `lobbySelection === null`,
   so the first `setLobbyOptions` can only ever be built from the server frame.
2. **An empty category list means "all categories" to the game but "nothing ticked" to both
   views.** `filterQuestionsByCategory` treats `[]` as every question
   (`game.ts:166-174`), and `parseLobbySelection` accepts and stores `[]`. Unticking every box
   therefore leaves both views showing no ticks while the round plays the whole pack. This is
   pre-existing `startGame` semantics, not an S31 regression, but S31 now stores and mirrors the
   list in two views, so the mismatch is durable. Cheapest consistent fix: normalise
   `chosen.size === 0` to the full pack inside `parseLobbySelection` (`rooms.ts:143-154`) — a
   client can never legitimately play zero categories, and the existing `categories: []` frame
   from `tests/lobbySync.test.ts:434` then stores the full list instead of an empty one. If the
   product wants "no categories = no questions" instead, that is a `startGame` change and
   belongs in a backlog item, not here.
3. **`lobbyDurationChosen` is a second source of truth for the default duration.**
   `rooms.ts:90-95`, set at `:452`, read at `:473`, cleared at `:495` and `:563`. It exists so an
   optionless `startGame` keeps the game's configured duration on test-tuned servers
   (`tests/results.test.ts:222` injects 3000 ms, `:379` injects 200 ms, `tests/cohost.test.ts:497`
   injects 60 ms, while `defaultLobbySelection()` advertises 20000 ms). Keeping it is the right
   call for S31 — seeding the room default from an injected `questionDurationMs` would broadcast a
   value outside `QUESTION_DURATIONS_MS` and leave no duration button selected. But the flag is
   invisible in the protocol, so please record the deviation in the slice result, and note that
   S32 must clear it on a stop-game reset too.
4. **Extract the lobby-selection reset before S32 needs it.** `docs/slices/S32-stop-game.md:31-32`
   requires the same "reset to defaults per D049" step on stop game. Today it is two inline
   lines inside `playAgain` (`rooms.ts:494-495`). A private `resetLobbySelection(room)` using
   `defaultLobbySelection()` would give S32 one call site instead of a copy.
5. **`lobbyOptions` is re-sent on every roster broadcast while in the lobby.** `rooms.ts:876-877`
   fires on every join, nickname change, co-host change and disconnect. It is idempotent and it
   is what makes the "previous state repeats on a roster broadcast" assertion in
   `tests/lobbySync.test.ts:368-377` cheap, so keeping it is reasonable; be aware it also means a
   roster broadcast that lands between a view's optimistic paint and the server's ack can
   briefly repaint the previous selection (self-healing on the next frame).
6. **`PhoneRoomMessage.lobbyDefaults` is now dead data with a misleading comment.**
   `protocol.ts:248` ("the lobby's starting option values") and `rooms.ts:869` still send the
   static `DEFAULT_LOBBY_OPTIONS` to the co-host phone, but neither view reads it any more. Next
   to the live `lobbyOptions` frame it invites a future worker to render from the wrong field.
   Suggest removing it in a follow-up (it needs the assertions at `tests/cohost.test.ts:247` and
   `:419` updated) or re-documenting it as "static defaults, not room state".
7. **The selection render/send block is duplicated between the two views.** `tv.ts:223-262` and
   `phone.ts:288-331` are near-identical (about 70 lines each: fallback, send, five paint loops,
   checkbox change handler). Not a defect, and S31's scope put the code in both files, but a
   shared `src/web/shared/lobbyControls.ts` would keep them from drifting as S32 and any new
   option touch both.
8. **Test gaps (all small).** (a) No WS test that a *disconnected* co-host cannot set lobby
   options, even though `mayControlRoom` deliberately requires `sockets.size > 0`
   (`rooms.ts:693-694`); a phone that drops straight after `setCohost` would exercise it.
   (b) The invalid-frame loop (`tests/lobbySync.test.ts:349-366`) only waits for the absence of
   `lobbyOptions`; it would also pass if the server answered an `error` frame, so an explicit
   `expect(tv.received.some(frame => frame.type === 'error')).toBe(false)` would pin the
   drop-silently contract. (c) `tests/ui/lobbySync.ui.ts` has no non-co-host phone, so "the plain
   phone's view never changes" is proven only at the WS level (`tests/lobbySync.test.ts:285-287`,
   `:318-319`), not in the browser.

## Commands the delegator must run

    npm run typecheck
    npm test
    npm run build
    npm run test:ui

`npm test` should pick up the new `tests/lobbySync.test.ts` (vitest, default include). `npm run
test:ui` runs `npm run build` first via `pretest:ui` and its `testMatch: '**/*.ui.ts'` picks up
`tests/ui/lobbySync.ui.ts`. No new test file needs registering anywhere.

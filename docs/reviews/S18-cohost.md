# S18 review: co-host on the phone

Reviewer: `reviewer`. Read-only inspection of the working tree (no shell, no git commands run).

Files inspected: `docs/slices/S18-cohost.md`, `docs/decisions.md` (D040, D034, D038, D039),
`src/shared/protocol.ts`, `src/server/rooms.ts`, `src/server/socketHub.ts`,
`src/server/game.ts`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/style.css`,
`tests/cohost.test.ts`, `tests/lobby.test.ts`.

## Constraint-by-constraint check

| Spec constraint | Verdict | Evidence |
|---|---|---|
| `setCohost` only from a host socket of the room | pass | `rooms.ts:360-363` — `socketRoom.get(socket)` + `room.hosts.has(socket)`; a phone socket is rejected. |
| `setCohost` only in `lobby`/`finished` | pass | `rooms.ts:364-365`. Covered by a test that asserts the flag is unchanged mid-question (`cohost.test.ts:440-452`). |
| `null` clears | pass | `rooms.ts:366-371`; unknown/non-string `playerId` returns early and leaves the existing co-host untouched. |
| One co-host per room; promoting another replaces | pass | `rooms.ts:371` sets every other slot false; `cohost.test.ts:246-278`. |
| Flag on the player slot; reconnect keeps it, leaving clears it | pass | `Player.cohost` (`rooms.ts:67`, created `rooms.ts:487`); `leave` → `dropPlayer` removes the slot; `cohost.test.ts:351-390` and `:280-311`. |
| TV frame carries `cohost` | pass | `PlayerView.cohost` (`protocol.ts:99`), filled in `playersView` (`rooms.ts:128`). |
| Phone frame carries `youAreCohost`, co-host-only options | pass | `protocol.ts:222-226`, `rooms.ts:737-747`; the options are spread in only for a co-host and the test asserts absence on every frame a non-co-host received (`cohost.test.ts:222-235`). |
| Co-host options drive the same `startGame` payload as the TV | pass | `phone.ts:1097-1108` sends the identical five fields the TV sends (`tv.ts:1328-1336`); server validates via `parseStartGameOptions` (`game.ts:122-163`). |
| `startGame`/`playAgain` from host or co-host socket | pass | `mayControlRoom` (`rooms.ts:564-570`), used at `rooms.ts:384-387` and `:398-402`. |
| Every other host-only frame stays host-only | pass | `imageReady` still checks `room.hosts` (`rooms.ts:411-413`); `host()` no-ops for a phone socket (`rooms.ts:172-179`); TV-only frames are sent only to `room.hosts`. |
| A co-host is not a host socket | pass | No write to `room.hosts` anywhere in the S18 change; co-host phones receive no TV frames and never call `unlock()`. |
| Game rules / scoring / reveal untouched | pass | `src/server/game.ts` has no S18 changes (no co-host symbols; only the pre-existing `parseStartGameOptions` is used). |
| 15-player cap and room lifecycle unchanged | pass | `MAX_PLAYERS`, `takeNumber`, `detach`, `scheduleIdleCleanupIfEmpty` untouched. |
| TV row control + visible marking | pass | `tv.ts:579-606` — `is-cohost` row class, `Vedantysis` badge, `Vedantysis`/`Nuimti` button; styles at `style.css:309-346`. |
| Phone lobby controls + `Žaisti dar kartą` + note | pass | `phone.ts:129-341` (controls), `:456-478` and `:602-622` (finished screen), `showWaiting` at `:566-573`. |
| Non-co-host phones unchanged | pass | `showWaiting`/`showFinished` gate every new node on `youAreCohost`; the only frame change is the additive boolean. |
| No dependency change | pass | `package.json` not touched; no new imports outside `src/`. |

## Must-fix

None. No defect found that blocks the slice.

Before handoff the delegator must still run the acceptance-1 checks (the reviewer has no
shell): `npm run typecheck`, `npm test`, `npm run build`.

## Nice-to-have

1. **No test that a co-host's other host-only frames are ignored.** `tests/cohost.test.ts`
   covers `startGame`/`playAgain`/`setCohost`, but nothing asserts that a co-host phone's
   `imageReady` (or `host`) is still dropped. A one-assertion test on `imageReady` would
   lock in the "every other host-only frame stays host-only" clause.
2. **Dead `Pradėti žaidimą` control mid-game for a co-host.** `phone.ts:955` falls back to
   `showWaiting()` for a phone with no open question (e.g. a co-host who reloaded after
   answering, or who joined as a spectator). `showWaiting()` shows the whole `cohostPanel`
   regardless of phase (`phone.ts:566-573`), so the co-host sees the lobby controls during a
   running question; the server ignores the click. Gating the panel with
   `youAreCohost && phase === 'lobby'` is enough.
3. **`no_questions` error branch is phone-wide.** `phone.ts:1000-1005` shows `cohostError`
   for any phone; for a non-co-host the element lives in the hidden panel, so a stray
   `no_questions` would be swallowed silently instead of falling through to the existing
   form reset. Unreachable today (only the co-host can trigger it), but gating the branch on
   `youAreCohost` keeps the "non-co-host phones unchanged" invariant explicit.
4. **TV cannot clear a disconnected co-host.** `renderPlayers(connected)` (`tv.ts:684-687`)
   only draws connected players, so a co-host who closed their phone keeps the flag until
   they reconnect or `PLAYER_GRACE_MS` (10 min) removes the slot. That matches "the flag
   lives on the slot", but a dimmed row for a disconnected co-host would let the host clear
   it sooner.
5. **TV and co-host phone can drift on duration/categories after a game.** On return to the
   lobby the TV resets mode/difficulty/count only (`tv.ts:702-708`), while
   `applyCohostDefaults` (`phone.ts:310-318`) resets all four and re-ticks every category.
   The spec allows the phone's own local selection, so this is only cosmetic; resetting the
   same three on both sides, or sending the TV's live selection instead of
   `DEFAULT_LOBBY_OPTIONS` (`rooms.ts:744-746`), would remove the chance of a mismatch.
6. **Redundant guard.** `rooms.ts:569` checks `binding.player.sockets.size > 0`, which is
   always true for the socket that is currently sending (it is in `player.sockets`).
   Harmless; keep for intent or drop for clarity.
7. **Static-source assertions.** `cohost.test.ts:553-590` asserts on literal source
   substrings of `tv.ts`/`phone.ts`. That matches the existing pattern
   (`backlogView.test.ts`, `uiPolish.test.ts`) but will break on any reformat; a DOM-level
   check would be sturdier if one is ever added.
8. **Layout check at 15 players.** `.player-list` uses `minmax(18rem, 1fr)` with
   `font-size: 1.75rem` rows; the extra badge + button may crowd a row on a 720p TV. Worth
   a glance during the manual pass.

## New protocol fields (handoff list)

- `PlayerView.cohost: boolean` — required on every player row (`src/shared/protocol.ts:99`).
- `SetCohostRequest { type: 'setCohost'; playerId: string | null }` — added to `ClientMessage`
  (`protocol.ts:174-177`, `:200`).
- `PhoneRoomMessage.youAreCohost: boolean` — required on every phone room frame
  (`protocol.ts:222`).
- `PhoneRoomMessage.categories?: CategoryOption[]` — co-host phone only (`protocol.ts:224`).
- `PhoneRoomMessage.lobbyDefaults?: LobbyOptions` — co-host phone only (`protocol.ts:226`).
- `LobbyOptions` interface and `DEFAULT_LOBBY_OPTIONS` constant (`protocol.ts:52-67`)
  (`classic` / 20000 ms / `mixed` / 10).
- No new frame `type` in `ServerMessage`; `socketHub.ts:64-67` routes `setCohost`.

## New Lithuanian strings (handoff list)

New in the project:

- `Vedantysis` — TV co-host badge and promote button (`tv.ts:593`, `:599`).
- `Nuimti` — TV clear-co-host button (`tv.ts:599`).
- `Tu esi vedantysis` — co-host note on the phone, lobby and finished screens
  (`phone.ts:132`, `:459`).
- `Žaisti dar kartą` — co-host play-again button (`phone.ts:465`).

Now shown on the phone too (reused from the TV lobby, no new wording):

- `Žaidimo režimas`, `Trukmė`, `Sudėtingumas`, `Klausimų skaičius`, `Kategorijos`
  (`phone.ts:136`, `:166`, `:197`, `:234`, `:265`).
- Option labels `Klasika`, `Fibbage` (`phone.ts:146`); `Visa`, `Lengva`, `Vidutinė`, `Sunki`
  (`phone.ts:203-206`); `Pradėti žaidimą` (`phone.ts:322`).
- Error copy `Pasirinktose kategorijose nėra klausimų` (`phone.ts:1002`, same as `tv.ts`).

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0** — not verified by the
   reviewer (no shell access). The code reads as type-consistent and `tests/lobby.test.ts:173`
   was updated for the new required `PlayerView.cohost`. The delegator must run the three
   commands and confirm exit 0 before handoff.
2. **Unit/WS tests for the listed behaviours** — satisfied. `tests/cohost.test.ts` covers
   every item: promotion flags the TV row and the phone (`:186-243`), replacement
   (`:246-278`), leaving clears the flag (`:280-311`), non-host `setCohost` ignored
   (`:313-346`), reconnect keeps the flag (`:351-390`), co-host `startGame` with its own
   options and `playAgain` (`:395-453`, `:456-522`), non-co-host phone ignored, empty
   category filter → `no_questions` (`:525-547`).
3. **Manual: TV promotes a phone, that phone shows the controls, starts a game, offers
   `Žaisti dar kartą`, other phones stay waiting** — not verified by the reviewer (needs a
   browser). The code paths support it: `showWaiting` (`phone.ts:566-573`) and `showFinished`
   (`:602-622`) swap the panels on `youAreCohost`, and the controls post the same
   `startGame` payload as the TV. Pending a manual pass by the delegator.

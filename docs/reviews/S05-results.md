# S05 scoreboard and podium review

Reviewed the uncommitted S05 change against `docs/slices/S05-results.md`,
`docs/slices/S04-classic-round.md`, `docs/decisions.md` (D002, D019, D021, D031) and
`docs/research/R5-style.md` sections 2, 3 and 4.

Files inspected: `src/server/{game,rooms,app,socketHub}.ts`, `src/shared/protocol.ts`,
`src/web/{tv/tv.ts,phone/phone.ts,style.css}`, `src/web/shared/{avatar,choice,socket}.ts`
(read only where they are called), `tests/{game,classicRound,results}.test.ts`.

I have no shell, so I could not run `git status`/`git diff` to confirm the exact file list,
could not run `npm run typecheck`, `npm test`, `npm run build`, and could not do the manual
play-through (acceptance item 4). Everything below is from reading the code.

## What checks out

- **Phase chain.** `reveal` -> `scoreboard` -> `question` ... -> `finished`, with
  `advanceAfterReveal` going straight to `finished` after the last reveal
  (`src/server/game.ts:439-447`). `REVEAL_DURATION_MS = 5_000` and
  `SCOREBOARD_DURATION_MS = 6_000` (`src/shared/protocol.ts:9-11`), and the scoreboard
  timer re-checks `phaseValue === 'scoreboard'` before opening the next question
  (`game.ts:460-462`). `finished` has no timer and waits for the host.
- **`scoreboard { standings }` shape.** Each entry is exactly
  `{ playerId, number, nickname, score, deltaRank }` (`game.ts:496-506`,
  `protocol.ts:158-170`) — same fields and names as the spec, no extra fields.
- **`deltaRank` across rounds.** Ranks are recomputed per scoreboard as
  `1 + count(score > mine)` (`game.ts:493-496`) and the delta is `previous - current`
  (`game.ts:503-504`), so positive means moved up. `previousRanks` is reset on `start()`
  (`game.ts:309`) and on `playAgain()` (`game.ts:326`), so the first scoreboard of every
  game is 0 for everyone. `tests/game.test.ts` covers an overtake (p2 2 -> 1 gives +1,
  p1 1 -> 2 gives -1) and a tie jump (p3 rank 3 -> 1 gives +2).
- **Tie rank math.** Sort is score descending then `number` ascending
  (`game.ts:495`); shared rank 1 and a skipped rank 3 follow from the
  `1 + strictly higher` rule on both the server and the two clients (`tv.ts:549-559`,
  `phone.ts:238-245`). Ranks are computed over the whole list before slicing, so the
  TV's top 5 still shows the true rank of a tied 5th place (`tv.ts:360-361`).
- **`playAgain`.** Host-only and `finished`-only: `rooms.ts:309-315` returns early on
  `!room.hosts.has(socket)` and on `phase !== 'finished'`, and `Game.playAgain()` itself
  returns `false` outside `finished` (`game.ts:318-334`). A phone socket has a
  `socketRoom` entry but is never in `room.hosts`, so it cannot restart the room — and
  `tests/results.test.ts` asserts exactly that. It zeroes scores, keeps the players,
  clears the previous ranks, sets `lobby` and emits `phase`, which the registry turns
  into a `room` broadcast (`rooms.ts:478-480`). The TV's `Pradėti žaidimą` is enabled
  again because the lobby branch only disables it when no player is connected
  (`tv.ts:236`).
- **Late joiner / spectator.** `syncPlayers` only promotes a new roster member to
  participant in `lobby` or `finished` (`game.ts:272-278`); `submitAnswer` rejects
  non-participants (`game.ts:349`); the `question` and `reveal` fans exclude them
  (`rooms.ts:452-472`), and `join()` does not resend an open question to them
  (`rooms.ts:239-245`). `buildScoreboard` iterates `this.participants`, not the roster,
  so spectators never appear in `standings` (`game.ts:483`). The spectator also does not
  block the early end (`allConnectedAnswered` only looks at connected participants,
  `game.ts:511-518`) or inflate `progress.total` (`game.ts:534-543`).
- **Phone never gets `correctIndex`.** `rooms.ts:463-472` sends phones
  `{ type: 'reveal', index }` only, `sendActiveState` is host-guarded
  (`rooms.ts:493-496`), and `tv.ts:491` only renders a reveal frame that actually
  carries `correctIndex`. The phone's `handleMessage` never accepts a `points` payload.
- **XSS.** Every nickname/choice render goes through `textContent`
  (`tv.ts:634-639`, `tv.ts:584`, `phone.ts:462-466`, `phone.ts:290`). The only
  `innerHTML` in the TV is the QR SVG (`tv.ts:237`), which is built from the server's
  `/api/info` LAN URL, not from player input.
- **Strings.** All eight spec strings are present verbatim: `Rezultatai`
  (`tv.ts:129`), `Kitas klausimas` (`tv.ts:133`), `Laimėtojas` (`tv.ts:158`),
  `Žaisti dar kartą` (`tv.ts:172`), `Tu esi N vietoje` (`phone.ts:258`, `phone.ts:270`),
  `Laukiama kito klausimo` (`phone.ts:138`), `Žaidimas baigtas` (`phone.ts:148`),
  `Laukiama šeimininko` (`phone.ts:159`).
- **Rendering details.** Two columns past seven rows (`tv.ts:414-415`,
  `style.css:549-551`), no number badges on the phone, the podium puts 2nd left, 1st in
  the middle, 3rd right and lists tied players side by side (`tv.ts:403-412`), and the
  podium animation is behind `@media (prefers-reduced-motion: no-preference)`
  (`style.css:788-809`, D031).

I found no defect that blocks acceptance. The items below are minor.

## Must-fix

None.

## Nice-to-have

1. **A TV that reconnects during `scoreboard` shows a fresh 6 s countdown.**
   `tv.ts:458-470` starts the countdown from `Date.now() + SCOREBOARD_DURATION_MS` when
   the `scoreboard` frame arrives. `rooms.ts:493-510` re-sends that frame to a host that
   reconnects mid-scoreboard, so the TV counts a full 6 s when the server may open the
   next question in 1 s. Display-only (the server owns the real timer), so the fix is
   cosmetic: carry an `endsAt`-style field on `ScoreboardMessage`, or note it as known
   behaviour in `docs/backlog.md`. `src/web/tv/tv.ts:458-470`.

2. **The TV's first `progress.total` of a question counts spectators.**
   `handleQuestion` seeds `total` from `room.players.filter(connected).length`
   (`src/web/tv/tv.ts:273`), which includes a mid-game spectator, so the very first paint
   can read `Atsakė 0 iš N+1`. The server's `progress` frame lands immediately after and
   corrects it. One-line fix if you care: drop the local seed and wait for `progress`.

3. **One stale frame on the finished screens.**
   `phase` is emitted before `scoreboard` (`src/server/game.ts:472-474`, `game.ts:467-471`),
   so the TV's `applyRoom` renders the podium from the previous inter-question snapshot
   (`src/web/tv/tv.ts:250-255`) and the phone renders `ownPlace()` from the previous
   `standings` (`src/web/phone/phone.ts:263-271`) until the `scoreboard` frame arrives
   on the next message. Harmless in practice (both frames are adjacent), but reordering
   the two emits — `scoreboard` first, `phase` second — would remove the double paint
   everywhere, since the clients key off `currentPhase`/`phase` rather than the order.
   Note that `tests/results.test.ts:241-246` waits for the `room` frame before the
   `scoreboard` frame, so such a reorder would need matching test edits.

4. **A spectator's phone shows the scoreboard panel before flipping to the waiting
   panel.** `showScoreboard` gates on `standings !== null && ownPlace() === null`
   (`src/web/phone/phone.ts:246-250`), but `standings` is still cleared at the first
   scoreboard, so the spectator sees the empty scoreboard panel until the `scoreboard`
   frame arrives. Deciding on `ownPlace() === null` alone (once `me` is known) would keep
   a spectator in the waiting view throughout. `src/web/phone/phone.ts:246-262`.

5. **A joiner at `finished` is marked a participant of the game that just ended.**
   `acceptingPlayers` includes `finished` (`src/server/game.ts:272`), so `isParticipant`
   is `true` for a player the final `standings` snapshot does not contain. Nothing reads
   `isParticipant` in `finished` today, and `playAgain` re-includes everyone anyway, so
   it is inert — but the comment on `isParticipant` ("takes part in the current game")
   becomes slightly untrue. Either restrict `acceptingPlayers` to `lobby`, or say so in
   the comment. `src/server/game.ts:272-278`.

6. **`deltaRank` is not adjusted for a roster removal between scoreboards.**
   `previousRanks` keeps the ranks of a player who left the room mid-game
   (`src/server/game.ts:263-268`, `game.ts:506`), so if the rank-1 player quits, everyone
   below them shows an up arrow for a rank change they did not earn. Matches the spec's
   literal `previous rank minus current rank`, so this is only a note; a one-line tweak
   would be to leave leavers out of both sides.

7. **`tests/results.test.ts` depends on wall-clock margins.** The overtake ordering
   relies on `await delay(50)` producing a strictly different `scoreForAnswer` value
   (`tests/results.test.ts:210-216`) and the phone `playAgain` negative case relies on a
   150 ms wait (`tests/results.test.ts:263-268`). Both pass with the configured 3 s
   question window, but they are the kind of assertions that bite on a loaded CI box.
   An injected clock or a wider margin would harden them.

8. **New Lithuanian strings to list in the worker's result.** From the diff:
   `Taškai` (`src/web/phone/phone.ts:454`), `Tu esi N vietoje`
   (`src/web/phone/phone.ts:258`, `270`) and `Laukiama šeimininko`
   (`src/web/phone/phone.ts:159`). The last two are quoted in the slice; `Taškai` is not
   in R5 section 4 or the S04 list, so it needs to appear in the result as a new string
   (`docs/slices/S05-results.md`, Constraints). I could not see the worker's result and
   so could not confirm it was listed. The remaining new strings (`Rezultatai`,
   `Kitas klausimas`, `Laimėtojas`, `Žaisti dar kartą`, `Žaidimas baigtas`,
   `Laukiama kito klausimo`) are all in R5 section 4 or the S05 spec.

## Could not verify without a shell

- `git status` / `git diff`: that the change is limited to the eleven files named in the
  task and that nothing else in the tree was touched.
- `npm run typecheck`, `npm test`, `npm run build` (acceptance item 1) and therefore that
  all three test files actually pass together.
- Acceptance item 4, the manual run: the podium and full list on a real TV, the
  `Žaisti dar kartą` flow, and readability of a 15-player list in two columns.
- That `dist/web` is rebuilt before any manual check, and that the CSS in
  `src/web/style.css:377-590` and `744-790` renders as intended at TV scale.
- Whether the worker's result listed the new Lithuanian strings and the commands it ran.

# S04 classic round review

Reviewed the uncommitted S04 change against `docs/slices/S04-classic-round.md`,
`docs/decisions.md` (D002, D006, D016, D020, D021, D031), `docs/research/R5-style.md` and
`docs/slices/S03-rooms.md` for the protocol already in place.
Files inspected: `src/server/{game,app,questions,rooms,socketHub}.ts`,
`src/shared/protocol.ts`,
`src/web/{main.ts,tv/tv.ts,phone/phone.ts,shared/choice.ts,shared/avatar.ts,shared/socket.ts,style.css}`,
`tests/{game,classicRound,lobby}.test.ts`, `data/questions/lt-basics.json`, `package.json`.

I have no shell, so I could not run `git status`/`git diff`, `npm run typecheck`,
`npm test`, `npm run build`, or the manual play-through. Everything below is from reading
the code, except the claims I mark as unverified.

Overall: the round loop matches the spec closely. The pure `Game` module is genuinely pure
(injected clock and random), the deadline rule is `answeredAt > endsAt` on both the accept
path and the timer path, scoring is `500 + round(500 * remaining / durationMs)` clamped to
500..1000, duplicate answers are rejected by `answers.has(playerId)`, the phase guard on
`startGame` is host-only and lobby-only, the shuffle is a real Fisher-Yates permutation and
`correctIndex` is computed against the shuffled order, the phone never renders the prompt
and never receives `correctIndex` through the normal reveal path, and every new string is
either from R5 section 4 or listed below. One real defect: a phone socket can make the
server send it the TV-only reveal.

## Must-fix

1. **A phone socket that sends `host` receives the TV reveal, including `correctIndex`.**
   - `src/server/rooms.ts:115-120`: `host()` resolves the room with
     `this.socketRoom.get(socket)` and, when it finds one, calls
     `this.sendActiveState(existing, socket)` **without checking `room.hosts.has(socket)`**.
   - `src/server/rooms.ts:198`: `join()` also writes `this.socketRoom.set(socket, room)`,
     so every phone socket has a `socketRoom` entry.
   - `src/server/rooms.ts:436-446`: `sendActiveState` sends `currentQuestion` and
     `currentProgress` in the `question` phase, and the full `RevealMessage` (`correctIndex`,
     `choices`, `counts`, `points`) in the `reveal` phase.
   - Repro: a joined phone sends `{"type":"host"}` during the reveal →
     `socketHub.ts:41-43` → `registry.host(socket)` → `existing` is its own room →
     `sendJson(socket, reveal)` with `correctIndex` and every player's points delta. During
     the `question` phase the same frame re-sends the `question` to that phone, which also
     resets its local `answeredChoice`/`questionClosed` (`phone.ts:308-312`).
   - Why it matters: the slice says the correct answer is never sent to phones, and the
     reveal frame is commented "TV only … must never reach the phones"
     (`protocol.ts:140`). `rooms.ts:420-429` deliberately sends phones a minimal
     `{type:'reveal', index}`; this path bypasses that split. The reachable data is only
     the reveal of the question that just closed (the answer is already public on the TV),
     so it cannot win a question still in play — but it is a one-frame, trivially
     triggered break of the authority boundary and of D006, and the phone socket is not in
     `room.hosts`, so the frame is supposed to do nothing at all.
   - Small fix: take the reconnect branch in `host()` only for a real host socket
     (`if (existing !== undefined && existing.hosts.has(socket)) { … }`), and make
     `sendActiveState` defensive with `if (!room.hosts.has(socket)) return;` at the top. A
     TV that reloads opens a fresh socket with no `socketRoom` entry, so its reconnect path
     is unchanged. Add a test that a phone `host` frame during the reveal gets no
     `correctIndex`.

## Nice-to-have

1. **The `question` frame field is `questionType`, not the spec's `type`.**
   - `src/shared/protocol.ts:125-127` (`questionType: QuestionType`, with a comment that the
     frame discriminator already uses `type`), `src/server/game.ts:286-288`, read at
     `tv.ts:205-209` and `phone.ts:308`, asserted in `tests/game.test.ts:194,343` and
     `tests/classicRound.test.ts:190`.
   - The spec writes `question { index, total, type, prompt, choices, endsAt }`, which is
     impossible as JSON because `type` is already the frame discriminator. The rename is
     the correct resolution, but it is recorded only in a code comment. S05/S06 will build
     on this shape, so amend the slice text (or record it as a decision) before it hardens.
     No code change is needed.
   - Same class of wording issue: the spec sends the `reveal` "to all", which contradicts
     "the correct one is never sent to phones". `rooms.ts:420-429` resolves it correctly
     (full reveal to hosts, `{type:'reveal', index}` to phones); the spec text should say
     so.

2. **Phones receive `prompt` in the `question` frame, which the phone view never uses.**
   - `src/server/rooms.ts:411-417` fans the whole `QuestionMessage` out to phone sockets;
     `phone.ts:200-232` renders only `choices`. `tests/classicRound.test.ts:190` even
     asserts the phone and TV frames are identical.
   - `choices` is needed (the spec allows the choice text on the phone as the one exception
     to R5 section 1), but `prompt` is not, and R5 section 1 keeps the question off the
     phone on purpose. If the delegator reads the slice as "no question text on phones",
     send phones a frame without `prompt`; otherwise record the reading. The test above has
     to follow whichever way it goes.

3. **A phone that blips loses the question the moment the others finish.**
   - `src/server/game.ts:353-358` ends the question when every **connected** player has
     answered, and `syncPlayers` (`game.ts:227-230`) calls it on every roster change. With
     two players, if P1 answers and P2's socket drops (screen lock, Wi-Fi roam), the
     question closes at once; P2's reconnect inside the grace period lands in the reveal and
     P2 never gets the rest of a 20 s window.
   - Spec-legal and tested (`tests/game.test.ts:313-326`), and the `connected.size === 0`
     guard (`game.ts:355`) already blocks the worse version. It is still the one behaviour I
     expect to bite at a real party. If it stays, list it as an assumption in the slice
     result so the user can veto it.

4. **The phone shows `Atsakymas priimtas` for an answer the server rejected.**
   - `src/web/phone/phone.ts:256-261` sets `answeredChoice` and repaints before any server
     acknowledgement, and the server rejects silently by spec, so nothing corrects it. A tap
     that lands after `endsAt` (or during `reveal`, before the phone's reveal frame arrives)
     leaves the player looking at `Atsakymas priimtas` and then at 0 points.
   - `QuestionMessage` already carries `endsAt` (`protocol.ts:130`), so locking the buttons
     at `Date.now() >= endsAt` closes the honest case in a few lines.

5. **Duplicate choice texts make one correct-looking tile score 0.**
   - `src/server/game.ts:134-152`: `shuffleChoices` finds the correct entry with
     `question.choices.indexOf(question.answers[0])`, which returns the first match, while
     `parseClassicQuestion` (`game.ts:101-108`) accepts duplicate choice strings. With
     `choices: ["Vilnius", "Vilnius", …]` the reveal marks one tile correct and its
     identical twin scores 0.
   - Unlikely in an authored pack, and the protocol can only carry one `correctIndex`.
     Cheapest fix: reject duplicate choice texts in `parseClassicQuestion`, next to the
     existing "correct text must be among the choices" check.

6. **Departing players keep a key in every `reveal.points`.**
   - `src/server/game.ts:313` seeds `points` from every key of `this.scores`, and no key is
     ever deleted (`game.ts:215, 260`). After an explicit `leave` or a ghost eviction
     (`rooms.ts:337-355`) the departed `playerId` still appears in `points` and the map
     grows for the life of the room.
   - Harmless today: the TV looks players up in `room.players` and drops unknown ids
     (`tv.ts:245-253`). A `reveal` payload carrying ids of players no longer in the room is
     still noise a later scoreboard (S05) could trip over. Fix if you like: build `points`
     from `open.answers` plus the connected ids, or prune `scores` when a player is
     dropped.

7. **`Atsakė K iš N` can jump on the first answer.**
   - `tv.ts:202-205` seeds `progress.total` from the last `room` broadcast (connected
     players only), because no `progress` frame is sent when a question opens; the server's
     `buildProgress` (`game.ts:367-378`) uses connected ∪ already-answered. With one
     connected player and one player who answered and then dropped, the TV can show
     `0 iš 1` and then `2 iš 2`.
   - Small fix: emit one `progress` right after the `question` event in `openQuestionAt`.

8. **`questionCount` in `/api/info` is dead.**
   - `src/server/app.ts:51,94` sends it and `tv.ts:15-18` types it, but the TV never renders
     it (it takes `total` from the `question` frame, `tv.ts:207`). Either show it on the
     lobby or drop the field. Note it also counts fibbage questions
     (`loadQuestionCount`, `questions.ts:30-32`), which is not the number a classic run
     plays — a second reason not to surface it as-is.

## Verified as compliant (no action)

- **Deadline races.** `game.ts:252-253` rejects `answeredAt > endsAt` at accept time and
  `game.ts:296-300` ends the question on its own timer; an answer exactly at `endsAt` is
  accepted and scores 500, matching `Date.now() > endsAt` in the spec. If the timer fires
  late, a late answer is still rejected because the accept path checks the clock, not the
  phase alone. The timer callback re-checks phase and question index (`game.ts:299`).
- **Wrong phase / wrong question / duplicate.** `game.ts:246-251` guards phase, question
  index, `choice` type, integer and range, and `answers.has(playerId)` before any clock
  read or score write; `submitAnswer` returns `false` with no event and no score change.
  `tests/game.test.ts:242-265` covers `index=1`, `99`, `-1`, `1.5`, `'0'`, a late answer and
  an answer during the reveal.
- **Double scoring.** The first accepted answer stands (`game.ts:256-261`); each question
  gets a fresh answers `Map` (`game.ts:293`); a second answer from the same player is
  rejected in design and test (`tests/game.test.ts:218-240`).
- **Disconnected players.** Points are applied at accept time, so a player who drops after
  answering keeps the score and the answer still counts in `reveal.counts`
  (`tests/game.test.ts:291-311`); a player with no answer gets 0 and is listed in `points`.
- **`startGame` guard.** `rooms.ts:269-277` requires the socket to be in `room.hosts` and
  the phase to be `lobby`; anything else is ignored with no error frame. The empty-set case
  answers `no_questions` on that socket only and leaves the room in `lobby`
  (`tests/classicRound.test.ts:257-295`); the TV renders `Nėra klausimų žaidimui`
  (`tv.ts:311-313`) and the host can retry.
- **Selection and shuffle.** `selectClassicQuestions` keeps `multiple_choice` and
  `true_false` in pack order and skips the seed pack's two fibbage questions
  (`tests/game.test.ts:135-175`); `shuffleChoices` is a Fisher-Yates permutation with the
  correct index recomputed from the shuffled order, clamped against a `random()` of 1
  (`tests/game.test.ts:357-376`).
- **`correctIndex` never on the question path.** `QuestionMessage` has no such field
  (`protocol.ts:122-131`), `currentQuestion` returns the same message the phones already
  have, and `handleGameEvent` sends the TV reveal only to `room.hosts`. The only hole is
  must-fix 1.
- **Reconnect states.** TV mid-question: `sendActiveState` sends the question plus current
  progress and `broadcast` follows (`rooms.ts:127-128, 436-446`); `tv.ts:274-289` recomputes
  the ring from `endsAt`. TV mid-reveal: the reveal is re-sent and `applyRoom` repaints the
  points once the roster lands (`tv.ts:196, 245-263`). Phone mid-question: `join` re-sends
  the question unless the player already answered (`rooms.ts:214-218`); a reloaded phone
  that already answered shows `Laukiama kitų atsakymų`, which is acceptable because the
  spec only promises the answer screen when it has not answered. Phone in `finished`:
  `handleRoom` switches to the finished screen (`phone.ts:263-279`).
- **XSS.** Every player value and every choice goes through `textContent`
  (`tv.ts:153-165, 356-380, 419-424`, `phone.ts:200-232, 359-364`). The one `innerHTML` is
  the QR SVG (`tv.ts:184`), whose input is the server-derived `lanUrl` plus a room code from
  the restricted alphabet. Lithuanian strings are literals in code.
- **Server authority and D002.** No runtime network calls in the new code; the answer
  window, scoring and phase live in `game.ts`; the phone only sends `answer`.
- **Motion.** CSS transitions sit behind `@media (prefers-reduced-motion: no-preference)`
  (`style.css:455-467`); the only JS-driven motion is the functional countdown ring the
  spec asks for.
- **Out of scope confirmed untouched.** No scoreboard/podium, no fibbage play, no images,
  no audio, no persistence. A finished room has no way back to `lobby` (`startGame` is
  lobby-only); that belongs to S05.

## New Lithuanian strings added in S04

- `Atsakymas priimtas` (`phone.ts:248, 253`) — required verbatim by the slice.
- `Nėra klausimų žaidimui` (`tv.ts:312`, `phone.ts:26`) — new; noun phrase, no formal
  address, matches the R5 section 4 tone.
- `Klausimas N iš M`, `Atsakė K iš N`, `Teisingas atsakymas`, `Žaidimas baigtas`,
  `Laukiama kitų atsakymų`, `Pradėti žaidimą`, and the `✓` tile's `aria-label`
  `Teisingas atsakymas` — all from R5 section 4.
- `+N` on the reveal point rows (`tv.ts:263`) is a number, not copy.

## Could not verify (delegator must run these)

- `npm run typecheck`, `npm test`, `npm run build` — no shell. In particular I could not
  confirm the Vitest run passes with the short `questionDurationMs: 3000` /
  `revealDurationMs: 60` server options and the queued-message client in
  `tests/classicRound.test.ts`, nor that the 15 s timeouts are comfortable.
- `git status` / `git diff` — I could not confirm which reviewed lines are new in S04
  versus carried over from S03. Must-fix 1 may predate S04 at `rooms.ts:115-120` and
  `:198`; it only becomes a leak with S04's `sendActiveState` reveal at `:444-445`.
- Manual acceptance check 4 (host on the TV, two phones, four questions, reveal with
  points, automatic advance to `finished`).
- Real-device rendering: the countdown ring at `7rem` on a 1080p TV, the 2-column grid with
  4 or 2 tiles, the phone button layout on a small screen, and the QR size.
- Whether `dist/web/index.html` exists for the tests' `webRoot` (the tests never fetch the
  page, so it should not matter, but I could not run them).

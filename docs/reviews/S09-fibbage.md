# S09 fibbage-style mode review

Reviewed the uncommitted S09 change against `docs/slices/S09-fibbage.md`,
`docs/slices/S07-options-feedback.md`, `docs/decisions.md` (D002, D016, D019, D020, D021,
D031, D034) and `docs/research/R5-style.md` section 4, in these files:
`src/server/game.ts`, `src/server/rooms.ts`, `src/server/socketHub.ts`,
`src/server/questions.ts`, `src/server/app.ts`, `src/shared/protocol.ts`,
`src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/style.css`,
`tests/game.test.ts`, `tests/options.test.ts`, `tests/fibbage.test.ts`,
`tests/fibbageRound.test.ts`.

I have no shell. I could not run `git status`/`git diff` (so I cannot confirm the exact
changed-file list or which lines are new), could not run `npm run typecheck`, `npm test`,
`npm run build` (acceptance 1), and could not do the manual TV/phone run (acceptance 4).
The layout numbers below are static arithmetic on `style.css`, not a rendered check.

## What checks out

- **Mode selection and start validation.** `parseStartGameOptions` (`game.ts:100-130`) maps
  a missing `mode` to `classic`, accepts only `classic`/`fibbage` and returns `null` for
  anything else, exactly like a bad `durationMs`; `Game.start` (`game.ts:586-617`) filters
  the fibbage set by category and returns `false` on an empty set *before* touching
  `this.mode`/`playFibbageQuestions`, so a failed start leaves the room in `lobby`
  unchanged; `rooms.startGame` (`rooms.ts:343-354`) answers `no_questions`. The TV lobby has
  `Žaidimo režimas` with `Klasika`/`Fibbage` (`tv.ts:112-146`), `Klasika` selected by
  default, the same category checkboxes for both modes, and the checkboxes are now built
  from classic + fibbage questions (`rooms.ts:111-125`).
- **Lie validation.** `normalizeLieText` (`game.ts:144-152`) trims and collapses inner
  whitespace, rejects empty and over-80 (counted in code points), and `submitLie`
  (`game.ts:698-718`) rejects a text equal to *any* accepted truth via `lieKey` (trim +
  lower-case), returns `lie_is_truth` for it and `ignored` for every other bad frame —
  wrong index, non-string, non-participant, duplicate, past `endsAt`. First lie per player
  stands. `rooms.lie` sends an error only for `lie_is_truth` (`rooms.ts:372-379`), and the
  phone re-enables the form and shows `Tai teisingas atsakymas, sugalvok kitą`
  (`phone.ts:687-694`, `phone.ts:33`). Confirm-by-test: `tests/fibbage.test.ts:278-306`
  covers the empty, 81-char, wrong-index, non-participant, `'  neries '`, `'NERIES'`,
  duplicate and late cases.
- **Vote options.** `buildVoteOptions` (`game.ts:925-947`) takes `answers[0]` as the single
  truth option plus every submitted lie, merges by `lieKey` (case-insensitive trimmed),
  drops the truth defensively, and `shuffleList` (`game.ts:361-372`) is a non-mutating
  Fisher-Yates. `VoteMessage.options` is `string[]` of plain texts only (`game.ts:953-961`),
  so no author name can reach a phone before `fibreveal`.
- **Own-lie vote bypass is closed server-side.** `submitVote` (`game.ts:722-741`) ignores a
  vote whose option lists the caller in `authors` (`game.ts:731-732`), so the disabled
  `.is-own-lie` button on the phone (`phone.ts:497-508`) is only a convenience. Merged lies
  put both authors on the one option, so neither can vote it. First vote per player stands;
  bad index, wrong `index`, non-participant and late votes are ignored.
- **Scoring.** `endVote` (`game.ts:984-1059`) pays +1000 to each voter of the truth option
  and `FIBGAGE_LIE_VOTE_POINTS * voteCount` to *every* author of a merged lie, adds the
  deltas to `scores` immediately, and emits `points` as the per-round delta for every
  participant (0 included). Truth gets no author. Tests assert the merged-lie payout
  twice (`tests/fibbage.test.ts:370-375` with 2 votes on the merged lie).
- **No leaks before `fibreveal`.** `FibRevealMessage` (authors, votes, `points` map) goes
  only to `room.hosts` (`rooms.ts:545-556`, `sendActiveState` `rooms.ts:584-611`);
  `phoneFibRevealFor` (`game.ts:743-757`) returns the 5-field phone frame and `null` for
  spectators and outside `fibreveal`; `join` re-sends only the phone shape (`rooms.ts:284`).
  `progress`/`answeredIds` is hosts-only and is not even emitted in fibbage. Scores change
  only at `endVote`, and the `phase` broadcast that carries the new totals is emitted after
  the `fibreveal` frames (`game.ts:1056-1057`), so nothing leaks during `lie`/`vote`.
- **Phase and timer races.** Every timer callback re-checks `disposed`, `phaseValue` and the
  open-structure index (`game.ts:917`, `:977`, `:1053`); each transition clears the timer
  first; `endLie`/`endVote`/`endQuestion` early-return on a phase mismatch, so a late frame
  or a double early end cannot open a phase twice. `syncPlayers` (`game.ts:566-578`) can
  also end a phase when the connected set shrinks, which is the right behaviour when a
  silent player drops.
- **Mode reset.** `Game.playAgain` sets `mode = 'classic'` and clears the lie/vote/reveal
  state (`game.ts:620-646`); the TV resets the lobby buttons to `Klasika` on any transition
  back to `lobby` (`tv.ts:516-519`).
- **XSS and length caps.** Every player string is a text node: lie text on the TV
  (`tv.ts:696-702`), vote options on both views (`tv.ts:606-608`, `phone.ts:491-495`),
  author nicknames (`tv.ts:707-711`), error text. The only `innerHTML` in either view is
  the pre-existing QR SVG of the host's own URL. Lie length is capped server-side
  (`MAX_LIE_LENGTH`, `game.ts:148`) and mirrored in the phone input (`phone.ts:160`, `:772`).
- **Message shapes and strings.** `lie`, `vote`, `fibreveal` (TV and phone) match the spec
  field for field, including `authorNickname: null` for the truth. All spec strings are
  present: `Pateikti`, `Tai teisingas atsakymas, sugalvok kitą`, `Balsuok už teisingą
  atsakymą`, `Tai tiesa ar kažkieno melas?`, `Teisingas atsakymas`, `Žaidimo režimas`,
  `Klasika`, `Fibbage`, `Surinkai N taškų`, `Neteisingai` — except the one typo in
  Must-fix 1. `fibreveal` is fixed at 8000 ms through `FIBREVEAL_DURATION_MS` and is not
  scaled by the host's `durationMs` (`game.ts:1049-1054`, tested at
  `tests/fibbage.test.ts:544-548`).
- **Test coverage matches acceptance 2 and 3.** Selection/category filter, lie rules, merge
  and payout, shuffle as a permutation, own-lie and duplicate votes, early ends on submit
  and on vote, the 8 s reveal, the 6 s scoreboard between questions, `finished` and
  `playAgain` are all covered in `tests/fibbage.test.ts`; the WS round trip with leak
  assertions over every frame a phone ever received is `tests/fibbageRound.test.ts`.

## Must-fix

1. **Wrong Lithuanian string on the phone lie screen.** `phone.ts:451` sets
   `fibHeading.textContent = 'Sugalvok įtinkamą melą'` — one letter is missing. Both the
   slice constraint list (`docs/slices/S09-fibbage.md`, "Lithuanian strings") and
   `docs/research/R5-style.md:23` say `Sugalvok įtikinamą melą`. It is the headline
   instruction of the lie phase, so it is on every player's screen for the whole round.
   Small fix: `'Sugalvok įtikinamą melą'`. Nothing else in the file refers to it.

## Nice-to-have

1. **TV author label wording differs from the spec example.** `tv.ts:710` renders
   `— ${option.authorNickname}`, so the TV shows `Kaunas — Aistė`, while the spec's example
   is `... — Jono melas` (which carries the word *melas* and a genitive nickname). Showing
   the nickname alone satisfies the literal "with its author nickname", and a genitive rule
   is not something to invent here, but if the user wants the word *melas* the change is
   `— ${authorNickname} melas` at `tv.ts:710` plus the `authorNickname` doc line. Worth one
   line of confirmation rather than a change. Merged lies print `— Jonas, Aistė`
   (`game.ts:1030-1036`), a natural extension the spec does not mention.

2. **A round where nobody wrote a lie hands every voter a free +1000.** With no lies,
   `buildVoteOptions` (`game.ts:925-947`) returns the bare truth option; the vote screen
   then shows one option, which is obviously the truth, and every connected participant
   who taps it gets `FIBGAGE_TRUTH_POINTS`. Reachable by two players timing out on the lie
   phase, or by one player in a one-player room. The spec does not cover the case, so this
   is the delegator's call: either skip the `vote` phase when `open.options.length === 1`
   (go to `fibreveal` with all-zero deltas) or record the acceptance in
   `docs/decisions.md`. The related effect with two players — the lie author can never vote
   their own lie, so their only option is the truth and they score +1000 every round — is
   written into the scoring rule and is not a defect.

3. **Early end counts connected participants, not all participants.** `allConnectedSubmitted`
   / `allConnectedVoted` (`game.ts:1105-1123`) and the `syncPlayers` hook
   (`game.ts:571-577`) ignore a participant whose socket dropped, so a disconnected
   non-submitter lets `lie`/`vote` end before the timer. That is better play behaviour and
   matches classic mode's `allConnectedAnswered`, but the S09 wording says "All participants
   submitted". Either align the spec text or leave it — no code change recommended.

4. **Many-player vote screens can overflow.** Static arithmetic on `style.css`: the TV vote
   grid is 2 columns of `min-height: 7rem` tiles (`style.css:422-433`), so 10+ players
   (10+ lies plus the truth) reach ~6 rows ≈ 780 px plus the timer row, heading and prompt
   and pass a 1080p window, with no scroll affordance on a TV; the phone stacks full-width
   72 px `answer-button`s (`style.css:1142-1151`), so ~7+ options already need scrolling
   during a timed phase. A denser vote-only grid (3-4 columns on the TV above ~6 options,
   two columns on the phone) keeps the standard 3-8 player party on one screen. I could not
   render this, so treat the thresholds as estimates.

5. **`MAX_LIE_LENGTH` is re-typed as a literal 80 on the phone.** `phone.ts:160`
   (`maxLength = 80`) and `phone.ts:772` (`[...normalized].length > 80`) duplicate the
   protocol constant exported as `MAX_LIE_LENGTH`, so a future change to the cap would
   diverge between client and server. Importing the constant is a two-line change. Same
   line: an empty-field submit returns silently (`phone.ts:772`), so a player who taps
   `Pateikti` with nothing typed gets no feedback at all.

6. **An over-long `lie` frame closes the phone socket instead of being ignored.** The
   WebSocket server keeps `maxPayload: 4096` (`app.ts:126`, pre-existing S03 guard) while
   S09 adds the first free-text phone field; a frame with a multi-kilobyte `text` is killed
   by `ws` (close 1009) rather than reaching `submitLie`'s silent ignore. Unreachable from
   the shipped phone (the input caps at 80 characters), so it only matters against a
   scripted client. Acceptable as is; noted so the behaviour is a known one.

7. **The phone's correct-reveal heading reads `Teisingai!` while classic says `Teisingai`.**
   `phone.ts:526` vs `phone.ts:561`. The S09 spec writes `Teisingai! +N`, so this follows
   the spec, but the same bullet also asks for "the classic phone tone". One word of
   confirmation; the fix is one character either way.

8. **A phone that reconnects during `fibreveal` may get its reveal frame twice.**
   `rooms.join` attaches the socket (`rooms.ts:266-272`) and then calls `syncGame`
   (`rooms.ts:277`), which can trigger `endVote()` because the returning player had already
   voted; the `fibreveal` event is then delivered to the already-attached socket
   (`rooms.ts:545-556`) *and* `join` sends `phoneFibRevealFor` again at `rooms.ts:284`.
   Both frames are identical, so the phone just re-renders. Harmless; no change needed.

9. **A phone that reloads after acting stays on the lobby waiting text for the rest of the
   phase.** `rooms.join` deliberately skips the `lie`/`vote` frame for a player who already
   submitted/voted (`rooms.ts:280-283`) — correct, since re-sending `lie` would reset
   `lieSubmitted` and re-open the form (`phone.ts:725-733`) — but the fallback at
   `phone.ts:642-647` then shows `Laukiama žaidimo pradžios` mid-fibbage. A phase-specific
   waiting string would read better. Cosmetic.

10. **Acceptance 3's "no phone frame contains another player's points" only holds for the
    `fibreveal` frame.** The `room` frame still carries every player's running `score` in
    `players[]` to phones (`rooms.ts:106-119`, `playersView`), which the leak loop in
    `tests/fibbageRound.test.ts:302-320` does not check. It is the pre-existing S03/S07
    shape and in fibbage the totals only change at `endVote`, so nothing leaks before
    `fibreveal` — but the spec sentence is stronger than the protocol, and a later slice
    could misread it.

## Checks the delegator must run

- `npm run typecheck`, `npm test`, `npm run build` (acceptance 1) — I could not run any of
  them.
- The manual run in acceptance 4: `Fibbage` on the TV lobby, both seed fibbage questions
  through lie → vote → reveal, then the podium. Two things there are worth an eye: the
  phone lie heading spelling after Must-fix 1, and the TV/phone vote layout with as many
  phones as you can muster (Nice-to-have 4).

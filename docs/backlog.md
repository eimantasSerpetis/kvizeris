# Backlog

Small fixes and nice-to-have findings that wait for a batch. Format:
`- [ ] id | slice or source | what | why it is small`

Sent to `worker` in one batch when five or more items wait, when an item blocks the next
slice, or when the user asks. Move an item to "Done" with the slice that fixed it.

## Open

- [ ] B095 | S31 review | an empty `categories` list means "all" to the game but renders as "nothing ticked" in both TV and co-host phone | treat empty as all in validation or block unticking the last category
- [ ] B096 | S32 review | phone stop control / confirm state gaps noted in S32 review (test gaps, ordering nit) | see `docs/reviews/S32-stop-game.md` nice-to-have
- [ ] B097 | S33 review | S33 nice-to-haves: default restart seam can kill a test runner, silent confirm while socket is down, no success log, Windows EADDRINUSE risk, single-screen UI coverage | see `docs/reviews/S33-server-restart.md`
- [ ] B089 | S29 review | `kultura.json`: already-original titles left unquoted (Aida, Turandot, Carmina Burana, Requiem, Don Carlo, Orfeo ed Euridice) while menas quotes them | add „…“ around them for internal consistency (D047 already satisfied)
- [ ] B090 | S29 review | cross-pack quoting of standalone titles in `choices`/`answers` differs (kinas quotes some, menas/kultura bare) | pick one convention in a later content pass
- [ ] B091 | S29 review | `menas-281` „Žalgirio mūšis“ (Matejko, Polish painting) kept Lithuanian while the analogous Shishkin painting became „Morning in a Pine Forest“ | record the call or align both in a later pass
- [ ] B092 | S29 review | `menas-294` „Krioklys“ (Fallingwater) kept Lithuanian: architecture is not in D047's list of works | decide whether named buildings count as works
- [ ] B093 | S29 review | subtitle convention for original-language art titles (The Scream vs Skrik, The Night Watch vs De Nachtwacht, etc.) | document the English-reference convention choice in D047 notes or the R7 map
- [ ] B094 | S28 review | S28/S29 nice-to-haves from the kinas review (faction names in kinas-056, two dative phrasings kinas-469/427, kinas-093 wording, pre-existing English person-name blocks) | small content pass later
- [ ] B077 | S26 review | the timer width guard proves half the viewport, not full width | compare `[data-timer]` width to the visible screen's content width within 2 px
- [ ] B078 | S26 review | the ellipsis exemption in the clip guard is axis-blind (skips vertical overflow too) | scope it to clipsX or still check scrollHeight
- [ ] B079 | S26 review | the reduced-motion assertion checks textual order only | assert the pulse rule sits inside the media block
- [ ] B080 | S26 review | `.fib-option-author` is 1.25rem (20 px) vs R5 24-28 px for names/labels | bump to 1.5rem with the existing ellipsis
- [ ] B081 | S26 review | small-phone media query also matches 390x844 and short desktop windows | narrow to `(max-width: 400px) and (max-height: 700px)` or fix the comment
- [ ] B082 | S26 review | `.standings-row .player-name` repeats the shared name rule | keep only `flex: 1`
- [ ] B083 | S26 review | audit gaps: phone fibbage vote at 360x640 with 16 options, TV 16-option vote with long prompt, long name in `.winner-name` | add the three audit cases
- [ ] B084 | S19 review | the rejoin path (`rooms.ts:299`) is not WS-tested for an image question | add a reconnect-mid-image-question assertion
- [ ] B085 | S19 review | nothing asserts the phone image hint is hidden on a non-image question | one line in `tests/ui/phone.ui.ts`
- [ ] B086 | S19 review | on a failed image load the phone still shows `Žiūrėk į ekraną` while the TV shows `Nuotrauka neįkelta` | needs a scope decision (a `failed` flag or drop the hint on ready)
- [ ] B087 | S19 review | three older tests still type phone `question` frames as `QuestionMessage` | use `PhoneQuestionMessage`
- [ ] B088 | S19 review | `docs/development.md` UI-test section is stale after S19/S26 (image fixture, 360x640 pass, xfail policy) | one sentence each
- [ ] B068 | S18 review | the TV only lets the host clear a connected co-host's flag; a disconnected co-host keeps it up to 10 min | show a dimmed row for a disconnected co-host
- [ ] B070 | S18 review | redundant `binding.player.sockets.size > 0` guard in `rooms.ts` | keep for intent or drop
- [ ] B071 | S18 review | `cohost.test.ts` static-source assertions break on reformat | sturdier DOM-level check if one is added
- [ ] B072 | S18 review | TV player row may crowd at 15 players on 720p with the new badge + button | glance during the manual pass
- [ ] B055 | S16 review | the `questionCount` getter is stale after `playAgain` (reports the last classic plan) | document it or clear both plan arrays in `playAgain`
- [ ] B056 | S16 review | `Game.start` would return true with a zero-length plan (guards run before the slice) | check the planned array is non-empty after slicing
- [ ] B057 | S16 review | invalid `difficulty`/`questionCount` frame drop is pinned only at unit level, not through `socketHub`->`rooms.startGame` | add one WS assertion in `tests/options.test.ts`
- [ ] B058 | S16 review | stale "lobby settings" comments in `style.css:327` and `tv.ts:124` still list only duration/categories | one line each
- [ ] B059 | S16 review | `README.md:44` and `docs/development.md:171-174` describe the pre-S16 lobby (no difficulty/count, S16 still "planned") | update the Lithuanian README and the development plan, including "a short pool still starts"
- [ ] B060 | S16 review | the lobby panel now carries two extra selector rows and may scroll on a 1080p TV with many categories | glance during the manual test; shrink setting-row gap or button min-height if it overflows
- [ ] B042 | S13 review | the image question layout (prompt + image + four tiles) was not checked on a real 1080p screen | check during the user's test and tune the CSS if it scrolls
- [ ] B098 | S22 review | the 1280 px thumbnail guard test covers only `geografija-602`; add a family-wide check that every `media.image` is either a `/thumb/.../1280px-...` URL or a direct original no wider than 1280 px | one test stops oversized originals regressing
- [ ] B099 | S22 review | cross-pack same-fact questions with different surface text remain (lietuva-601 vs geografija-603 Trakai; lietuva-004 vs geografija-002 longest river; lietuva-363 vs geografija-006 Vilnius/Neris) | retire one copy per pair in a later content pass
- [ ] B100 | S22 review | weak fibbage image prompts whose blank is stated in the prompt (kinas-608/609, istorija-609/610, gamta-602, kultura-609, sportas-610, pasaulis-607, lietuva-610) and off image difficulty labels (gamta-601 hard, geografija-610 medium, sportas-606 hard, pasaulis-604 medium; kinas and geografija have almost no hard image items) | fold into S23 fibbage tone / next content pass
- [ ] B101 | S22 review | `questions:image` generator residuals: 429 `Retry-After` wait untested, `checkBudget` reserve never passed, bare `--mode`/`--difficulty` unguarded, fibbage mode does not require `media.image`, `usable.slice` does not retry a dropped image, budget stop exits 0, Commons description pasted into the prompt unquoted | fix S21 CLI nits in one pass
- [ ] B102 | S22 review | B034 residual templates: geografija-498/500/501/502/503/505 still use `Miestas, kuriame stovi ..., yra ___.` and geografija-585..594 alternate only two phrasings | optional later reword
- [ ] B103 | S22 review | `istorija-607` `source.license` is `Attribution`, Commons' vague template short name rather than a licence | verify or swap that image for one with a clear licence
- [ ] B104 | S22 review | minor content nits: geografija-615 answer bare `Sagrada Família` vs descriptor distractors; sportas-603 answer `Tur de Fransas` vs original `Tour de France` (D047 call); spot-check items lietuva-610 SVG small print, gamta-608 penguin chick count, sportas-604 number 87, sportas-601 Olympic rings | small content pass
- [ ] B105 | S23 review | medium (48) + hard (24) fibbage per pack (360 questions) still carry the old bland tone; the refreshed easy set has only ~15-20 NSFW-register questions (none in geografija/sportas, no drunken-debauchery item) | follow-up top-up batch or later full refresh if the tone reads well in play
- [ ] B106 | S23 review | semantic same-fact repeats in the new easy fibbage (Mona Lisa 1911 theft kultura-489/menas-481/menas-519; The Scream menas-485/menas-492/kultura-519; Van Gogh ear menas-491/kultura-522; Kudirka lietuva-505/kultura-494; flag colours lietuva-521/istorija-518/istorija-531; pre-existing gamta-529/lietuva-531 Stelmužė oak) | retire or re-blank one per family when next touching those packs
- [ ] B107 | S23 review | subject clustering and templates: menas has 5 easy Mona Lisa items (481/495/519/520/528), kinas 3 Titanic items, Eiffel/Colosseum/Napoleon clusters across packs, and pasaulis opens ~33 of 48 new easy fibbage with `Vienoje [regiono] valstybėje...` | diversify topics and openings in a later content pass
- [ ] B108 | S23 review | small wording/fact nits: menas-493 `ant Marijos skersinio` phrasing; pre-existing gamta-155 MC still says `vienintelis žinduolis`; verify menas-517 (~400 paintings), mokslas-520 (400k laughs lifetime), mokslas-523 (Earth core ~6000 °C); flag `Vienintelė valstybė...` template still shared by geografija-482/504 | small content pass


## Next-session map (planned in S14-S23)

- **S14** (game, server, tests): B002, B004, B005, B006, B007, B008, B009, B010, B011, B012, B016, B017, B018, B037, B038, B040, B041
- **S15** (UI polish, CLI nits, data): B013, B014, B015, B019, B020-B030, B039
- **S22** (image content + pack cleanup): B031, B032, B033, B034, B035, B036

## Done

- [x] B036 | S22 | fixed key order is not uniform and geografija-007 mixed lake naming — S22: canonical key order on all 6116 questions; lake choices unified to `... ežeras` (geografija-007/353, lietuva-608)
- [x] B035 | S22 | fixed loose difficulty labels — S22: geografija-439 medium->easy, geografija-384/446 easy/medium->medium, geografija balance unchanged
- [x] B034 | S22 | fixed long template runs — S22: reworded geografija-499/501/504/509/511 and 586/589/592/594; residuals in B102
- [x] B033 | S22 | fixed `source.text` prefix and blanket `IMDb` — S22: stripped `Šaltinis: ` in gamta/kinas/lietuva (136 values), 88 blanket kinas IMDb sources -> per-film entries, 11 `IMDb filmų duomenų bazė` -> per-film
- [x] B032 | S22 | fixed same fact twice inside a pack — S22: replaced lietuva-363, kinas-361, geografija-457 with new facts, 60/60 Tiesa/Netiesa kept
- [x] B031 | S22 | fixed cross-pack duplicate prompts — S22: 153 duplicate copies replaced across kultura/pasaulis/sportas/lietuva/mokslas/geografija/menas; 0 duplicate prompts or (prompt, answers) pairs remain; semantic overlaps tracked in B099

- [x] B073 | S26 | fixed the countdown ring is easy to miss on the TV — S26: full-width timer bar
- [x] B074 | S26 | fixed TV lobby player names wrap one character per line (vertical names) — S26: remove `overflow-wrap: anywhere` on `.player-name` and add truncation
- [x] B075 | S26 | fixed the co-host name overflows / wraps badly in the phone co-host panel — S26: shared name treatment
- [x] B076 | S19 | fixed classic question text is not shown on the phone — S19 (already specced): phone prompt + `Žiūrėk į ekraną`
- [x] B065 | fix batch 3 | fixed no test that a co-host phone's other host-only frames (`imageReady`, `host`) are still ignored — one assertion in `tests/cohost.test.ts`
- [x] B066 | fix batch 3 | fixed the co-host phone shows the (dead) lobby controls during a running question when it reloads or is a spectator — gate the panel on `youAreCohost && phase === 'lobby'`
- [x] B067 | fix batch 3 | fixed the co-host `no_questions` error branch is phone-wide instead of co-host-only — gate it on `youAreCohost`
- [x] B069 | fix batch 3 | fixed TV and co-host phone drift on duration/categories after a game (TV keeps duration and ticks, phone resets all four) — reset the same fields on both sides or send the TV's live selection
- [x] B061 | fix batch 2 | fixed the draw mutates `recentQuestions` as a side effect before a game starts, and relaxation forgets recent ids that are not even in the current pool (a short fibbage pool can forget classic ids) — relax a local copy and only drop ids present in the pool; write back after the draw succeeds
- [x] B062 | fix batch 2 | fixed the relaxation loop is O(recent x pool) and re-filters the pool per dropped id — use a Set of pool ids with an incremental count
- [x] B063 | fix batch 2 | fixed `recentQuestionIds` is a public getter that exists only for tests — mark it `@internal` or narrow it
- [x] B064 | fix batch 2 | fixed no test exercises the relaxation loop inside a fibbage draw — add one short case
- [x] B048 | fix batch 1 | fixed the fibbage reveal list has no 15-player cap (`.fib-option` rows at 2rem with no line clamp overflow 1080p) — put the 2-line clamp on `.fib-option-text` and shrink the long-list rows like `.vote-grid`
- [x] B049 | fix batch 1 | fixed `--count`/`--type`/`--difficulty` guards live only in `runAi`, so a direct `generateAndAppend` call bypasses them — move the check into `generateAndAppend` or note it in `questions.d.mts`
- [x] B050 | fix batch 1 | fixed orphaned B014 comment above `color` in the `.join-url` block (`src/web/style.css:266`) — move the comment to the top of the block
- [x] B051 | fix batch 1 | fixed `writePackAtomic` leaves `<file>.tmp` behind if `renameSync` throws — unlink the temp file in a catch around the rename
- [x] B052 | fix batch 1 | fixed `runCheck` ignores positions when `--help` is present, printing usage and skipping validation — document or handle the same way as `runAi`
- [x] B053 | fix batch 1 | fixed `--label` is not exercised through `runAi` in `tests/questionsCli.test.ts` — add one assertion to the existing `runAi` test
- [x] B054 | fix batch 1 | fixed `tests/uiPolish.test.ts` asserts on CSS source text and breaks on any reformat — tolerate whitespace or assert on the computed rules
- [x] B043 | fix batch 1 | fixed the question loader keeps a question with a missing/empty/non-string `id` silently and counts it in `/api/info` `questionCount` — add an `id` rule at the top of `crossFieldProblem` in `src/server/questions.ts` so it warns and skips
- [x] B044 | fix batch 1 | fixed a pack whose `categories` map is unusable logs one warning per question (600 lines) and a non-JSON pack file still throws at boot — log one pack-level warning and return an empty list for a bad categories map; skip a pack whose JSON fails to parse
- [x] B045 | fix batch 1 | fixed the TV compares the server `scoreboard.endsAt`/question `endsAt` with its own `Date.now()`, wrong on a clock-skewed TV machine — add a `now` field to the timer frames or document the assumption
- [x] B046 | fix batch 1 | fixed B040/B004/B005 TV wiring is asserted only via extracted helpers, not that `showScreen`/`handleQuestionReady`/`startScoreboardCountdown`/`progress` reset use them — add a source-text assertion if a cheap check is wanted
- [x] B047 | fix batch 1 | fixed the TV shows `Atsakė 0 iš 0` for one frame before the first server `progress` frame (B005) — hide the counter until the first `progress` frame
- [x] B039 | S15 | fixed in S15-backlog-ui-cli geografija-602 points at the full-size Commons original (345 kB) while 601/603 use the 1280 px thumbnail form — switch 602 to the 1280 px thumb URL and re-check 200
- [x] B020 | S15 | fixed in S15-backlog-ui-cli the raw ajv message wins over the readable cross-field message on the same path (fibbage `choices: false`, prompt pattern) — collect cross-field problems before schema errors in `uniqueByField`
- [x] B021 | S15 | fixed in S15-backlog-ui-cli the prompt claims the validator enforces `true_false` choices `Tiesa`/`Netiesa` and `___` exactly once, but neither is enforced; a model returning `Taip`/`Ne` is kept — fix the prompt wording and decide whether to enforce the two rules in the cross-field validator
- [x] B022 | S15 | fixed in S15-backlog-ui-cli no test for the default LLM config or the `OPENROUTER_API_KEY` fallback, nor for a JSON-object reply without `questions` — one small test each in `tests/questionsCli.test.ts`
- [x] B023 | S15 | fixed in S15-backlog-ui-cli `kept 0` still prints the pack path as if the file was written — print `(nothing written)` when `result.kept === 0`
- [x] B024 | S15 | fixed in S15-backlog-ui-cli the chat request has no timeout, a stalled connection hangs the CLI — add `signal: AbortSignal.timeout(120_000)`
- [x] B025 | S15 | fixed in S15-backlog-ui-cli `--count` has no upper bound and `--type`/`--difficulty` are not checked against the schema enums — cap count (e.g. 50) and validate the two enums before the request
- [x] B026 | S15 | fixed in S15-backlog-ui-cli the pack write is not atomic (truncate before write) — write to `<file>.tmp` then rename
- [x] B027 | S15 | fixed in S15-backlog-ui-cli the first `questions:ai` run on a hand-written pack reformats its inline arrays — note it in `docs/research/authoring-cli.md`
- [x] B028 | S15 | fixed in S15-backlog-ui-cli `questions:check -- --help` exits 1 with the "needs a pack path" error — honour `flags.help` in `runCheck`
- [x] B029 | S15 | fixed in S15-backlog-ui-cli `deriveLabel` only capitalises the first character, multi-word slugs degrade — document "pass `--label` for anything but a single-word slug" or capitalise each word
- [x] B030 | S15 | fixed in S15-backlog-ui-cli two doc nits in `docs/research/authoring-cli.md` (intra-batch duplicate prompts; `count` is a request, not a cap) — add the two sentences
- [x] B015 | S15 | fixed in S15-backlog-ui-cli answer-tile letter badges are under 7:1 (`.tile-0 .tile-letter` paper on brand ~5.2:1, `.tile-3 .tile-letter` ink on muted ~6.1:1) — if the 7:1 rule covers the A-D letters, mix brand 50% with paper and use ink for tile 0, darker muted for tile 3
- [x] B019 | S15 | fixed in S15-backlog-ui-cli `.fib-option.is-truth` translucent fill drops `--timer` votes text to ~6.4:1 — give the truth row `--paper` votes or an opaque `--panel` base under the tint
- [x] B013 | S15 | fixed in S15-backlog-ui-cli many-player vote layout: option rows with long lies may overflow on the TV; cap the displayed text and check 15 players
- [x] B014 | S15 | fixed in S15-backlog-ui-cli S06 nice-to-haves remaining: 32 px scoreboard row, unused 400-weight Inter imports, F-key repeat guard, lobby height at 1080p, `.join-url` font
- [x] B037 | S14 | fixed in S14-backlog-game the WS image test does not cover `imageReady { failed: true }` or the real 12 s fallback, and `createKvizerisServer` does not forward `imageReadyTimeoutMs` to `RoomRegistry` — forward the option in `app.ts` (two lines) and add one short failed-image test
- [x] B038 | S14 | fixed in S14-backlog-game `PhoneQuestionMessage` lives in `rooms.ts` while `phone.ts` types its frame as `QuestionMessage` (which now declares `prompt`, `imageUrl`, `imageAlt`) — move `PhoneQuestionMessage` to `protocol.ts` and use it in `phone.ts`
- [x] B040 | S14 | fixed in S14-backlog-game the TV `roundStart()` cue fires when the question screen opens, before `questionReady`, on an image question — play it in `handleQuestionReady` instead when the frame has an image and `endsAt === null`
- [x] B041 | S14 | fixed in S14-backlog-game `imageReady.failed` is not type-checked and does not change server behaviour (timer starts either way) — validate the optional boolean in `socketHub.ts`/`rooms.ts` and keep the timer behaviour
- [x] B016 | S14 | fixed in S14-backlog-game the 10 s ws heartbeat has no test; export the two intervals on `KvizerisServerOptions` and test with a raw `ws` client that never pongs — small server-test hook, makes the heartbeat deterministic
- [x] B017 | S14 | fixed in S14-backlog-game a TV reconnecting during `finished` gets the scoreboard frame before the `room` frame, so no podium fanfare or confetti; comment in `tv.ts` says phase lands first — clarify the comment or handle the reconnect case
- [x] B018 | S14 | fixed in S14-backlog-game `.answer-button.chosen.is-pressed` duplicates the `button-bounce` rule of `.answer-button.is-pressed` — delete the redundant rule
- [x] B012 | S14 | fixed in S14-backlog-game a fibbage round where nobody wrote a lie still pays +1000 to anyone voting the truth; require at least one lie or scale the truth bonus
- [x] B004 | S14 | fixed in S14-backlog-game a TV reconnecting during `scoreboard` restarts the 6 s countdown; send `endsAt` in the `scoreboard` frame and show remaining time
- [x] B005 | S14 | fixed in S14-backlog-game the TV's first `progress.total` of a question counts spectators; build `progress.total` from participants only
- [x] B006 | S14 | fixed in S14-backlog-game one stale frame when entering `finished`; repaint before showing
- [x] B007 | S14 | fixed in S14-backlog-game a spectator's phone briefly shows the scoreboard panel before the waiting panel
- [x] B008 | S14 | fixed in S14-backlog-game a player joining during `finished` is marked participant of the ended game
- [x] B009 | S14 | fixed in S14-backlog-game `deltaRank` not adjusted when a player is removed between scoreboards
- [x] B010 | S14 | fixed in S14-backlog-game `tests/results.test.ts` relies on wall-clock margins; use injected clock
- [x] B011 | S14 | fixed in S14-backlog-game `Taškai` is a new Lithuanian string not in the R5 list; add it to the string list or reuse an R5 term
- [x] B002 | S14 | fixed in S14-backlog-game question schema does not enforce cross-field rules: `category` is a key of the pack's `categories`, `id` unique in a pack, `answers[0]` one of `choices` for choice types; enforce in the pack loader/validator once it exists — the schema can only do so much, cheap loader check
- [x] B001 | S03 | `/api/info` `lanUrl` now picks the RFC1918 default-route address and skips `169.254.*` (`src/server/lan.ts`)

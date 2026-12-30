# Backlog

Small fixes and nice-to-have findings that wait for a batch. Format:
`- [ ] id | slice or source | what | why it is small`

Sent to `worker` in one batch when five or more items wait, when an item blocks the next
slice, or when the user asks. Move an item to "Done" with the slice that fixed it.

## Open

- [ ] B037 | S13 review | the WS image test does not cover `imageReady { failed: true }` or the real 12 s fallback, and `createKvizerisServer` does not forward `imageReadyTimeoutMs` to `RoomRegistry` | forward the option in `app.ts` (two lines) and add one short failed-image test
- [ ] B038 | S13 review | `PhoneQuestionMessage` lives in `rooms.ts` while `phone.ts` types its frame as `QuestionMessage` (which now declares `prompt`, `imageUrl`, `imageAlt`) | move `PhoneQuestionMessage` to `protocol.ts` and use it in `phone.ts`
- [ ] B039 | S13 review | geografija-602 points at the full-size Commons original (345 kB) while 601/603 use the 1280 px thumbnail form | switch 602 to the 1280 px thumb URL and re-check 200
- [ ] B040 | S13 review | the TV `roundStart()` cue fires when the question screen opens, before `questionReady`, on an image question | play it in `handleQuestionReady` instead when the frame has an image and `endsAt === null`
- [ ] B041 | S13 review | `imageReady.failed` is not type-checked and does not change server behaviour (timer starts either way) | validate the optional boolean in `socketHub.ts`/`rooms.ts` and keep the timer behaviour
- [ ] B042 | S13 review | the image question layout (prompt + image + four tiles) was not checked on a real 1080p screen | check during the user's test and tune the CSS if it scrolls
- [ ] B031 | S12 review | 122 prompt groups (~2% of 6000) repeat across two packs (e.g. geografija-001/lietuva-001, geografija-006/lietuva-005); harmless unless the host ticks both categories | when a pack is next touched, retire or reword one copy
- [ ] B032 | S12 review | same fact asked twice inside one pack across classic types (lietuva-004 mc / lietuva-363 true_false; kinas-001 / kinas-361; geografija-008 / geografija-457) | replace one of the pair during the next content pass
- [ ] B033 | S12 review | `source.text` style is inconsistent: kinas, lietuva, gamta prefix `Šaltinis: `, and every easy kinas item shares the blanket value `Šaltinis: IMDb` | drop the prefix and name the per-item source
- [ ] B034 | S12 review | long template runs: geografija-498..512 all `Miestas, kuriame stovi X, yra ___.`, geografija-585..594 all highest-peak / biggest-lake templates | reword a third of each run
- [ ] B035 | S12 review | difficulty labels are loose (geografija-439 medium, geografija-384/446 easy count trivia) | re-label during the next content pass
- [ ] B036 | S12 review | `questions[]` key order is not uniform between questions (menas-001 vs menas-361, geografija-001 vs geografija-021) and geografija-007 mixes `Drūkšiai` with `Platelių ežeras` | normalise key order in the next touch and unify the lake choice naming
- [ ] B020 | S11 review | the raw ajv message wins over the readable cross-field message on the same path (fibbage `choices: false`, prompt pattern) | collect cross-field problems before schema errors in `uniqueByField`
- [ ] B021 | S11 review | the prompt claims the validator enforces `true_false` choices `Tiesa`/`Netiesa` and `___` exactly once, but neither is enforced; a model returning `Taip`/`Ne` is kept | fix the prompt wording and decide whether to enforce the two rules in the cross-field validator
- [ ] B022 | S11 review | no test for the default LLM config or the `OPENROUTER_API_KEY` fallback, nor for a JSON-object reply without `questions` | one small test each in `tests/questionsCli.test.ts`
- [ ] B023 | S11 review | `kept 0` still prints the pack path as if the file was written | print `(nothing written)` when `result.kept === 0`
- [ ] B024 | S11 review | the chat request has no timeout, a stalled connection hangs the CLI | add `signal: AbortSignal.timeout(120_000)`
- [ ] B025 | S11 review | `--count` has no upper bound and `--type`/`--difficulty` are not checked against the schema enums | cap count (e.g. 50) and validate the two enums before the request
- [ ] B026 | S11 review | the pack write is not atomic (truncate before write) | write to `<file>.tmp` then rename
- [ ] B027 | S11 review | the first `questions:ai` run on a hand-written pack reformats its inline arrays | note it in `docs/research/authoring-cli.md`
- [ ] B028 | S11 review | `questions:check -- --help` exits 1 with the "needs a pack path" error | honour `flags.help` in `runCheck`
- [ ] B029 | S11 review | `deriveLabel` only capitalises the first character, multi-word slugs degrade | document "pass `--label` for anything but a single-word slug" or capitalise each word
- [ ] B030 | S11 review | two doc nits in `docs/research/authoring-cli.md` (intra-batch duplicate prompts; `count` is a request, not a cap) | add the two sentences
- [ ] B015 | S10 review | answer-tile letter badges are under 7:1 (`.tile-0 .tile-letter` paper on brand ~5.2:1, `.tile-3 .tile-letter` ink on muted ~6.1:1) | if the 7:1 rule covers the A-D letters, mix brand 50% with paper and use ink for tile 0, darker muted for tile 3
- [ ] B016 | S10 review | the 10 s ws heartbeat has no test; export the two intervals on `KvizerisServerOptions` and test with a raw `ws` client that never pongs | small server-test hook, makes the heartbeat deterministic
- [ ] B017 | S10 review | a TV reconnecting during `finished` gets the scoreboard frame before the `room` frame, so no podium fanfare or confetti; comment in `tv.ts` says phase lands first | clarify the comment or handle the reconnect case
- [ ] B018 | S10 review | `.answer-button.chosen.is-pressed` duplicates the `button-bounce` rule of `.answer-button.is-pressed` | delete the redundant rule
- [ ] B019 | S10 review | `.fib-option.is-truth` translucent fill drops `--timer` votes text to ~6.4:1 | give the truth row `--paper` votes or an opaque `--panel` base under the tint
- [ ] B012 | S09 review | a fibbage round where nobody wrote a lie still pays +1000 to anyone voting the truth; require at least one lie or scale the truth bonus
- [ ] B013 | S09 review | many-player vote layout: option rows with long lies may overflow on the TV; cap the displayed text and check 15 players
- [ ] B014 | S09 review | S06 nice-to-haves remaining: 32 px scoreboard row, unused 400-weight Inter imports, F-key repeat guard, lobby height at 1080p, `.join-url` font
- [ ] B004 | S05 review | a TV reconnecting during `scoreboard` restarts the 6 s countdown; send `endsAt` in the `scoreboard` frame and show remaining time
- [ ] B005 | S05 review | the TV's first `progress.total` of a question counts spectators; build `progress.total` from participants only
- [ ] B006 | S05 review | one stale frame when entering `finished`; repaint before showing
- [ ] B007 | S05 review | a spectator's phone briefly shows the scoreboard panel before the waiting panel
- [ ] B008 | S05 review | a player joining during `finished` is marked participant of the ended game
- [ ] B009 | S05 review | `deltaRank` not adjusted when a player is removed between scoreboards
- [ ] B010 | S05 review | `tests/results.test.ts` relies on wall-clock margins; use injected clock
- [ ] B011 | S05 review | `Taškai` is a new Lithuanian string not in the R5 list; add it to the string list or reuse an R5 term
- [ ] B002 | S02 review | question schema does not enforce cross-field rules: `category` is a key of the pack's `categories`, `id` unique in a pack, `answers[0]` one of `choices` for choice types; enforce in the pack loader/validator once it exists | the schema can only do so much, cheap loader check


## Next-session map (planned in S14-S23)

- **S14** (game, server, tests): B002, B004, B005, B006, B007, B008, B009, B010, B011, B012, B016, B017, B018, B037, B038, B040, B041
- **S15** (UI polish, CLI nits, data): B013, B014, B015, B019, B020-B030, B039
- **S22** (image content + pack cleanup): B031, B032, B033, B034, B035, B036

## Done

- [x] B001 | S03 | `/api/info` `lanUrl` now picks the RFC1918 default-route address and skips `169.254.*` (`src/server/lan.ts`)

# S20 review: image questions in fibbage

Reviewer: `reviewer`. Read-only inspection of the working tree (no shell, no git commands run).
Every claim below is from reading the files listed; nothing was executed.

Files inspected: `docs/slices/S20-fibbage-images.md`, `docs/decisions.md` (D033, D037, D042, D043),
`src/shared/protocol.ts`, `src/server/game.ts`, `src/server/rooms.ts`, `src/server/socketHub.ts`,
`src/server/app.ts`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/style.css`,
`schemas/question-pack.v1.schema.json`, `scripts/questions.mjs` (validators only),
`data/questions/geografija.json` (tail: geografija-604..606),
`tests/fibbageImages.test.ts`, `tests/fibbageImageRound.test.ts`,
`tests/fixtures/fibbage-image/fibbage-image.json`, `tests/questionsCli.test.ts`,
`tests/uiPolish.test.ts`, `tests/ui/tv.ui.ts`, `tests/ui/phone.ui.ts`, `tests/ui/audit.ui.ts`
(grep), `docs/reviews/S19-phone-question.md`, `docs/backlog.md`, `package.json`.

## Constraint-by-constraint check

| Spec / task constraint | Verdict | Evidence |
|---|---|---|
| Fibbage `media` parsed: `media.image` absolute `https`, `media.alt` non-empty | pass | `parseFibbageQuestion` calls the shared `parseImageMedia` (`src/server/game.ts:331-338`, called at `:427`) and spreads `imageUrl`/`imageAlt` only when it returns non-null (`:428-438`). `parseImageMedia` requires `typeof image === 'string'`, `startsWith('https://')`, no whitespace, and `alt.trim() !== ''`. `FibbageQuestion` gains optional `imageUrl?`/`imageAlt?` (`game.ts:98-100`). |
| Malformed media keeps the question, playing without an image | pass | `media === null` simply omits the two fields (`game.ts:428-438`); the question is still returned. Covered by `tests/fibbageImages.test.ts:165-230` (missing alt, `http://`, blank alt, `media` as a string, missing media) which asserts all five ids survive with no `imageUrl`/`imageAlt`. `tests/questionsCli.test.ts:111-140` confirms the schema/cross-field validator neither demands `choices` nor rejects `media` on a fibbage question. |
| TV `lie` frame carries `imageUrl`/`imageAlt` | pass | `LieMessage` fields at `protocol.ts:402-405`; `openLieAt` builds `imageFields` and spreads them into the `lie` frame and the stored open state (`game.ts:1202-1231`); TV hosts receive `event.message` untouched (`rooms.ts:825-827`, `sendFibbageFrames` `rooms.ts:865-879`). A reconnecting TV gets the same frame from `currentLie` via `sendActiveState` (`rooms.ts:886-905`). |
| TV `vote` frame carries `imageUrl`/`imageAlt` | pass | `VoteMessage` fields at `protocol.ts:423-426`; `endLie` spreads `open.imageUrl`/`open.imageAlt` into the vote frame and keeps them on `OpenVote` (`game.ts:1313-1327`); `rooms.ts:828-830`. |
| TV `fibreveal` frame carries `imageUrl`/`imageAlt` | pass | `FibRevealMessage` fields at `protocol.ts:446-448`; `endVote` spreads them into the reveal (`game.ts:1402-1405`); TV hosts get it directly and a reconnecting TV gets `currentFibReveal` (`rooms.ts:831-841`, `:857-858`). |
| Phone frames never carry `imageUrl`/`imageAlt` (every frame type + reconnect) | pass | The three phone projections are explicit field lists: `phoneLie` (`rooms.ts:181-189`), `phoneVote` (`rooms.ts:196-204`), plus `phoneQuestion` (`:163-174`) and `phoneFibRevealFor` (`game.ts:895-909`, only `index`/`correct`/`points`/`truthText`). Every phone send path uses one of them: live `lie`/`vote` (`rooms.ts:865-879`), `fibreveal` (`:831-841`), reconnect mid-fibbage (`:421-433`). `broadcast`/`sendToAll`/`sendToParticipants` carry no image fields (`:845-851`, `:881-885`, `:933-950`). The WS test sweeps **every** frame both phone sockets ever received for absent `imageUrl`/`imageAlt` and the URL/alt substrings (`tests/fibbageImageRound.test.ts:131-146`, `:294-303`). The rejoin path is code-correct but not asserted (Nice-to-have 1). |
| Lie opens `endsAt: null` for an image fibbage question | pass | `openLieAt`: `awaitingImage = imageUrl !== undefined`, `endsAt = awaitingImage ? null : now + duration` (`game.ts:1202-1219`); test `tests/fibbageImages.test.ts:233-258` asserts the exact frame plus `currentLie.endsAt === null` and that time passing opens no vote; WS test `:182-200`. Non-image fibbage stays numeric with no `questionReady` (`tests/fibbageImages.test.ts:384-408`). |
| `imageReady { index }` from host socket only, open lie index only | pass | `rooms.imageReady` requires `room.hosts.has(socket)` before touching the game (`rooms.ts:594-599`), so phones and the co-host phone are rejected; `socketHub.ts:99-103` routes it. `game.imageReady` in `lie` requires an integer index equal to `openLie.index` and `openLie.endsAt === null` (`game.ts:822-836`). Tests: wrong/late index and other phases `tests/fibbageImages.test.ts:359-382`; phone socket rejected over WS `tests/fibbageImageRound.test.ts:208-213`. |
| Only that call sets `endsAt = now + durationMs` and emits `questionReady { index, endsAt }` to TV and phones | pass | `startLieTimer` sets `endsAt = clock.now() + questionDurationMs` on the open state and on the stored `message` (for reconnecting TVs), arms one deadline timer, and emits `questionReady` only when `announce` (`game.ts:1258-1272`). `rooms` routes it through `sendToParticipants` (host sockets + participants, not spectators) (`rooms.ts:811-813`, `:853-856`). Asserted at `tests/fibbageImages.test.ts:260-299` and `tests/fibbageImageRound.test.ts:215-225`. |
| Lies before `questionReady` are ignored | pass | `submitLie` returns `'ignored'` while `open.endsAt === null`, with no error frame (`game.ts:869`; `rooms.lie` only answers `lie_is_truth`, `rooms.ts:607-611`). Tests: `tests/fibbageImages.test.ts:301-320`; WS `tests/fibbageImageRound.test.ts:203-206` (no error, no vote). The phone also blocks submit until `endsAt` is numeric (`phone.ts:1229-1231`, disabled input `:858-862`). |
| 12 s fallback and `failed: true` start the timer | pass | Fallback `setTimer(..., imageReadyTimeoutMs)` in `openLieAt` (`game.ts:1236-1246`), default `IMAGE_READY_TIMEOUT_MS = 12_000` (`protocol.ts:28`); `imageReady` passes `failed` through and starts the timer either way (`game.ts:810-836`). Tests: `tests/fibbageImages.test.ts:322-343`, `:345-357`; WS `tests/fibbageImageRound.test.ts:307-351`, `:353-381`. A late `imageReady` after the fallback is rejected (endpoint's `endsAt !== null` guard). |
| TV shows `Nuotrauka neįkelta` on failure and keeps the prompt | pass (by code) | `loadLieImage` sets `fibLieImageError.hidden = ok` (`tv.ts:437-439`, `:993-1022`); the figure stays shown because `fibLieMedia.hidden` is only true when there is no `imageUrl` (`:1002`). Prompt is set unconditionally at `:1118`. No automated assertion of the label text (Nice-to-have 2). |
| Image stays during vote and fibreveal | pass | `fibVoteImage`/`fibVoteMedia` (`tv.ts:467-478`) rendered in `handleVote` via `fibVoteSlot.render` (`:1128-1143`); `fibRevealImage`/`fibRevealMedia` (`:505-515`) rendered in `handleFibReveal` (`:1145-1156`); each slot caches a painted image and drops stale loads (`:1025-1055`). CSS sizes them down (`style.css:684-702`). Server carries the fields through both (`game.ts:1313-1315`, `:1402-1404`). |
| Phone `hasImage` hint | pass | `phoneLie`/`phoneVote` add `hasImage: true` only when the question has an image (`rooms.ts:181-204`); phone shows the S19 hint iff `lie.hasImage !== true` / `vote.hasImage !== true` (`phone.ts:852`, `:881`) after `hideQuestionPrompt()` cleared it (`:781-784`). While the image is pending the phone shows `Laukiama nuotraukos` with the input disabled (`phone.ts:856-871`) and unlocks on `questionReady` (`:1163-1174`). WS test asserts `hasImage: true` and no image fields on both phones' `lie`/`vote` frames (`tests/fibbageImageRound.test.ts:188-200`, `:243-252`). |
| Server-authoritative clock | pass | Every deadline comes from the injected `GameClock` in `openLieAt`/`startLieTimer`/`endLie`; the browser only reads `endsAt` for display (`tv.ts:1465-1510`, `phone.ts:960-980`), as before (B045). `submitLie` rejects after `now > endsAt` (`game.ts:870`). |
| No classic flow / scoring / reveal change | pass | `parseClassicQuestion` still drops an `image` question with malformed media (`game.ts:375-376`); classic `openQuestionAt`/`startQuestionTimer`/`endQuestion` are unchanged; fibbage scoring (`endVote`, `FIBGAGE_*`) and phase order untouched; `openLieAt`/`startLieTimer` are the only modified fibbage internals; `resetToLobby` still clears the open state and the fallback timer via `clearTimer()` (`game.ts:961-988`). Classic S13 tests (`tests/imageRound.test.ts`, `tests/imageQuestions.test.ts`) match the current code by inspection. |
| Scope respected | pass | Only the Scope files changed: `protocol.ts`, `game.ts`, `rooms.ts`, `tv.ts`, `phone.ts`, `style.css`, `data/questions/geografija.json`, plus tests and `tests/fixtures/fibbage-image/`. `scripts/questions.mjs` and `schemas/question-pack.v1.schema.json` are untouched. No new dependency (`package.json` unchanged). |
| New questions geografija-604..606 | pass (see Nice-to-have 3) | All three: `type: fibbage`, prompt with exactly one `___` (`geografija.json:10552`, `:10573`, `:10594`), no `choices`, 3 answers each, `media.image` in the 1280 px Commons thumb form (`/thumb/<h1>/<h2>/<name>/1280px-<name>`), Lithuanian `media.alt`, `source.text` + `source.url` + `source.license` (`:10547-10609`). Ids continue the pack (last existing were 601-603). Facts check out: Borneo has 3 countries; Vesuvius last erupted 1944; Burj Khalifa is 828 m. |
| New strings listed | pass (none new) | No new Lithuanian UI string. `Nuotrauka neįkelta` (reused from S13, now on the lie screen too, `tv.ts:438`), `Žiūrėk į ekraną` (S19, `phone.ts:419`), `Laukiama nuotraukos` (S13, now also the lie waiting text, `phone.ts:867`). New data strings are the three questions' prompts, answers and alt texts. |
| Schema / CLI accept fibbage + media | pass | Schema `$defs.question.allOf`: the `fibbage` branch forbids `choices` and requires `___`; `media` is allowed on any type and `image`/`alt` are only *required* for `type: image` (`schemas/question-pack.v1.schema.json:118-169`). `questionCrossFieldProblems` only checks `___`/no-`choices` for fibbage, `answers[0] ∈ choices` for choice types and `media.image`/`source` for `image` (`scripts/questions.mjs:121-160`) — so for fibbage it neither demands `choices` nor rejects `media`. |

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — not run by the reviewer (no shell).**
   By inspection nothing should fail: all new imports exist (`QuestionReadyMessage`, `LieMessage`,
   `VoteMessage`, `FibRevealMessage`, `PhoneFibRevealMessage` in `protocol.ts`; `FibbageQuestion`,
   `GameClock`, `GameEvent`, `selectFibbageQuestions` in `game.ts`); `phoneLie`/`phoneVote` return
   the protocol interfaces whose image fields are optional, so the phone-side reads of `hasImage`
   type-check; `tv.ts` keeps one timer frame variable and one `resetTimerIdle(waiting, target = timer)`
   default, so the classic call site is unchanged; `tests/uiPolish.test.ts:266-288` asserts the new
   source strings it names. The delegator must run all three and confirm exit 0.
2. **Unit tests — satisfied by inspection.** `tests/fibbageImages.test.ts`: `endsAt: null` and no
   timer (`:233`), `imageReady` starts the timer + `questionReady` + carried image (`:260`), lies
   before ready ignored and accepted after (`:301`), 12 s fallback (`:322`), `failed: true` and
   non-boolean `failed` dropped (`:345`), wrong index/type/phase (`:359`), non-image fibbage stays
   numeric (`:384`), dispose clears the fallback (`:409`); selection and malformed media (`:139-230`).
   `tests/fibbageImageRound.test.ts` covers non-host `imageReady` (`:208-213`) and the whole-socket
   phone sweep for `lie`/`vote`/`fibreveal` (`:131-146`, `:294-303`).
3. **WS integration test with a fibbage image fixture — satisfied.**
   `tests/fibbageImageRound.test.ts` runs lie → vote → fibreveal against
   `tests/fixtures/fibbage-image/fibbage-image.json` (`:103-122`, `:160-305`), asserting TV image
   fields on all three frames, the phone projections, scoring (1500 / 0) and the truth option, plus
   two extra cases for `failed: true` and the server fallback.
4. **Packs validate; new questions listed with URLs and attribution — by inspection valid; commands
   and HTTP checks not run by the reviewer.**
   - `geografija-604` — *„Šioje saloje telpa net ___ valstybės.“*
     `https://upload.wikimedia.org/wikipedia/commons/thumb/3/35/Rainforest_cloud_forming_Kinabalu_Sabah_Borneo_Kampong_Kundasang_1.jpg/1280px-Rainforest_cloud_forming_Kinabalu_Sabah_Borneo_Kampong_Kundasang_1.jpg`
     — kallerna (Wikimedia Commons), CC BY-SA 4.0,
     `https://commons.wikimedia.org/wiki/File:Rainforest_cloud_forming_Kinabalu_Sabah_Borneo_Kampong_Kundasang_1.jpg`
   - `geografija-605` — *„Vezuvijus paskutinį kartą išsiveržė ___ metais.“*
     `https://upload.wikimedia.org/wikipedia/commons/thumb/f/f5/Aerial_image_of_Pompeii_and_Mount_Vesuvius_%28view_from_the_southeast%29.jpg/1280px-Aerial_image_of_Pompeii_and_Mount_Vesuvius_%28view_from_the_southeast%29.jpg`
     — Carsten Steger (Wikimedia Commons), CC BY-SA 4.0,
     `https://commons.wikimedia.org/wiki/File:Aerial_image_of_Pompeii_and_Mount_Vesuvius_(view_from_the_southeast).jpg`
   - `geografija-606` — *„Aukščiausias pasaulio pastatas Burj Khalifa yra ___ metrų aukščio.“*
     `https://upload.wikimedia.org/wikipedia/commons/thumb/d/df/Burj_Khalifa%2C_Dubai%2C_United_Arab_Emirates_%28Unsplash_FUWG3qZjQbI%29.jpg/1280px-Burj_Khalifa%2C_Dubai%2C_United_Arab_Emirates_%28Unsplash_FUWG3qZjQbI%29.jpg`
     — Roman Logov (Wikimedia Commons), CC0,
     `https://commons.wikimedia.org/wiki/File:Burj_Khalifa,_Dubai,_United_Arab_Emirates_(Unsplash_FUWG3qZjQbI).jpg`
   All three satisfy the schema properties used (`id` slug, `difficulty` enum, `type`, prompt with
   `___`, `answers` ≥ 1, `media.image` matching `^https://\S+$`, `media.alt` non-empty, `source`
   with `text`/`url`/`license`) and the cross-field rules (category `geografija` is in the pack's
   map, no `choices`). URL shape is the established 1280 px thumb form (one `%28`/`%2C`-escaped
   segment per file, matching the existing S15 geografija-601..603 entries); the reviewer cannot
   confirm HTTP 200 or run ajv, so the delegator must run the commands in the handoff.
5. **Manual: picture on the TV, lie timer starts after it, phone shows the hint and no picture —
   open (not run by the reviewer).** No automated browser test covers the S20 TV screens (see
   Nice-to-have 2), so this rests on the code inspection above and the user's manual pass.

## Must-fix

None. Every S20 constraint in the slice and the task brief is met by the code, the data and the
tests as inspected; the rejoin projection paths are correct, just untested.

## Nice-to-have

1. **The reconnect projection paths for fibbage are still untested at WS level (B084 carries over).**
   `rooms.ts:421-433` sends `phoneLie`/`phoneVote`/`phoneFibRevealFor` to a phone that rejoins
   mid-fibbage, and `sendActiveState` (`rooms.ts:886-905`) sends `currentLie` (with `imageUrl`) to a
   TV that reconnects while the lie waits for the image. No test exercises either for a fibbage
   question. Cheap additions to `tests/fibbageImageRound.test.ts`:
   - close one phone during the waiting lie and rejoin with its token → assert the frame has
     `endsAt: null`, `hasImage: true` and no `imageUrl`/`imageAlt`; repeat in `vote`;
   - open a second TV socket mid-waiting-lie → assert its `lie` frame carries `imageUrl`/
     `imageAlt` with `endsAt: null`, then let it send `imageReady` and assert `questionReady`.
2. **No browser coverage for the S20 TV screens, and the `Nuotrauka neįkelta` lie path is asserted
   only in a test title.** `tests/ui/tv.ui.ts`, `audit.ui.ts` and `screenshots.ui.ts` all run
   fibbage against `longFixture`, whose fibbage question has no image, so nothing checks: the
   `.lie-screen.has-image`/`.vote-screen.has-image`/`.fibreveal-screen.has-image` layouts at
   1280x720 (a 16-option vote grid plus `.question-image { max-height: 20vh }` and `.question-media`
   padding could get tight — my arithmetic for `style.css:2026-2127`'s 720p pass is roughly 590 px
   of content before the screen padding), the failure label, or the phone hint on the lie screen
   (`tests/fibbageImageRound.test.ts:307` says "TV shows the fallback label" but only checks the
   server frames). One fixture under `tests/fixtures/` (fibbage + `media`, `https://example.invalid/...`
   is enough) plus a `checkLayout` audit at 1920x1080 and 1280x720 closes it without touching the
   running game's network rule.
3. **Two of the three new truth-answer lists mix a bare number, an abbreviation and an inflected
   form.** `geografija-605` answers `["1944", "1944 m", "1944 metais"]` and `geografija-606`
   `["828", "828 m", "828 metrų"]` (`data/questions/geografija.json:10574-10577`, `:10595-10598`).
   The `1944 metais` / `828 metrų` variants double the unit of the blank if read into the prompt,
   and `m` is an abbreviation the R5 tone rules in the generator prompt discourage; the existing
   fibbage convention in the pack is a single bare value (e.g. `kultura-533` `["1924"]`). Since the
   bot's truth option is rendered verbatim in the vote and the reveal, dropping the unit-suffixed
   variant (keep `1944` or add a spelled-out form without the unit) is a two-line data fix. Related
   content note: `geografija-604`'s truth `3` is a one-word guess, which makes the medium-difficulty
   round very easy — consider blanking the country names instead of the count, or leave it for the
   S23 tone pass.
4. **`Nuotrauka neįkelta` is now duplicated in `tv.ts`.** `tv.ts:382` and `tv.ts:438` both assign the
   literal. One `const IMAGE_ERROR_TEXT = 'Nuotrauka neįkelta';` (or a small
   `createImageSlot()` helper) keeps the two labels from drifting.
5. **The vote and fibreveal image slots hide silently on a failed reload.** `createFibImageSlot`
   (`tv.ts:1025-1055`) sets `media.hidden = !ok` with no label, unlike the lie screen. That is
   acceptable per the spec (the ready flow already ran), but a TV that reconnects during `vote`
   with the network down shows an image-less vote screen with no explanation. Reusing the same
   error label there is a small optional polish.
6. **`parseImageMedia` accepts the literal `https://`.** `game.ts:334` checks `startsWith('https://')`
   and no whitespace only, so a hand-edited pack that skips the ajv check could carry a scheme-only
   URL; the TV would then fall back to `Nuotrauka neįkelta`. Pre-existing from S13; a
   `media.image.length > 'https://'.length` guard (or `new URL` + `protocol === 'https:'`) makes it
   strict. Not worth a separate slice.
7. **Delegator doc upkeep after this slice (outside the worker's scope).**
   - `docs/backlog.md`: `B084` (rejoin path untested) can stay open until Nice-to-have 1 lands;
     `B086` (phone keeps the hint on a failed image load) now also applies to the fibbage `lie`
     frame — the phone shows `Žiūrėk į ekraną` while the TV shows `Nuotrauka neįkelta`.
   - `docs/development.md:249-255` still lists S20 under "Planned next".
   - `docs/decisions.md` D042 is already `accepted`; nothing to add there.

## Handoff notes for the delegator

- Confirm the worker's RETURN lists **no new Lithuanian UI string** (`Nuotrauka neįkelta` and
  `Laukiama nuotraukos` are S13 reuses, `Žiūrėk į ekraną` is S19) and names
  `geografija-604`, `geografija-605`, `geografija-606` with the URLs/attribution in acceptance 4
  above.
- Commands to run and record (the reviewer has no shell):
  1. `npm run typecheck`, `npm test`, `npm run build` (acceptance 1).
  2. `npm run test:ui` — the count should not change from S19's 36 (no UI test was added); check
     that the fibbage TV and phone baselines are untouched.
  3. `npm run validate:questions` and `npm run questions:check -- data/questions/geografija.json`
     (acceptance 4).
  4. A 200 check for the three image URLs (and, if convenient, the three Commons file pages), e.g.
     `curl -sI` on each; the reviewer only verified their shape.
  5. `git status --short` / `git diff --stat` to confirm the changed files match the task list and
     nothing is staged.
- Acceptance 5 (manual look: picture on the TV, lie timer starting after it, phone hint, no picture
  on the phone) is still open for the user. If the user plays `geografija-604..606` manually, the
  three URLs need internet on the host (D033/D042).

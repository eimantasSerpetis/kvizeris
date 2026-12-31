# S19 review: question text on phones and the image hint

Reviewer: `reviewer`. Read-only inspection of the working tree (no shell, no git commands run).

Files inspected: `docs/slices/S19-phone-question.md`, `docs/decisions.md` (D031, D033, D041, D042),
`docs/research/R5-style.md` (sections 2-4), `docs/development.md` (UI test section),
`docs/backlog.md` (B076), `docs/reviews/S13-image-questions.md`, `docs/reviews/S26-ui-pass.md`,
`src/shared/protocol.ts`, `src/server/rooms.ts`, `src/server/game.ts` (frame builders and event
emission only), `src/web/phone/phone.ts`, `src/web/style.css`, `src/web/tv/tv.ts` (grep for S19
only), `tests/imageQuestions.test.ts`, `tests/classicRound.test.ts`, `tests/results.test.ts`,
`tests/cohost.test.ts` (phone question frames), `tests/imageRound.test.ts`,
`tests/ui/phone.ui.ts`, `tests/ui/harness.ts`, `tests/ui/layoutGuard.ts`,
`tests/ui/audit.ui.ts` (phone screens), `tests/ui/screenshots.ui.ts`,
`tests/fixtures/phone-image/phone-image.json`, `tests/fixtures/long/questions-long.json`,
`tests/ui/screenshots.ui.ts-snapshots/phone-answer-390-win32.png`, `package.json`.

## Constraint-by-constraint check

| Spec / task constraint | Verdict | Evidence |
|---|---|---|
| Phone `question` frame carries `prompt` and a boolean `hasImage` | pass | `PhoneQuestionMessage` declares `prompt: string` and `hasImage: boolean` (`src/shared/protocol.ts:283-299`); `phoneQuestion` builds it from an explicit field list with `hasImage: message.imageUrl !== undefined` (`src/server/rooms.ts:108-119`). Both call sites use it: live question (`rooms.ts:594-599`) and a phone that rejoins mid-question (`rooms.ts:299`). `hasImage` is `true` only for an image question (`game.ts:971-987` sets `imageUrl` for `type === 'image'` only). |
| No phone frame carries `imageUrl`, `imageAlt` or image bytes | pass | The explicit field list cannot copy them (`rooms.ts:108-119`). WS assertions on the phone `question` frame: `tests/imageQuestions.test.ts:217-227`; whole-socket sweeps over every frame each phone ever received, twice (before and after the reveal): `:230-238` and `:312-318`, asserting absent `imageUrl`/`imageAlt`/`correctIndex`/`counts` plus no URL substring. Classic phones get `hasImage: false`: `tests/classicRound.test.ts:201-216`. Late-joiner phone frame: `tests/results.test.ts:492-497`. |
| No early `choices`/`correctIndex`/correctness | pass | `phoneQuestion` adds no new field and moves nothing earlier: `choices` stays in the same `question` frame it has carried since S04 (the phone needs it to label the buttons, `phone.ts:648-690`), and no room/lobby frame gains `choices`. `correctIndex` never reaches a phone: `PhoneRevealMessage` carries only its own `correct`/`points`/`correctText` (`protocol.ts:233-240`), and `rooms.ts:609-618` sends only `phoneRevealFor`. The WS sweeps above assert absence. |
| Phone shows the prompt above the answer buttons, readable, buttons still usable | pass | DOM order in `.phone-game` is `phoneTime, fibPrompt, fibHeading, questionPrompt, questionImageHint, lieForm, answerGrid, statusText, revealBox, gameIdentity` (`phone.ts:430-441`), and `.phone-game` is `flex-direction: column` (`style.css:1422-1429`), so the prompt sits above the buttons. `.phone-prompt` is 1.25rem (20 px) and 1.125rem (18 px) under the small-phone pass (`style.css:1505-1512`, `:2176-2178`); the hint is 18 px / 16 px (`:1514-1520`, `:2180-2182`). The prompt is a text node (`phone.ts:728`), so pack text is never parsed as HTML. Browser guards at 390x844 and 360x640 assert font size >= 16 px on both elements (`tests/ui/phone.ui.ts:148-149`) and that every `.answer-button` bounding box stays inside the viewport (`:49-71`, `:158`, `:175`), plus the S25/S26 layout guard (`:150-157`, `:167-174`). |
| Image question shows prompt + `Žiūrėk į ekraną`, keeps `Laukiama nuotraukos` while the image loads | pass | Hint text in `phone.ts:394-397`; shown iff `question.hasImage` (`phone.ts:730`); the `endsAt === null` branch still sets `statusText.textContent = 'Laukiama nuotraukos'` and hides the clock (`phone.ts:734-738`). The UI test holds the TV's image request behind a route gate and asserts both the loading state (hint visible, buttons disabled, `Laukiama nuotraukos`) and the ready state (timer visible, buttons enabled, prompt and hint still visible) (`tests/ui/phone.ui.ts:122-176`). |
| Fibbage lie/vote prompt kept; hint wired for `hasImage` | pass | `renderLie`/`renderVote` still set `fibPrompt.textContent` from `lie.prompt`/`vote.prompt` (`phone.ts:764-765`, `:785-786`) and now set `questionImageHint.hidden = lie.hasImage !== true` / `vote.hasImage !== true` (`:768`, `:789`); `hideQuestionPrompt()` keeps the classic prompt out of fibbage screens and the reveals (`:689-700`, `:843-847`). `LieMessage.hasImage?` / `VoteMessage.hasImage?` are optional (`protocol.ts:343`, `:358`), and `game.ts:1147-1155` / `:1209-1215` do not set them yet, which is correct because fibbage media belongs to S20 (D042; `FibbageQuestion` has no image fields today). |
| No change to the TV | pass | No `S19`/`D041` reference in `src/web/tv/` (grep). `QuestionMessage` (TV frame) keeps its shape (`protocol.ts:267-281`), and `game.ts` still builds the TV `question`/`reveal` frames as before (`:973-987`, `:1039-1064`); `rooms.ts:593` still sends the untouched TV frame to host sockets. |
| Scoring, timer and game rules unchanged | pass | No edit to scoring, `openQuestionAt`, `startQuestionTimer`, `endQuestion`, `openLieAt`, `endLie` or the phase machine; `phoneQuestion` is a pure field projection. `questionReady`, the 12 s fallback and `submitAnswer` before ready are unchanged (`game.ts:971-990`, `:1020-1045`), and the S13 tests still pass by inspection (`imageQuestions.test.ts:240-262`). |
| S26 name rule, timer rule and 7:1 contrast kept | pass | `.player-name` untouched (`style.css:95-102`); no new rule overrides it, and the phone identity in the game screen still uses `createName` (`phone.ts:1242-1248`). The phone's timer is still `.phone-time` text with `data-level` (`style.css:1433-1448`), untouched. New text colours: `.phone-prompt` inherits `--paper` on the dark body background (~16:1 at `--ink`); `.phone-image-hint` uses `--timer` on the same background, the same token `.phone-status` and `.waiting-text` already use (`style.css:1654-1661`, `:1367-1371`); re-derived at the hint's mid-screen position on 390x844 it is about 9:1, above 7:1. No new motion, so the reduced-motion guard is uninvolved. |
| No new dependency | pass | `package.json` unchanged from S25: `dependencies` = `@fontsource/inter`, `qr`, `ws`; dev adds only `@playwright/test: 1.65.1`. The new UI fixture reuses the existing Playwright setup. |
| New or changed Lithuanian strings listed | pass (one new string) | `Žiūrėk į ekraną` (`src/web/phone/phone.ts:396`) is the only new UI string; it is 2nd-person singular imperative, matching R5 section 4. `Laukiama nuotraukos` (S13), `Laukiama kitų atsakymų`, `Atsakymas priimtas`, `Sugalvok įtikinamą melą` and `Balsuok už teisingą atsakymą` are reused unchanged. Test-fixture prose (`tests/fixtures/phone-image/phone-image.json`) is data, not shipped UI. |
| Scope | pass | Changes stay inside the slice Scope files. `src/server/game.ts` was not edited (the existing frame builders already carried `prompt` on `LieMessage`/`VoteMessage`). Nothing under `data/` changed. |
| Screenshot baseline | pass | `tests/ui/screenshots.ui.ts-snapshots/phone-answer-390-win32.png` now shows the centred prompt above the four tiles, timer masked as before (`screenshots.ui.ts:151-164`). The six TV and phone co-host baselines should be untouched (TV unchanged, co-host lobby unchanged). |

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — not run by the reviewer (no shell).**
   By inspection nothing should fail: the only cast, `question = message as PhoneQuestionMessage`
   (`phone.ts:1065`), narrows within the `ServerMessage` union, so it is always legal; the new
   protocol import in `phone.ts:22` is exported (`protocol.ts:283-299`); the changed tests use
   only existing `ws`/`vitest` APIs; `tests/ui/harness.ts` adds one more fixture in the same shape
   as the existing `longFixture` (`harness.ts:251-281`). The delegator must run all three and
   confirm exit 0.
2. **WS test: the phone `question` frame contains `prompt` and `hasImage`, and no frame on any
   phone socket contains `imageUrl`/`imageAlt` — satisfied.** `tests/imageQuestions.test.ts:215-238`
   asserts `prompt`, `hasImage: true`, `questionType`, and the absence of `imageUrl`/`imageAlt`/
   `correctIndex` on both phones' `question` frames; `:230-238` and `:312-318` sweep every frame
   both sockets ever received; `tests/classicRound.test.ts:201-216` asserts the exact phone frame
   including `hasImage: false` for a non-image question. (Gap: the rejoin call site is untested —
   see Nice-to-have 1.)
3. **Manual: on a phone the prompt (and `Žiūrėk į ekraną` for an image question) is readable and
   the buttons stay reachable with a long prompt — partly proven by automation, manual check still
   open.** The automated proxy is stronger than a blank check: a 107-character image prompt at
   390x844 and 360x640, font size >= 16 px, and every answer button inside the viewport in both
   the loading and the ready state (`tests/ui/phone.ui.ts:118-178`); the same 107-character prompt
   on a classic question is also covered by the S26 audit at 360x640
   (`tests/ui/audit.ui.ts:328-347`), which should still pass because the prompt adds about 100 px
   to a screen that had ample room (my estimate: ~475 px of 640 px). A real phone look is still
   for the delegator/user.

## Must-fix

None.

## Nice-to-have

1. **The rejoin path is the one `phoneQuestion` call site without a WS assertion.**
   `src/server/rooms.ts:299` sends `phoneQuestion(question)` to a phone that reconnects
   mid-question, and nothing exercises it for an image question (`tests/results.test.ts:491-497`
   reconnects to a *classic* question). Cheap addition to `tests/imageQuestions.test.ts`: after
   the TV gets the `question` frame, close one phone's socket and rejoin with its stored token,
   then assert the frame has `prompt`, `hasImage: true`, `endsAt: null` and no
   `imageUrl`/`imageAlt`.
2. **Nothing asserts the hint is *hidden* on a non-image question.** The classic phone tests only
   check layout and the screenshot baseline (`tests/ui/phone.ui.ts:75-96`,
   `tests/ui/screenshots.ui.ts:151-164`); a stray `Žiūrėk į ekraną` on every classic question
   would slip through. One line in the `phone answer screen fits 390x844` test closes it:
   `await expect(phone.locator('.phone-image-hint')).toBeHidden();`.
3. **The fibbage hint wiring is correct but untested until S20, and the optional field fails
   silently.** `phone.ts:768`, `:789` read `lie.hasImage`/`vote.hasImage`, declared optional at
   `protocol.ts:343`, `:358`; the server never sends them yet. When S20 lands (D042), `openLieAt`
   (`game.ts:1147-1155`) and `endLie` (`:1209-1215`) must set `hasImage: true` for a fibbage
   question with `media`, or the hint never appears and no test will fail. Worth carrying into the
   S20 spec and tests.
4. **On a failed image load the phone still says `Žiūrėk į ekraną`.** When the TV sends
   `imageReady { failed: true }` or the 12 s fallback fires, `hasImage` stays `true`, so the phone
   keeps the hint while the TV shows `Nuotrauka neįkelta` (`phone.ts:730`); the UI test exercises
   exactly this path by aborting the image request (`phone.ui.ts:127-131`, `:162-166`). The spec
   only allows a boolean `hasImage`, so this is not an S19 defect; if it bothers anyone in play,
   it needs a small scope decision (a `failed` flag on `questionReady`, or dropping the hint on
   ready) and belongs in `docs/backlog.md`.
5. **Three older tests still type phone `question` frames as `QuestionMessage`.** `QuestionMessage`
   now declares `imageUrl?`/`imageAlt?` and no `hasImage`, so the cast is misleading even though
   nothing reads the image fields: `tests/classicRound.test.ts:191-192`, `tests/results.test.ts:492`,
   `tests/cohost.test.ts:467`. `tests/imageQuestions.test.ts:217` already uses
   `PhoneQuestionMessage`; switching the other three is a one-line import each.
6. **Delegator doc upkeep after this slice (outside the worker's scope).**
   - `docs/backlog.md:14` still lists `B076 | classic question text is not shown on the phone` as
     open; S19 fixes it, so move it to Done with the S19 tag.
   - `docs/development.md:118-123` says every UI test starts with `lt-basics.json` "(no image
     questions)" and that phones are checked at 390x844; S19 adds the `tests/fixtures/phone-image`
     pack (`imageFixture` in `harness.ts:113-116`, `:276-281`) and a 360x640 image-question pass
     (`phone.ui.ts:114-117`). One sentence each keeps the doc true.
   - `docs/development.md:128-132` is still stale from S26 (the `test.fail()` guards and
     baselines), if you are editing the same paragraph anyway.

## Handoff notes for the delegator

- Confirm the worker's RETURN lists `Žiūrėk į ekraną` as the only new Lithuanian UI string, and
  that `Laukiama nuotraukos` is called out as kept (S13), not new.
- Commands to run and record:
  1. `npm run typecheck`, `npm test`, `npm run build` (acceptance 1).
  2. `npm run test:ui` — expect **36 passed, 0 failed** (`tests/ui/phone.ui.ts` gains the two
     viewport cases; the S26 count was 34) and no untracked `*-actual.png` snapshot artefacts.
  3. `git status --short` and `git diff --stat` to confirm the changed files match the task list
     and that nothing is staged. On `tests/ui/screenshots.ui.ts-snapshots/`, confirm the only
     modified baseline is `phone-answer-390-win32.png`; the six TV/co-host baselines should be
     unchanged.
  4. `git diff -- src/server/game.ts src/web/tv/tv.ts` should be empty (TV and game rules
     unchanged).
- Acceptance 3 (manual phone look, with a real phone on the LAN if convenient) is still open for
  the user; the automated guards cover size, wrapping and button reachability.
- The new baseline is `-win32`-suffixed like the others, so it will not match on Linux or macOS
  (the same limitation S26 recorded).

# S13 image questions review

Reviewed the uncommitted S13 change against `docs/slices/S13-image-questions.md`
(authoritative), `AGENTS.md`, `docs/decisions.md` D033/D016/D021/D031, `docs/research/R4-images.md`,
`docs/research/R5-style.md` sections 2 and 4 and `schemas/question-pack.v1.schema.json`, in:
`src/shared/protocol.ts`, `src/server/game.ts`, `src/server/rooms.ts`,
`src/server/socketHub.ts`, `src/server/app.ts` (read only, not changed),
`src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/style.css`,
`data/questions/geografija.json` (geografija-601..603), `tests/imageRound.test.ts`,
`tests/imageQuestions.test.ts`, `tests/game.test.ts`, `tests/options.test.ts`,
`tests/classicRound.test.ts` and `scripts/questions.mjs` (read only).

I have no shell. I did not run `git status`/`git diff`, so the changed-file list is the task's,
and the `end to end` checks in the last section are for the delegator. I did not re-check the
three Wikimedia URLs (the worker and the delegator both report 200), and acceptance 4 (manual
browser run) has not been done by anyone yet; it is listed as an open manual check below, not as
a code defect.

## What checks out

- **Protocol shape (S13).** `QuestionMessage.endsAt` is `number | null`
  (`src/shared/protocol.ts:220`), and `imageUrl`/`imageAlt` are optional TV-only fields
  (`:224`, `:226`, both documented as TV only at `:209-211`). `QuestionReadyMessage` is exactly
  `{ type, index, endsAt }` (`:233-237`). `RevealMessage` keeps the optional image fields
  (`:258-259`) and `PhoneRevealMessage` (`:183-197`) has no image field at all.
  `ImageReadyRequest` is `{ type: 'imageReady', index, failed? }` (`:136-141`) and sits in
  `ClientMessage`; `QuestionReadyMessage` sits in `ServerMessage`. `IMAGE_READY_TIMEOUT_MS = 12_000`
  is exported once (`:19`) and imported by `game.ts` (no duplicated constant).
- **Phones never get the image.** `phoneQuestion` (`src/server/rooms.ts:99-110`) builds the
  phone frame from an explicit field list (`type, index, total, questionType, choices, endsAt`),
  so `prompt`, `imageUrl` and `imageAlt` cannot leak; it is used for both the live question
  (`rooms.ts:538`) and a rejoin (`rooms.ts:285`). `questionReady` goes through
  `sendToParticipants` (`rooms.ts:549-551`, `:571-582`), so spectators get neither the question
  nor the ready frame. `tests/imageQuestions.test.ts:211-216` and `:288-291` assert over every
  frame a phone ever received, and `:209-210` asserts the three absent keys explicitly.
- **Only the host starts the timer, only for the open question.** `socketHub.ts:67-70` routes
  `imageReady` to `registry.imageReady(socket, message.index)`, and `rooms.ts:377-381` drops the
  frame unless the socket is a host of the room it is bound to. `game.imageReady`
  (`src/server/game.ts:715-725`) then requires `phase === 'question'`, an integer `index` equal
  to the open index, and `open.endsAt === null`; a second frame, a non-image question, a fibbage
  phase or the reveal all return `false` silently. `tests/imageRound.test.ts:300-322` and
  `tests/imageQuestions.test.ts:228-240` cover the phone socket, the wrong index and the
  reveal-phase cases.
- **Answers before `questionReady` are ignored with no side effects.** `submitAnswer`
  (`game.ts:691-693`) returns `false` before touching `answers`, scores or `progress` when
  `endsAt === null`, so there is no score, no progress bump and no lock (the player can still
  answer once the timer starts); a wrong choice is not recorded either. Covered by
  `tests/imageRound.test.ts:255-282` and by the WS test (`tests/imageQuestions.test.ts:218-227`,
  `:256-262`).
- **Fallback timer.** `openQuestionAt` (`game.ts:823-863`) opens an image question with
  `endsAt: null`, sends `image` with `imageUrl`/`imageAlt` only when the source is an image, and
  arms one 12 s timer (`this.imageReadyTimeoutMs`, default `IMAGE_READY_TIMEOUT_MS`) that calls
  `startQuestionTimer(open, true)` — the same path as `imageReady` — when it still has
  `open.index === index && open.endsAt === null`. `startQuestionTimer` (`game.ts:872-890`)
  clears whatever timer was armed first, so the fallback is cleared on ready; `endQuestion`
  (`:892`) and `dispose` (`:789-792`) clear it too, and `openQuestionAt` clears it at the top of
  the next question. The timeout is injectable through `GameOptions.imageReadyTimeoutMs`
  (`:256`, `:478`) and `RoomRegistryOptions.imageReadyTimeoutMs` (`rooms.ts:47`, `:168`, `:419`).
  Covered by `tests/imageRound.test.ts:194-200`, `:277-299`, `:301-308`.
- **Clock and purity.** `game.ts` still takes every time value from the injected `GameClock`;
  the new code adds no `setTimeout`, no `Date.now` and no I/O. The only new mutation is
  `open.message.endsAt = endsAt` (`game.ts:881`), which is what lets a TV that reconnects
  mid-question read the running deadline.
- **Scoring, timer and reveal unchanged.** `scoreForAnswer` still measures from the moment the
  timer started (`now + questionDurationMs`), and `endQuestion` (`game.ts:905-916`) copies the
  image into the reveal. `tests/imageRound.test.ts:332-352` checks 750 points for half of a 10 s
  window and the image in the reveal; `tests/imageQuestions.test.ts:265-291` checks the TV
  reveal vs the phone reveal after a real round.
- **TV flow.** `loadQuestionImage` (`src/web/tv/tv.ts:672-701`) hides the panel for non-image
  questions, sets the Lithuanian `alt` (`:687`), waits for the picture with
  `waitForPaintedImage` (`:1261-1290`: `decode()` where available, `onload` + two rAF
  otherwise), then sends `imageReady { index }` or `{ index, failed: true }` only when the frame
  was waiting (`endsAt === null`), so a TV that reconnected to an already running timer never
  reports. `imageToken` (`:467`, `:713`) drops a late load of an old question, and
  `awaitingImageIndex` drops a second report. `handleQuestionReady` (`:704-709`) ignores a stale
  index and starts the ring; `resetTimerRing` (`:722-729`) shows an empty ring and `–` while
  waiting. A failed load shows the `Nuotrauka neįkelta` label (`:252`, `:691-696`) and the panel
  stays solid instead of breaking the layout. The reveal keeps the picture via a separate `<img>`
  (`:347-356`, `:732-750`). `clearQuestionImage` runs on returning to the lobby (`:712-720`,
  `:604`).
- **Phone flow.** `renderAnswerButtons(waiting)` renders disabled, `.is-waiting` buttons
  (`src/web/phone/phone.ts:364-407`, style `src/web/style.css:1302-1305`) and `renderGame`
  (`:410-441`) shows `Laukiama nuotraukos` with the time hidden while `endsAt` is `null`; the
  buttons unlock and the clock starts only in the `questionReady` handler (`:743-749`).
  `submitAnswer` (`:626-630`) also refuses to send while `endsAt === null`. A phone that reloads
  after the timer started gets numeric `endsAt` in its `question` frame and enables its buttons
  normally.
- **Style (R5 section 2).** The image sits inside a solid `--panel` `<figure>` with padding and
  a shadow (`src/web/style.css:445-456`), `object-fit: contain` plus `max-height: 30vh` and
  `max-width: min(74vw, 1200px)` (`:472-480`), a smaller `max-height` on the reveal (`:482-484`),
  and no text over the photo: the prompt, the label and the tiles are siblings of the figure,
  never children. The only new motion (`image-in`, `:1415-1418`) is inside the
  `@media (prefers-reduced-motion: no-preference)` guard that already holds every other
  animation; the keyframes themselves sit outside (`:1741-1748`), like all existing keyframes.
  The label uses `--muted-text` (`:487-493`). No remote font, no new asset.
- **Data.** `data/questions/geografija.json:10472-10549` has three type `image` questions
  (`geografija-601`..`603`), each with four unique choices, `answers[0]` present in `choices`
  (checked by `questions.mjs` cross-field rules), an `https://upload.wikimedia.org/...` URL, a
  Lithuanian `alt`, and `source.text` + `source.url` + `source.license`. Ids are slugs, the
  category is a key of the pack's `categories` map, and the prompts are unique inside the pack
  (a grep for `nuotraukoje` finds only these three). `data/media/` does not exist: no image file
  is stored anywhere.
- **No new dependency.** `package.json` dependencies and devDependencies are unchanged; the new
  tests use `vitest`, `ws` and `node:*` only.
- **New Lithuanian strings.** `Nuotrauka neįkelta` (`src/web/tv/tv.ts:252`, from the spec) and
  `Laukiama nuotraukos` (`src/web/phone/phone.ts:439`, the only other new string). Both match the
  R5 section 4 tone (`Laukiama …` is the existing pattern). No other Lithuanian string was added
  or changed by S13.
- **Tests.** `tests/imageRound.test.ts` covers selection and the skipped bad media blocks, the
  `endsAt: null` open, `imageReady` starting the timer and a second frame ignored, early answer
  ignored without lock, the 12 s fallback, the fallback cleared on `dispose`, wrong index/type/
  phase, non-image questions unchanged, and the reveal keeping the image. `tests/imageQuestions.test.ts`
  covers acceptance 3 end to end (`endsAt: null`, no phone frame with `imageUrl`/`imageAlt`,
  early answer ignored, host-only `imageReady`, scoring after ready, phone reveal without the
  image, clean finish).
- **Scope note.** `src/server/socketHub.ts` is not in the slice's Scope list but is the minimum
  needed to route the new client frame (one `case`, `:67-70`). Nothing else outside the Scope
  files was touched as far as I can tell by reading; the delegator should confirm with
  `git diff --stat`.

## Must-fix

1. **The "fibbage question set" half of the media constraint is neither implemented nor
   recorded.** `docs/slices/S13-image-questions.md` (Constraints, first bullet) says "Classic
   and fibbage question sets include questions of type `image` … and a `media` block".
   `selectFibbageQuestions` (`src/server/game.ts:378-392`) and `parseFibbageQuestion`
   (`src/server/game.ts:348-376`) keep only `type === 'fibbage'` and drop `media` completely, and
   `FibbageQuestion` (`src/server/game.ts:80-90`) has no image fields. So a schema-valid
   `fibbage` question that carries a `media.image`/`media.alt` block plays in fibbage mode with no
   picture at all. Nothing in the S13 flow (only the classic `question` frame is specified for
   `endsAt: null`/`imageReady`/`questionReady`), the schema (`fibbage` forbids `choices` and needs
   an `___` prompt) or the acceptance list says how a fibbage image would behave, so this cannot
   be settled in code inside S13. Smallest correct fix: get a one-line decision from the user
   recorded in the slice or in `docs/decisions.md` (D033) that S13 supports `media` only on
   classic `image` questions and that fibbage images are a follow-up slice (which would also have
   to specify the lie/vote timer start); if the worker already listed this as an assumption, hand
   it to the user so it becomes a decision. Only if the user wants fibbage images in S13 does
   this become code (then `FibbageQuestion` needs `imageUrl`/`imageAlt`, `parseFibbageQuestion`
   needs `parseImageMedia`, and `lie`/`vote` need an image path on the TV — a much bigger change
   than a must-fix).

## Nice-to-have

- **`failed` is silently dropped and the failed/fallback paths have no WS test.**
  `src/server/socketHub.ts:69` passes only `message.index`, and `game.imageReady`
  (`src/server/game.ts:715-725`) never looks at `failed` — which is correct behaviour (the timer
  starts either way) but means nothing validates the field's type and nothing in
  `tests/imageQuestions.test.ts` sends `{ type: 'imageReady', index: 0, failed: true }` or waits
  out the 12 s fallback over a real socket. The comment at `tests/imageQuestions.test.ts:135`
  ("the fallback and the reveal stay short for the test") is misleading: `startServer` passes
  `questionDurationMs`, `revealDurationMs` and `scoreboardDurationMs` but not
  `imageReadyTimeoutMs`, and `createKvizerisServer` (`src/server/app.ts:25-35`, `:61-68`) does
  not forward `imageReadyTimeoutMs` to `RoomRegistry` even though `RoomRegistryOptions` accepts it
  (`src/server/rooms.ts:47`). Small fix: either drop the "fallback" half of that comment, or add
  `imageReadyTimeoutMs?: number` to `KvizerisServerOptions` and pass it through (two lines in
  `app.ts`, one line in the test), plus one short test in `imageQuestions.test.ts` that sends
  `imageReady { index: 0, failed: true }` and asserts `questionReady` still arrives.
- **The phone's `question` type claims fields the wire never carries.**
  `PhoneQuestionMessage` is declared in `src/server/rooms.ts:99-110`, while
  `src/web/phone/phone.ts:243` types the received frame as `QuestionMessage`, which now declares
  `prompt: string`, `imageUrl?: string` and `imageAlt?: string` as if they could be there. Nothing
  reads them today (`phone.ts` uses `index`, `choices` and `endsAt` only), so it is a type
  inaccuracy rather than a bug, half of it pre-existing for `prompt`. Small fix: move
  `PhoneQuestionMessage` into `src/shared/protocol.ts` next to `QuestionMessage` and use it for
  `question` in `phone.ts`.
- **`geografija-602` points at the full-size Commons original.**
  `data/questions/geografija.json:10513` is
  `.../commons/1/11/Curonian_Spit_%2854%29.jpg`, while 601 and 603 use the `.../thumb/.../1280px-...`
  form. R4 section 4 picks a 1280 px width for a 1080p TV; the original can be several megabytes
  over party Wi-Fi. Small fix: switch 602 to the
  `https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Curonian_Spit_%2854%29.jpg/1280px-Curonian_Spit_%2854%29.jpg`
  form (re-check it returns 200) so all three are the same size class.
- **Attribution fields were checked for shape, not for content.** `source.url` and
  `source.license` are present on all three (`CC0`, `CC BY-SA 4.0`, `CC BY-SA 4.0`) and
  `source.text` names an author, but only the image URLs were requested (200). R4 section 3 maps
  `source.text` ← `extmetadata.Artist` and `source.license` ← `LicenseShortName`; `SofiRussia` and
  `Barnos` look like Commons user names rather than display authors. Small fix before commit: one
  `action=query&titles=File:…&prop=imageinfo&iiprop=extmetadata` call per file (R4 section 1) and
  correct any `text`/`license` that differs.
- **The round-start sound fires before the ring on an image question.**
  `src/web/tv/tv.ts:487` plays `roundStart()` whenever the question screen opens, which for an
  image question is before `questionReady`, so the cue can land a second or two before the
  countdown the players are listening to. Small fix if it bothers anyone on a real TV: skip
  `roundStart()` on the question screen when the frame has `imageUrl` and `endsAt === null`, and
  play it in `handleQuestionReady` instead. Cosmetic; no test covers it.
- **The handoff should carry the second new string.** The spec's RETURN asks for the new
  Lithuanian strings; besides `Nuotrauka neįkelta` (`src/web/tv/tv.ts:252`) the phone now shows
  `Laukiama nuotraukos` (`src/web/phone/phone.ts:439`). Confirm both are in the worker's RETURN
  and in the user-facing note, so the user can veto the wording before commit.

## Open manual check (acceptance 4, nobody has run it)

With internet on the host PC, start the server (`npm run dev`) and open the TV view and one
phone: pick the `Geografija` category with only the image questions reachable (or a test pack)
and confirm (a) the picture appears on the TV and the ring and phone buttons start only after it,
(b) the phone never shows the picture or its prompt, (c) with devtools offline set after the page
loaded but before the question opens, the TV shows `Nuotrauka neįkelta`, the ring still starts
and the round completes, and (d) the reveal keeps the picture beside the correct tile. Also
check the layout on a 1080p projection that the prompt + 30vh image + four tiles fit without
scrolling.

## Commands the delegator must run

I could not run any of these. Run them from the repo root and put the exit codes in the handoff.

1. Acceptance 1: `npm run typecheck`, then `npm test`, then `npm run build`.
2. Question packs touched by S13: `npm run validate:questions` and
   `npm run questions:check -- data/questions/geografija.json` (or
   `npm run questions:check -- data/questions/*.json` for all ten).
3. Confirm the changed-file list and that nothing is staged (read-only; I ran no git command):
   `git status --short` and `git diff --stat`.
4. Confirm `tests/game.test.ts` and `tests/options.test.ts` changed only by the `endsAt`
   non-null assertions: `git diff -- tests/game.test.ts tests/options.test.ts`.
5. Confirm the new strings appear exactly twice: `grep -rn "Nuotrauka neįkelta\|Laukiama nuotraukos" src`.
6. Quick check that no image file was added anywhere: `git status --short data/` and
   `test -d data/media && echo PRESENT || echo absent`.
7. Optional, supports the first Must-fix: replay the fibbage decision with the user and record
   it in `docs/slices/S13-image-questions.md` or `docs/decisions.md` (D033); only docs change, so
   no test is affected.
8. Acceptance 4: the manual browser run listed above (internet on, then devtools offline), on a
   TV-sized window.

## Resolutions (delegator, after the review)

- **Must-fix 1 (fibbage image half)** — resolved as a recorded decision, not code: proposed
  decision **D037** in `docs/decisions.md` records that S13 supports `media` on classic
  `image` questions only and that fibbage images are a later slice, with a scope note added
  under Constraints in `docs/slices/S13-image-questions.md`. The user confirms or vetoes
  D037 (status stays `proposed` until the user accepts it).
- Attribution re-checked against the Commons API (`action=query&prop=imageinfo&iiprop=extmetadata`):
  geografija-601 `Brian Toward` / `CC0`, geografija-602 `SofiRussia` / `CC BY-SA 4.0`,
  geografija-603 `Barnos` / `CC BY-SA 4.0` — all match the pack's `source.text` and
  `source.license`; the three image URLs and the three file pages returned 200.
- Delegator checks: `npm run typecheck`, `npm run build` exit 0; `npm test` 15 files /
  132 tests passed; `npm run validate:questions` exit 0; `npm run questions:check --
  data/questions/geografija.json` exit 0 (603 questions); no image files in the repo.
- Open: acceptance 4 (manual browser on a TV-sized window with internet, then devtools
  offline) is left for the user's test.
- Nice-to-have items moved to `docs/backlog.md` (B037-B042).

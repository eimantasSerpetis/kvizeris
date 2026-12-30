# S13: Image questions

## Goal

The TV can show an image with a question: the image is loaded on demand from its source
URL when the question opens, and the round timer starts only after the image has loaded and
been painted on the TV (D033).

## Scope

`src/server/game.ts`, `src/server/rooms.ts`, `src/shared/protocol.ts`,
`src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `src/web/style.css`, `tests/`,
`data/questions/` (a few image questions with real Commons URLs and credits).

## Inputs

- `docs/decisions.md` D033, D016, D021; `docs/research/R4-images.md` (Commons API and
  attribution fields); `docs/slices/S04-classic-round.md`, `S07-options-feedback.md`
  (question message, `questionType`, `endsAt`, phone reveal).

## Constraints

> **Scope note (delegator, after review):** `image` questions play in classic mode only in
> this slice; fibbage questions with `media` stay out of scope (proposed decision D037).

- Classic and fibbage question sets include questions of type `image` (they still carry
  `choices` or `answers` like their class), and a `media` block: `image` absolute
  `https://` URL, `alt` Lithuanian text, `source` attribution required.
- Loading flow: when a question with an image opens, the server sends the question with
  `imageUrl` and `endsAt: null` (timer not started yet). The TV loads the image; once it is
  loaded and painted (`img.decode()` or onload + a frame), the TV sends
  `imageReady { index }`. The server then sets `endsAt = now + durationMs` and broadcasts
  `questionReady { index, endsAt }` to TV and phones; the TV starts the countdown then and
  phones enable their buttons only after `questionReady`. Only the host socket may send
  `imageReady`, and only for the open question.
- Fallbacks: if the image fails to load on the TV the TV sends `imageReady { index, failed:
  true }`; the server starts the timer anyway and the TV shows the prompt without the image
  plus a small `Nuotrauka neįkelta` label. If no `imageReady` arrives within 12 s the
  server starts the timer itself. Answers before `questionReady` are ignored.
- Scoring and reveal unchanged: the image is shown during reveal too with the correct tile;
  phones never receive `imageUrl` or the image.
- Offline rule: only questions that carry a URL need internet; the rest of the game stays
  fully offline (D033 amends D002 for image questions only). No image files are stored in
  the project.
- Add 2-3 image questions to a pack using Wikimedia Commons URLs found via the documented
  API, with `source.text` (author) and `source.license`; validate with
  `npm run questions:check`.
- Keep `game.ts` pure with an injected clock; unit tests cover the `endsAt: null` state,
  `imageReady` starting the timer, early answer ignored, the 12 s fallback timer, and that
  phone frames contain no `imageUrl`.
- Lithuanian strings: `Nuotrauka neįkelta`; list any others.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests listed above pass.
3. WS integration test: a pack with one image question starts with `endsAt: null`,
   no phone frame has `imageUrl`, answers before `imageReady` are ignored, after
   `imageReady` the timer starts and answering scores normally.
4. Manual: with internet, an image question shows the picture on the TV and the timer ring
   starts only after the picture appears; the phone shows buttons only after the timer
   starts; with the image blocked (devtools offline after load) the fallback label appears
   and the round still completes.

## OUT OF SCOPE

Downloading or storing images, image search UI, audio questions, music mode, authoring UI.

## RETURN

`AGENTS.md` result format with commands, output and new Lithuanian strings.

# S20: Image questions in fibbage

## Goal

Fibbage questions can carry an image (`media` block): the TV shows it during lie, vote and
reveal, and the lie timer starts only after the TV reports the image loaded and painted —
the same ready flow classic image questions use in S13. Supersedes the classic-only scope
note of D037; recorded as D042.

## Scope

`src/shared/protocol.ts`, `src/server/game.ts`, `src/server/rooms.ts`,
`src/web/tv/tv.ts`, `src/web/phone/phone.ts` (only the hint wiring if needed),
`src/web/style.css`, `tests/`, `data/questions/<pack>.json` (2-3 fibbage image questions for
the manual check).

## Inputs

- `docs/decisions.md` D033, D037, D042.
- `docs/slices/S13-image-questions.md` (the ready flow), `docs/slices/S09-fibbage.md`,
  `docs/slices/S19-phone-question.md` (phone `hasImage`).
- `src/server/game.ts` (`FibbageQuestion`, `parseFibbageQuestion`, `openLie`, `openVote`,
  `endLie`, `imageReady`, fallback timer), `src/server/rooms.ts` (fibbage frame
  projections), `src/web/tv/tv.ts` (fibbage screens).

## Constraints

- The pack schema already allows `media` on a `fibbage` question (no `choices`); check the
  CLI cross-field validator accepts `fibbage` with `media` and does not require choices on
  it.
- `FibbageQuestion` gains `imageUrl?`/`imageAlt?` from `media.image` (absolute https) and
  `media.alt` (non-empty). A fibbage question with a malformed media block keeps playing
  without an image (do not drop the question).
- TV frames for fibbage (`lie`, `vote`, `fibreveal`) carry TV-only `imageUrl`/`imageAlt`;
  phone frames never do (test every frame type).
- Lie phase of an image question opens with `endsAt: null`; the TV loads the image, sends
  `imageReady { index }`; the server sets `endsAt = now + durationMs`, starts the lie
  deadline, and broadcasts `questionReady { index, endsAt }` to TV and phones. The 12 s
  fallback (`IMAGE_READY_TIMEOUT_MS`) and `imageReady { failed: true }` start the timer
  anyway; the TV shows `Nuotrauka neįkelta` and keeps the prompt. Only the host socket and
  only the open lie index are accepted. Lies before `questionReady` are ignored.
- Vote phase: same timer/rules as today; the image stays visible on the TV during vote and
  in the fibreveal (with the truth option highlighted as today).
- Phones get the S19 hint (`Žiūrėk į ekraną`); the image and its URL never reach a phone.
- Add 2-3 fibbage image questions (e.g. to `data/questions/geografija.json`, ids continuing
  the pack: use the next free numbers, `type: fibbage`, one `___`, no `choices`, 1-3
  answers, `media.image` + `media.alt`, `source.text` + `source.url` + `source.license`)
  found through the documented Wikimedia Commons API; verify each URL returns 200 and
  validate with `npm run questions:check` and `npm run validate:questions`.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests (injected clock): a fibbage image question opens the lie phase with
   `endsAt: null`; `imageReady` starts the lie timer and emits `questionReady`; a lie before
   `questionReady` is ignored; the 12 s fallback starts the timer; `failed: true` starts the
   timer; non-host or wrong-index `imageReady` ignored; no phone frame in lie/vote/fibreveal
   carries `imageUrl`/`imageAlt`.
3. WS integration test with a fixture pack that has one fibbage image question runs lie ->
   vote -> fibreveal.
4. Packs validate; the new image questions listed in the result with URLs and Commons
   attribution.
5. Manual: a fibbage image question shows the picture on the TV, the lie timer starts after
   it, and the phone shows the hint and no picture.

## OUT OF SCOPE

Bulk image content (S22), audio, classic flow changes.

## RETURN

`AGENTS.md` result format with new strings and the added question ids/URLs.

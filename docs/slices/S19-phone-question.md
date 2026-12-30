# S19: Question text on phones and the image hint

## Goal

Phones show the question text too, and for image questions a short hint to look at the
screen. This amends D031/R5 ("phones are input only"): players look at the TV for the image
but can read the prompt on their own phone.

## Scope

`src/shared/protocol.ts`, `src/server/rooms.ts`, `src/web/phone/phone.ts`,
`src/web/style.css`, `tests/`.

## Inputs

- `docs/decisions.md` D041 (proposed), D033 (no image on phones), D031.
- `src/server/rooms.ts` (`phoneQuestion`), `src/web/phone/phone.ts` (answer buttons, fibbage
  prompt, status text).

## Constraints

- The phone's `question` frame carries `prompt` and a boolean `hasImage` (or `imageHint`) —
  never `imageUrl`, `imageAlt` or the image bytes. Keep the S13 guarantee tested: no phone
  frame contains an image URL.
- The phone question screen shows the prompt above the answer buttons in a readable size
  that still leaves the buttons usable on a small screen; for an image question it shows
  the prompt plus the hint `Žiūrėk į ekraną` (and keeps `Laukiama nuotraukos` while the
  image loads).
- Fibbage phones already show the prompt for lie/vote; keep that. For a fibbage image
  question (after S20) the same `Žiūrėk į ekraną` hint applies to the lie screen.
- Phones still never learn correctness, counts or other players' points before the reveal;
  do not send `choices`/`correctIndex` early.
- No change to the TV.
- List new or changed Lithuanian strings in the result.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. WS test: the phone `question` frame contains `prompt` and `hasImage`, and no frame on
   any phone socket contains `imageUrl`/`imageAlt`.
3. Manual: on a phone the prompt (and `Žiūrėk į ekraną` for an image question) is readable
   and the buttons stay reachable with a long prompt.

## OUT OF SCOPE

The image itself on the phone, choice text changes on the TV, audio.

## RETURN

`AGENTS.md` result format with new/changed Lithuanian strings.

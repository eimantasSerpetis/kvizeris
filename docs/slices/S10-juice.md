# S10: Juice

## Goal

The game feels lively instead of formal: a vibrant background and colour, particle effects
on the TV, more short synthesized sound cues, livelier transitions and a slightly more
playful Lithuanian tone, plus a WebSocket heartbeat so a locked phone does not look
connected. Client-side mostly; no game-logic change.

## Scope

`src/web/style.css`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts`, new
`src/web/shared/particles.ts`, `src/web/shared/sound.ts`, `src/server/app.ts` (heartbeat
only), `tests/` (pure helper tests).

## Inputs

- `docs/research/R5-style.md` sections 2, 4, 5; `docs/decisions.md` D002, D004, D031, D035.
- Current S06/S08 code: palette tokens, `sound.ts`, the timer ring, phase screens.

## Constraints

- Colour: keep the R5 tokens and every text-on-panel contrast at 7:1 or better, but stop
  using flat fills everywhere: page background gradient from `--ink` to a brand-tinted
  dark, soft brand/accent glows behind panels, brighter answer tiles with hue-coded borders
  and letter badges, gradient accents on the room-code panel and the podium. Saturation
  belongs in backgrounds, borders, glows and particles, not in body text.
- `src/web/shared/particles.ts`: one canvas 2D module, created lazily over the TV view,
  with at most 200 live particles and removal of finished ones. Effects: confetti burst on
  a correct reveal, confetti plus falling strips on the podium, small spark burst around
  the timer ring in the last 3 s, slow floating soft shapes behind the lobby. No effect
  when `prefers-reduced-motion: reduce` matches; canvas is `pointer-events: none`,
  `aria-hidden`, cleared on screen change and on `visibilitychange` hidden.
- Sounds added to `sound.ts` (all synthesized, same lazy AudioContext and mute state):
  `answerIn()` a short blip when a player answers (TV, throttled to one per 150 ms),
  `roundStart()` whoosh when a question opens, `finalBeep()` a longer beep on the last
  second, `scoreboard()` whoosh when the scoreboard appears, `pointTick()` quiet tick
  during the score count-up, `fibReveal()` chord on the fibbage reveal, and a richer
  three-note podium fanfare. Still no audio files and no new dependencies.
- Motion: question text and tiles enter with a short slide/scale and stagger; the TV shows
  a floating `+N` next to a player chip on a correct answer; scoreboard scores count up
  from the previous value over about 400 ms; screens cross-fade/slide between phases;
  phone answer buttons bounce on press and show a ripple. All motion inside the existing
  reduced-motion guard.
- Copy: slightly more playful, at most one exclamation mark per screen: `Pasiruošę?
  Pradedam!` on the first question, `Oi, nepataikei!` on a wrong phone reveal, `Teisingai!
  +N` on a correct one, `Laimėtojas!` on the podium, `Kitas klausimas!` on the scoreboard,
  `Dar kartą?` on the play-again button. Keep all other strings unchanged. List every
  changed or new string in the result.
- Heartbeat in `src/server/app.ts`: every 10 s send a ws ping to every open socket and
  terminate a socket that has not ponged within 5 s, so a silently dead phone is dropped
  from the connected set. Clear both timers on close and unref them so tests exit.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit test for the pure particle/cue helpers: particle cap respected, no particle created
   when reduced motion is requested, `answerIn` throttle helper returns false inside 150 ms.
3. `grep -rE "\.(mp3|ogg|wav)" dist/web/` finds nothing; no new dependency in
   `package.json`.
4. Manual: TV lobby shows moving background shapes and a gradient; a correct reveal fires
   confetti and the +N float; the podium fires confetti and strips; the new sounds play and
   mute still silences them; phone press ripple works; a phone put to sleep for 20 s is
   dropped from the connected count within about 15 s.

## OUT OF SCOPE

Game logic, protocol changes, music loops, phone sounds, fibbage redesign, authoring CLI,
image questions.

## RETURN

`AGENTS.md` result format with commands, output, changed/new Lithuanian strings.

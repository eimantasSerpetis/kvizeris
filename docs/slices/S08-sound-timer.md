# S08: Sound and timer warning

## Goal

The TV makes clear sound cues — a warning when the timer is running out, a tick in the last
three seconds, success and failure tones at the reveal and a fanfare at the podium — with a
mute toggle, and the countdown ring visibly shrinks and changes colour as time runs out.
No audio files are shipped; every sound is synthesized with the Web Audio API.

## Scope

`src/web/shared/sound.ts` (new), `src/web/tv/tv.ts`, `src/web/phone/phone.ts` (only if a
shared helper is needed), `src/web/style.css`, `tests/` (pure helper tests only).

## Inputs

- `docs/research/R5-style.md` sections 2 and 5 (palette, feedback and polish).
- `docs/slices/S04-classic-round.md` and `S05-results.md` for the phases and the ring.
- `docs/decisions.md`: D002, D004, D031.

## Constraints

- `src/web/shared/sound.ts`: a small module using `AudioContext` with a single shared
  context created lazily on the first user gesture (the TV's `Pradėti žaidimą` click or the
  mute button), never on page load. Exposes `unlock()`, `setMuted(bool)`, `isMuted()` and
  the cues `warning()`, `tick()`, `success()`, `fail()`, `fanfare()`. Each cue is a short
  envelope-shaped oscillator tone (or a short sequence for the fanfare), total under 1 s
  except the fanfare. If `AudioContext` is unavailable or blocked, all cues are silent and
  no exception escapes.
- Mute state stored in `localStorage` under `kvizeris.muted`, default unmuted; a speaker
  toggle button on the TV lobby and during the game (`Garsas įjungtas` / `Garsas išjungtas`
  with `aria-pressed`).
- TV plays: `warning()` once when 5 s remain, `tick()` at 3, 2 and 1 s remaining,
  `success()` on a reveal where the majority of answers were correct, `fail()` on a reveal
  where none were correct (otherwise no reveal tone), `fanfare()` when the finished podium
  appears. Cues fire from the client's own timing against `endsAt`; phones make no sound.
- Timer ring on the TV question screen: full ring at the start in `--accent`, turns
  `--timer` at half time, turns `--wrong` at 5 s remaining and pulses (scale/opacity
  animation) in the last 3 s; still stroke-dashoffset driven from `endsAt`. All animation
  disabled under `prefers-reduced-motion`, and the colour change still applies then.
- The phone countdown number (S07) also turns `--timer` at half and `--wrong` in the last
  5 s; no phone sound.
- No new dependencies and no audio files.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit test for the pure helpers in `sound.ts`: cue timing boundaries (given
   `remainingMs` and `durationMs`, which cue is due at a given second — warning at 5000,
   tick at 3000/2000/1000, none before 5000) and that `setMuted` / `localStorage` toggle
   works without an AudioContext.
3. `grep -rE "\.(mp3|ogg|wav)" dist/web/` finds nothing.
4. Manual: run a question on the TV; hear the 5 s warning and the 3-2-1 ticks, see the ring
   go accent -> amber -> red and pulse; hear success on a correct reveal and the fanfare at
   the podium; toggle mute and confirm silence; reload the page and confirm mute persists.

## OUT OF SCOPE

Music, background tracks, phone sounds, fibbage (S09), authoring, images.

## RETURN

`AGENTS.md` result format with commands, output and any new Lithuanian strings.

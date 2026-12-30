// Sound cues and timer-warning helpers for the TV and phone views (S08, S10).
// Every cue is synthesized at runtime with the Web Audio API: no audio files ship with
// the game. One shared AudioContext is created lazily on the first host gesture
// (`unlock()`), and a missing, blocked or muted context turns every cue into a no-op.

export const MUTE_STORAGE_KEY = 'kvizeris.muted';

/** The warning cue plays with 5 s left; the ticks at 3, 2 and 1 s. */
export const WARNING_AT_MS = 5_000;
export const PULSE_AT_MS = 3_000;

export type CueName = 'warning' | 'tick' | 'finalbeep' | 'success' | 'fail' | 'fanfare';
export type RevealCue = 'success' | 'fail' | null;
export type TimerLevel = 'accent' | 'timer' | 'wrong';

/** Minimum gap between two `answerIn` blips (S10). */
export const ANSWER_IN_GAP_MS = 150;

const WARNING_SECONDS = WARNING_AT_MS / 1000;
const TICK_SECONDS: readonly number[] = [1, 2, 3];

/**
 * The countdown cue due at the displayed second of `remainingMs`, or null.
 * The TV shows `Math.ceil(remainingMs / 1000)`, so the warning covers the whole 5 s
 * second and each tick covers the seconds 3, 2 and 1; more than 5 s left is silent.
 * Callers fire a cue once per displayed second.
 */
export function cueFor(remainingMs: number, durationMs: number): CueName | null {
  if (remainingMs <= 0) return null;
  // More time left than the round lasts means the countdown has not started yet.
  if (durationMs > 0 && remainingMs > durationMs) return null;
  const secondsLeft = Math.ceil(remainingMs / 1000);
  if (secondsLeft === WARNING_SECONDS) return 'warning';
  if (TICK_SECONDS.includes(secondsLeft)) return 'tick';
  return null;
}

/**
 * The reveal tone: `success` when more than half of the answers were correct, `fail`
 * when none were (nobody answering is also none), and no tone in between.
 */
export function revealCueFor(counts: readonly number[], correctIndex: number): RevealCue {
  let total = 0;
  for (const count of counts) total += count > 0 ? count : 0;
  const correct = counts[correctIndex] ?? 0;
  if (correct <= 0) return 'fail';
  if (correct * 2 > total) return 'success';
  return null;
}

/**
 * The timer colour level: `accent` at the start, `timer` at half time and `wrong` in
 * the last 5 s. The 5 s warning wins over half time on the shortest rounds.
 */
export function timerLevelFor(remainingMs: number, durationMs: number): TimerLevel {
  if (remainingMs <= WARNING_AT_MS) return 'wrong';
  if (durationMs > 0 && remainingMs <= durationMs / 2) return 'timer';
  return 'accent';
}

/**
 * Whether the `answerIn` blip may play at `nowMs`: false inside the 150 ms window after
 * `lastAtMs`, so a burst of answers on the TV becomes a single blip. `null` means the
 * blip has not played yet.
 */
export function answerInAllowed(lastAtMs: number | null, nowMs: number): boolean {
  if (lastAtMs === null) return true;
  return nowMs - lastAtMs >= ANSWER_IN_GAP_MS;
}

// Mute state -------------------------------------------------------------

// Used only when localStorage is unavailable or refuses the write.
let memoryMuted = false;

function storage(): Storage | null {
  try {
    // Tests and non-browser hosts have no window; the in-memory state covers them.
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Whether sound is muted; the stored value wins, default unmuted (false). */
export function isMuted(): boolean {
  const store = storage();
  if (store === null) return memoryMuted;
  try {
    return store.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return memoryMuted;
  }
}

/** Stores the mute toggle under `kvizeris.muted`; never touches the AudioContext. */
export function setMuted(muted: boolean): void {
  memoryMuted = muted;
  const store = storage();
  if (store === null) return;
  try {
    store.setItem(MUTE_STORAGE_KEY, muted ? 'true' : 'false');
  } catch {
    // Storage refused the write; the in-memory state still applies to this page.
  }
}

// Audio context ----------------------------------------------------------

type AudioContextConstructor = new () => AudioContext;

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (context !== null) return context;
  try {
    const scope = globalThis as unknown as {
      AudioContext?: AudioContextConstructor;
      webkitAudioContext?: AudioContextConstructor;
    };
    const Constructor = scope.AudioContext ?? scope.webkitAudioContext;
    if (Constructor === undefined) return null;
    context = new Constructor();
  } catch {
    context = null;
  }
  return context;
}

/**
 * Creates and resumes the shared AudioContext. Call it from a user gesture (the TV's
 * `Pradėti žaidimą` click or the mute button), never on page load.
 */
export function unlock(): void {
  try {
    const ctx = audioContext();
    if (ctx !== null && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // The browser refused to resume; the cues stay silent.
      });
    }
  } catch {
    // Audio is unavailable in this browser; the game still works without sound.
  }
}

// Cues -------------------------------------------------------------------

interface ToneSpec {
  /** Frequency in Hz. */
  frequency: number;
  /** When set, the tone sweeps to this frequency over its duration (S10 whooshes). */
  toFrequency?: number;
  /** Start offset in seconds from the cue start. */
  offset: number;
  /** Tone length in seconds. */
  duration: number;
  type?: OscillatorType;
  gain?: number;
}

const TONE_GAIN = 0.16;
const ATTACK_SECONDS = 0.015;

/** Schedules envelope-shaped oscillator tones; every failure is swallowed. */
function playTones(tones: readonly ToneSpec[]): void {
  if (isMuted()) return;
  try {
    const ctx = context;
    if (ctx === null || ctx.state !== 'running') return;
    const cueStart = ctx.currentTime + 0.01;
    for (const tone of tones) {
      const start = cueStart + tone.offset;
      const end = start + tone.duration;
      const attack = Math.min(ATTACK_SECONDS, tone.duration / 3);

      const oscillator = ctx.createOscillator();
      oscillator.type = tone.type ?? 'sine';
      oscillator.frequency.setValueAtTime(tone.frequency, start);
      if (tone.toFrequency !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(tone.toFrequency, end);
      }

      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(tone.gain ?? TONE_GAIN, start + attack);
      envelope.gain.exponentialRampToValueAtTime(0.0001, end);

      oscillator.connect(envelope);
      envelope.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  } catch {
    // A failing audio graph must never break the game.
  }
}

/** One mid tone when 5 s remain, lower and longer than a tick. */
export function warning(): void {
  playTones([{ frequency: 660, offset: 0, duration: 0.3, type: 'triangle', gain: 0.2 }]);
}

/** One short high click for each of the last three seconds. */
export function tick(): void {
  playTones([{ frequency: 1040, offset: 0, duration: 0.07, type: 'square', gain: 0.09 }]);
}

/** One bright tone for a majority-correct reveal. */
export function success(): void {
  playTones([{ frequency: 880, offset: 0, duration: 0.4, type: 'triangle', gain: 0.2 }]);
}

/** One low tone for a reveal where none were correct. */
export function fail(): void {
  playTones([{ frequency: 196, offset: 0, duration: 0.45, type: 'sawtooth', gain: 0.12 }]);
}

/** A richer three-note fanfare for the finished podium (S10). */
export function fanfare(): void {
  playTones([
    { frequency: 523.25, offset: 0, duration: 0.18, type: 'triangle', gain: 0.18 },
    { frequency: 659.25, offset: 0.16, duration: 0.18, type: 'triangle', gain: 0.18 },
    // The third note holds, with an octave and a fifth underneath to make it fuller.
    { frequency: 783.99, offset: 0.32, duration: 0.7, type: 'triangle', gain: 0.22 },
    { frequency: 1046.5, offset: 0.32, duration: 0.7, type: 'triangle', gain: 0.1 },
    { frequency: 392, offset: 0.32, duration: 0.7, type: 'sine', gain: 0.09 },
  ]);
}

/** A length of time since the last blip, or null before the first one (S10). */
let lastAnswerInAt: number | null = null;

/** One short blip when a player answers on the TV; throttled to one per 150 ms (S10). */
export function answerIn(): void {
  const now = Date.now();
  if (!answerInAllowed(lastAnswerInAt, now)) return;
  lastAnswerInAt = now;
  playTones([{ frequency: 1245, offset: 0, duration: 0.06, type: 'sine', gain: 0.08 }]);
}

/** A rising whoosh when a question opens (S10). */
export function roundStart(): void {
  playTones([
    { frequency: 220, toFrequency: 880, offset: 0, duration: 0.28, type: 'triangle', gain: 0.1 },
    { frequency: 330, toFrequency: 1320, offset: 0.05, duration: 0.24, type: 'sine', gain: 0.07 },
  ]);
}

/** A longer beep on the last second of the countdown (S10). */
export function finalBeep(): void {
  playTones([
    { frequency: 784, offset: 0, duration: 0.55, type: 'triangle', gain: 0.2 },
    { frequency: 1046.5, offset: 0, duration: 0.55, type: 'sine', gain: 0.08 },
  ]);
}

/** A falling whoosh when the scoreboard appears (S10). */
export function scoreboard(): void {
  playTones([
    { frequency: 880, toFrequency: 330, offset: 0, duration: 0.26, type: 'triangle', gain: 0.1 },
    { frequency: 587.33, offset: 0.16, duration: 0.2, type: 'triangle', gain: 0.08 },
  ]);
}

/** A quiet tick during the score count-up (S10). */
export function pointTick(): void {
  playTones([{ frequency: 1568, offset: 0, duration: 0.03, type: 'square', gain: 0.035 }]);
}

/** A held chord on the fibbage reveal (S10). */
export function fibReveal(): void {
  playTones([
    { frequency: 440, offset: 0, duration: 0.6, type: 'triangle', gain: 0.12 },
    { frequency: 554.37, offset: 0, duration: 0.6, type: 'triangle', gain: 0.1 },
    { frequency: 659.25, offset: 0, duration: 0.6, type: 'triangle', gain: 0.1 },
  ]);
}

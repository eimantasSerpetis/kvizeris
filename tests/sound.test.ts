import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MUTE_STORAGE_KEY,
  cueFor,
  fail,
  fanfare,
  isMuted,
  revealCueFor,
  setMuted,
  success,
  tick,
  timerLevelFor,
  unlock,
  warning,
} from '../src/web/shared/sound.js';

describe('cueFor', () => {
  it('plays nothing with more than 5 s left', () => {
    expect(cueFor(20_000, 20_000)).toBeNull();
    expect(cueFor(6_000, 20_000)).toBeNull();
    expect(cueFor(5_001, 20_000)).toBeNull();
  });

  it('gives the warning at 5 s remaining and nothing at the 4 s mark', () => {
    expect(cueFor(5_000, 20_000)).toBe('warning');
    expect(cueFor(4_999, 20_000)).toBe('warning');
    expect(cueFor(4_001, 20_000)).toBe('warning');
    expect(cueFor(4_000, 20_000)).toBeNull();
  });

  it('ticks at 3, 2 and 1 s remaining', () => {
    expect(cueFor(3_001, 20_000)).toBeNull();
    expect(cueFor(3_000, 20_000)).toBe('tick');
    expect(cueFor(2_500, 20_000)).toBe('tick');
    expect(cueFor(2_000, 20_000)).toBe('tick');
    expect(cueFor(1_000, 20_000)).toBe('tick');
    expect(cueFor(1, 20_000)).toBe('tick');
  });

  it('stays silent at or past the deadline and beyond the round length', () => {
    expect(cueFor(0, 20_000)).toBeNull();
    expect(cueFor(-500, 20_000)).toBeNull();
    expect(cueFor(25_000, 20_000)).toBeNull();
  });
});

describe('revealCueFor', () => {
  it('plays success only when more than half of the answers were correct', () => {
    expect(revealCueFor([3, 1, 0, 0], 0)).toBe('success');
    expect(revealCueFor([1, 0, 0, 0], 0)).toBe('success');
    // Exactly half is not a majority.
    expect(revealCueFor([1, 1, 0, 0], 0)).toBeNull();
    expect(revealCueFor([2, 2, 1, 1], 0)).toBeNull();
  });

  it('plays fail when none of the answers were correct', () => {
    expect(revealCueFor([0, 2, 1, 0], 0)).toBe('fail');
    expect(revealCueFor([0, 0, 0, 0], 0)).toBe('fail');
  });
});

describe('timerLevelFor', () => {
  it('is accent until half time, timer at half time and wrong at 5 s remaining', () => {
    expect(timerLevelFor(20_000, 20_000)).toBe('accent');
    expect(timerLevelFor(10_001, 20_000)).toBe('accent');
    expect(timerLevelFor(10_000, 20_000)).toBe('timer');
    expect(timerLevelFor(5_001, 20_000)).toBe('timer');
    expect(timerLevelFor(5_000, 20_000)).toBe('wrong');
    expect(timerLevelFor(1_000, 20_000)).toBe('wrong');
  });

  it('follows the chosen round length and lets the 5 s warning win over half time', () => {
    expect(timerLevelFor(22_501, 45_000)).toBe('accent');
    expect(timerLevelFor(22_500, 45_000)).toBe('timer');
    expect(timerLevelFor(5_500, 10_000)).toBe('accent');
    expect(timerLevelFor(5_000, 10_000)).toBe('wrong');
    expect(timerLevelFor(0, 10_000)).toBe('wrong');
  });
});

describe('mute toggle without an AudioContext', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setMuted(false);
  });

  it('toggles in memory when there is no storage', () => {
    expect(isMuted()).toBe(false);
    setMuted(true);
    expect(isMuted()).toBe(true);
    setMuted(false);
    expect(isMuted()).toBe(false);
  });

  it('persists under kvizeris.muted and reads the stored value back', () => {
    const store = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    vi.stubGlobal('window', { localStorage });

    expect(isMuted()).toBe(false);
    setMuted(true);
    expect(store.get(MUTE_STORAGE_KEY)).toBe('true');
    expect(isMuted()).toBe(true);
    setMuted(false);
    expect(store.get(MUTE_STORAGE_KEY)).toBe('false');
    expect(isMuted()).toBe(false);
  });

  it('keeps working when storage throws', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    setMuted(true);
    expect(isMuted()).toBe(true);
    setMuted(false);
    expect(isMuted()).toBe(false);
  });

  it('keeps unlock and every cue a silent no-op without an AudioContext', () => {
    expect(() => {
      unlock();
      warning();
      tick();
      success();
      fail();
      fanfare();
    }).not.toThrow();
  });
});

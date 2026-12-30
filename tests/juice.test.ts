import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_PARTICLES,
  prefersReducedMotion,
  spawnParticles,
  stepParticles,
  type Particle,
} from '../src/web/shared/particles.js';
import {
  ANSWER_IN_GAP_MS,
  answerIn,
  answerInAllowed,
  fibReveal,
  finalBeep,
  pointTick,
  roundStart,
  scoreboard,
} from '../src/web/shared/sound.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const COLORS = ['#6c4ce0', '#35c6e8'] as const;

/** Deterministic replacement for Math.random so bursts are reproducible. */
function fixedRandom(value = 0.5): () => number {
  return () => value;
}

describe('spawnParticles', () => {
  it('caps the live field at MAX_PARTICLES and adds nothing once it is full', () => {
    const live: Particle[] = [];
    const added = spawnParticles(live, {
      shape: 'confetti',
      count: 250,
      x: 400,
      y: 300,
      colors: COLORS,
      reducedMotion: false,
      random: fixedRandom(),
    });
    expect(added).toBe(MAX_PARTICLES);
    expect(live).toHaveLength(MAX_PARTICLES);

    const extra = spawnParticles(live, {
      shape: 'strip',
      count: 20,
      x: 400,
      y: 0,
      colors: COLORS,
      reducedMotion: false,
      random: fixedRandom(),
    });
    expect(extra).toBe(0);
    expect(live).toHaveLength(MAX_PARTICLES);
  });

  it('only adds as many particles as the field has room for', () => {
    const live: Particle[] = [];
    spawnParticles(live, {
      shape: 'spark',
      count: 150,
      x: 10,
      y: 10,
      colors: COLORS,
      reducedMotion: false,
      random: fixedRandom(),
    });
    const added = spawnParticles(live, {
      shape: 'confetti',
      count: 150,
      x: 10,
      y: 10,
      colors: COLORS,
      reducedMotion: false,
      random: fixedRandom(),
    });
    expect(added).toBe(MAX_PARTICLES - 150);
    expect(live).toHaveLength(MAX_PARTICLES);
  });

  it('creates no particle at all when reduced motion is requested', () => {
    const live: Particle[] = [];
    const added = spawnParticles(live, {
      shape: 'confetti',
      count: 90,
      x: 400,
      y: 300,
      colors: COLORS,
      reducedMotion: true,
      random: fixedRandom(),
    });
    expect(added).toBe(0);
    expect(live).toHaveLength(0);
  });

  it('reads the reduced-motion query when no explicit gate is passed', () => {
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: true }),
    });
    const live: Particle[] = [];
    expect(
      spawnParticles(live, {
        shape: 'spark',
        count: 5,
        x: 0,
        y: 0,
        colors: COLORS,
        random: fixedRandom(),
      }),
    ).toBe(0);
    expect(live).toHaveLength(0);
  });
});

describe('stepParticles', () => {
  it('removes finished particles and keeps the living ones', () => {
    const live: Particle[] = [];
    spawnParticles(live, {
      shape: 'spark',
      count: 6,
      x: 100,
      y: 100,
      colors: COLORS,
      reducedMotion: false,
      random: fixedRandom(0),
    });
    // Sparks live between 0.4 and 0.8 s: after one second every one of them is done.
    for (let frame = 0; frame < 60; frame += 1) stepParticles(live, 0.02);
    expect(live).toHaveLength(0);
  });

  it('moves a particle under gravity and clears it when its life ends', () => {
    const live: Particle[] = [
      {
        shape: 'confetti',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        gravity: 600,
        drag: 0,
        size: 10,
        color: '#6c4ce0',
        alpha: 1,
        rotation: 0,
        spin: 0,
        life: 0.5,
        maxLife: 0.5,
      },
    ];
    stepParticles(live, 0.05);
    expect(live).toHaveLength(1);
    expect(live[0].y).toBeGreaterThan(0);
    for (let frame = 0; frame < 14; frame += 1) stepParticles(live, 0.05);
    expect(live).toHaveLength(0);
  });
});

describe('prefersReducedMotion', () => {
  it('is false without a browser media query', () => {
    expect(prefersReducedMotion()).toBe(false);
  });

  it('follows the prefers-reduced-motion query', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('survives a matchMedia that throws', () => {
    vi.stubGlobal('window', {
      matchMedia: () => {
        throw new Error('unsupported');
      },
    });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('answerInAllowed', () => {
  it('throttles the answer blip to one per 150 ms', () => {
    expect(ANSWER_IN_GAP_MS).toBe(150);
    expect(answerInAllowed(null, 1_000)).toBe(true);
    expect(answerInAllowed(1_000, 1_000)).toBe(false);
    expect(answerInAllowed(1_000, 1_100)).toBe(false);
    expect(answerInAllowed(1_000, 1_149)).toBe(false);
    expect(answerInAllowed(1_000, 1_150)).toBe(true);
    expect(answerInAllowed(1_000, 2_000)).toBe(true);
  });
});

describe('S10 cues without an AudioContext', () => {
  it('keeps every new cue a silent no-op', () => {
    expect(() => {
      answerIn();
      roundStart();
      finalBeep();
      scoreboard();
      pointTick();
      fibReveal();
    }).not.toThrow();
  });
});

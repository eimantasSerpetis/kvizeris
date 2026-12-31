import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { phoneVoteGridClass } from '../src/web/phone/phone.js';
import { fibRevealListClass, voteGridClass } from '../src/web/tv/tv.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readText(relativePath: string): string {
  return readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

const css = readText('src/web/style.css');
const tvSource = readText('src/web/tv/tv.ts');
const phoneSource = readText('src/web/phone/phone.ts');

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb: RGB): number {
  const [r, g, b] = rgb.map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: RGB, other: RGB): number {
  const a = luminance(one);
  const b = luminance(other);
  const [high, low] = a > b ? [a, b] : [b, a];
  return (high + 0.05) / (low + 0.05);
}

function mix(first: RGB, second: RGB, shareOfFirst: number): RGB {
  return [
    first[0] * shareOfFirst + second[0] * (1 - shareOfFirst),
    first[1] * shareOfFirst + second[1] * (1 - shareOfFirst),
    first[2] * shareOfFirst + second[2] * (1 - shareOfFirst),
  ];
}

function over(foreground: RGB, alpha: number, background: RGB): RGB {
  return [
    foreground[0] * alpha + background[0] * (1 - alpha),
    foreground[1] * alpha + background[1] * (1 - alpha),
    foreground[2] * alpha + background[2] * (1 - alpha),
  ];
}

function cssVar(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (match === null) throw new Error(`missing CSS variable --${name}`);
  return match[1]!;
}

interface CssRule {
  selectors: string[];
  /** Declarations normalised to `property: value` pairs joined by `; `. */
  body: string;
}

/** Every declaration as `property: value`, so a missing space after the colon still matches. */
function normaliseBody(body: string): string {
  return body
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const colon = part.indexOf(':');
      if (colon < 0) return part;
      return `${part.slice(0, colon).trim()}: ${part.slice(colon + 1).replace(/\s+/g, ' ').trim()}`;
    })
    .join('; ');
}

/**
 * B054: a whitespace-tolerant view of the stylesheet, so reformatting `style.css` (a Prettier
 * pass, a line break inside a selector list, a longer or shorter indentation) never fails
 * these assertions while the CSS itself is still correct.
 */
const cssRules: CssRule[] = [
  ...css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/([^{}]+)\{([^{}]*)\}/g),
].map((match) => ({
  selectors: match[1]!.split(',').map((part) => part.replace(/\s+/g, ' ').trim()),
  body: normaliseBody(match[2]!),
}));

/** Declarations of the rule whose selector list contains `selector`. */
function ruleBody(selector: string): string {
  const wanted = selector.replace(/\s+/g, ' ').trim();
  const rule = cssRules.find((entry) => entry.selectors.includes(wanted));
  if (rule === undefined) throw new Error(`missing CSS rule ${selector}`);
  return rule.body;
}

describe('S15 vote layout (B013)', () => {
  it('switches the TV and phone vote grids to dense columns as options grow', () => {
    expect(voteGridClass(4)).toBe('answer-grid tv-answers vote-grid');
    expect(voteGridClass(5)).toBe('answer-grid tv-answers vote-grid vote-grid-3');
    expect(voteGridClass(9)).toBe('answer-grid tv-answers vote-grid vote-grid-3');
    expect(voteGridClass(10)).toBe('answer-grid tv-answers vote-grid vote-grid-4');
    expect(voteGridClass(16)).toBe('answer-grid tv-answers vote-grid vote-grid-4');

    expect(phoneVoteGridClass(4)).toBe('phone-answers');
    expect(phoneVoteGridClass(5)).toBe('phone-answers vote-many');
    expect(phoneVoteGridClass(16)).toBe('phone-answers vote-many');
  });

  it('caps the displayed vote text and defines the dense grids', () => {
    expect(ruleBody('.vote-grid .tile-text')).toContain('-webkit-line-clamp: 2');
    expect(ruleBody('.vote-grid-3')).toContain('repeat(3, minmax(0, 1fr))');
    expect(ruleBody('.vote-grid-4')).toContain('repeat(4, minmax(0, 1fr))');
    // The shared dense-tile rule lists both selectors, so either lookup finds it.
    expect(ruleBody('.vote-grid-3 .answer-tile')).toContain('min-height: 4.5rem');
    expect(ruleBody('.vote-grid-4 .answer-tile')).toContain('min-height: 4.5rem');
    expect(ruleBody('.phone-answers.vote-many')).toContain('repeat(2, minmax(0, 1fr))');
    expect(ruleBody('.phone-answers.vote-many .tile-text')).toContain('-webkit-line-clamp: 2');
    expect(tvSource).toContain(
      'fibVoteOptions.className = voteGridClass(message.options.length);',
    );
    expect(phoneSource).toContain(
      'answerGrid.className = phoneVoteGridClass(vote.options.length);',
    );
  });
});

describe('S15 fibbage reveal for many players (B048)', () => {
  it('caps the lie text and switches a long reveal list to dense columns', () => {
    expect(ruleBody('.fib-option-text')).toContain('-webkit-line-clamp: 2');
    expect(ruleBody('.fib-options-dense')).toContain('repeat(2, minmax(0, 1fr))');
    // The dense rows are smaller than the plain 2rem rows, like `.vote-grid-4`.
    expect(ruleBody('.fib-option')).toContain('font-size: 2rem');
    expect(ruleBody('.fib-options-dense .fib-option')).toContain('font-size: 1.5rem');
    expect(tvSource).toContain(
      'fibRevealOptions.className = fibRevealListClass(current.options.length);',
    );

    // The 15-player cap: a small reveal keeps one column, a 15-player reveal goes dense.
    expect(fibRevealListClass(4)).toBe('fib-options');
    expect(fibRevealListClass(7)).toBe('fib-options');
    expect(fibRevealListClass(8)).toBe('fib-options fib-options-dense');
    expect(fibRevealListClass(16)).toBe('fib-options fib-options-dense');
  });
});

describe('S15 S06 nits (B014)', () => {
  it('drops the unused 400-weight imports and trims the scoreboard row to 28 px', () => {
    expect(css).not.toContain('latin-ext-400.css');
    expect(css).not.toContain('/latin-400.css');
    expect(css).toContain('latin-ext-600.css');
    expect(css).toContain('/latin-800.css');
    expect(ruleBody('.scoreboard-row')).toContain('font-size: 1.75rem');
  });

  it('clamps the lobby QR for 1080p and keeps the join URL in the Inter stack', () => {
    const qr = ruleBody('.qr');
    // S26 shrank the 1080p QR clamp to make room for 15 players and the selector rows.
    expect(qr).toContain('min(34rem, 46vh)');
    expect(qr).toContain('max-width: 100%');
    expect(ruleBody('.join-url')).not.toContain('font-family');
    // B050: the B014 note sits above the block, not above a declaration it no longer covers.
    expect(css).toMatch(/\/\* B014: stays in the Inter stack[^*]*\*\/\s*\.join-url\s*\{/);
  });

  it('guards the F fullscreen key against unavailable fullscreen and key repeat', () => {
    const start = tvSource.indexOf("document.addEventListener('keydown'");
    expect(start).toBeGreaterThan(0);
    const keydownHandler = tvSource.slice(start);
    expect(keydownHandler).toContain('if (!document.fullscreenEnabled) return;');
    expect(keydownHandler).toContain('if (event.repeat) return;');
  });
});

describe('S15 contrast fixes (B015, B019)', () => {
  it('keeps every answer-tile letter badge at 7:1 or better', () => {
    const tile0 = ruleBody('.tile-0 .tile-letter');
    expect(tile0).toContain('color-mix(in srgb, var(--brand) 50%, var(--paper))');
    expect(tile0).toContain('color: var(--ink)');
    expect(ruleBody('.tile-3 .tile-letter')).toContain(
      'color-mix(in srgb, var(--muted) 60%, var(--paper))',
    );

    const ink = hexToRgb(cssVar('ink'));
    const paper = hexToRgb(cssVar('paper'));
    const tile0Bg = mix(hexToRgb(cssVar('brand')), paper, 0.5);
    const tile3Bg = mix(hexToRgb(cssVar('muted')), paper, 0.6);
    expect(contrast(ink, tile0Bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(ink, tile3Bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(ink, hexToRgb(cssVar('accent')))).toBeGreaterThanOrEqual(7);
    expect(contrast(ink, hexToRgb(cssVar('timer')))).toBeGreaterThanOrEqual(7);
  });

  it('keeps the fibbage truth-row vote count at 7:1 or better', () => {
    const truth = ruleBody('.fib-option.is-truth');
    expect(truth).toContain('rgba(47, 191, 113, 0.25)');
    expect(truth).toContain('var(--panel)');
    expect(ruleBody('.fib-option.is-truth .fib-option-votes')).toContain('color: var(--paper)');

    const tinted = over(hexToRgb(cssVar('correct')), 0.25, hexToRgb(cssVar('panel')));
    expect(contrast(tinted, hexToRgb(cssVar('paper')))).toBeGreaterThanOrEqual(7);
    expect(contrast(hexToRgb(cssVar('timer')), hexToRgb(cssVar('panel')))).toBeGreaterThanOrEqual(7);
  });
});

describe('S26 full-width timer bar and shared name rule (D048)', () => {
  it('uses one horizontal bar spanning the screen with level colours and 7:1 contrast', () => {
    const bar = ruleBody('.timer');
    expect(bar).toContain('width: 100%');
    expect(bar).toContain('--timer-color: var(--accent)');
    expect(ruleBody(".timer[data-level='timer']")).toContain('--timer-color: var(--timer)');
    expect(ruleBody(".timer[data-level='wrong']")).toContain(
      'color-mix(in srgb, var(--wrong) 60%, var(--paper))',
    );
    expect(ruleBody('.timer-track')).toContain('background: var(--ink)');
    expect(ruleBody('.timer-progress')).toContain('background: var(--timer-color)');
    const seconds = ruleBody('.timer-value');
    expect(seconds).toContain('background: var(--ink)');
    expect(seconds).toContain('color: var(--paper)');

    // Contrast arithmetic for the fill against the --ink track and the seconds text.
    const ink = hexToRgb(cssVar('ink'));
    const paper = hexToRgb(cssVar('paper'));
    expect(contrast(hexToRgb(cssVar('accent')), ink)).toBeGreaterThanOrEqual(7);
    expect(contrast(hexToRgb(cssVar('timer')), ink)).toBeGreaterThanOrEqual(7);
    expect(contrast(mix(hexToRgb(cssVar('wrong')), paper, 0.6), ink)).toBeGreaterThanOrEqual(7);
    expect(contrast(paper, ink)).toBeGreaterThanOrEqual(7);
  });

  it('keeps the timer pulse out of the reduced-motion path and never scales the bar', () => {
    const guard = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    const pulse = css.indexOf('.timer.timer-pulse .timer-progress');
    expect(guard).toBeGreaterThan(0);
    expect(pulse).toBeGreaterThan(guard);
    expect(css).not.toContain('.timer.timer-pulse {');
    const keyframesStart = css.indexOf('@keyframes timer-pulse');
    const keyframesEnd = css.indexOf('@keyframes', keyframesStart + 10);
    expect(css.slice(keyframesStart, keyframesEnd)).not.toContain('scale(');
  });

  it('shares one one-line ellipsis rule for user names and drops mid-word wrapping', () => {
    const name = ruleBody('.player-name');
    expect(name).not.toContain('overflow-wrap: anywhere');
    expect(name).toContain('min-width: 0');
    expect(name).toContain('overflow: hidden');
    expect(name).toContain('text-overflow: ellipsis');
    expect(name).toContain('white-space: nowrap');
    expect(ruleBody('.fib-option-author')).toContain('text-overflow: ellipsis');
    expect(ruleBody('.player-identity')).toContain('min-width: 0');
    // The audit's 40-character synthetic guard lives in tests/ui/audit.ui.ts.
    expect(tvSource).toContain("name.className = 'player-name';");
    expect(phoneSource).toContain("name.className = 'player-name';");
  });

  it('renders the timer bar on every timed TV screen and keeps the image idle state', () => {
    // S20: the lie and vote screens also carry the fibbage image figure between the
    // prompt and the options; the timer bar stays on every timed TV screen.
    expect(tvSource).toContain(
      'fibLieScreen.append(fibLieTop, fibLieTimer.box, fibLiePrompt, fibLieMedia);',
    );
    expect(tvSource).toContain(
      '    fibVoteTimer.box,\n    fibVoteHeading,\n    fibVotePrompt,\n    fibVoteMedia,\n    fibVoteOptions,',
    );
    expect(tvSource).toContain('fibRevealTimer.box,');
    expect(tvSource).toContain('startFibRevealCountdown();');
    // S26 must-fix 2: the reveal bar reuses the server's protocol constant instead of a
    // local 8000 ms mirror, so it cannot drift from the default in `src/shared/protocol.ts`.
    expect(tvSource).toMatch(/^ {2}FIBREVEAL_DURATION_MS,$/m);
    expect(tvSource).not.toContain('FIB_REVEAL_DISPLAY_MS');
    expect(tvSource).toContain("target.progress.style.width = `${fraction * 100}%`;");
    // S20: `resetTimerIdle` takes the target bar, so the lie timer has the same idle state.
    expect(tvSource).toContain("target.progress.style.width = '0%';");
    expect(tvSource).toContain("target.value.textContent = '–';");
    expect(tvSource).not.toContain('timer-ring');
    expect(tvSource).not.toContain('strokeDashoffset');
  });
});

describe('S15 geografija-602 image URL (B039)', () => {
  it('uses the 1280 px Commons thumbnail form', () => {
    const pack = JSON.parse(readText('data/questions/geografija.json')) as {
      questions: Array<{ id: string; media?: { image?: string } }>;
    };
    const question = pack.questions.find((entry) => entry.id === 'geografija-602');
    expect(question?.media?.image).toBe(
      'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Curonian_Spit_%2854%29.jpg/1280px-Curonian_Spit_%2854%29.jpg',
    );
  });
});

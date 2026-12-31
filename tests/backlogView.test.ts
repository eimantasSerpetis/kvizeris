import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hasOwnPlace } from '../src/web/phone/phone.js';
import {
  isFinalScoreboard,
  questionAwaitsReady,
  scoreboardRemainingMs,
} from '../src/web/tv/tv.js';
import type {
  QuestionMessage,
  ScoreboardMessage,
  StandingEntry,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tvSource = readFileSync(path.join(projectRoot, 'src', 'web', 'tv', 'tv.ts'), 'utf8');

/**
 * The body of one named function in `tv.ts`, brace-matched, so a wiring assertion (B046)
 * checks the code that actually runs instead of a helper in isolation.
 */
function tvFunction(name: string): string {
  const start = tvSource.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`missing function ${name} in tv.ts`);
  const open = tvSource.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < tvSource.length; index += 1) {
    if (tvSource[index] === '{') depth += 1;
    else if (tvSource[index] === '}') {
      depth -= 1;
      if (depth === 0) return tvSource.slice(open, index + 1);
    }
  }
  throw new Error(`unterminated function ${name} in tv.ts`);
}

const IMAGE_URL = 'https://upload.wikimedia.org/wikipedia/commons/1/11/Curonian_Spit_%2854%29.jpg';

const TEXT_QUESTION: QuestionMessage = {
  type: 'question',
  index: 0,
  total: 1,
  questionType: 'multiple_choice',
  prompt: 'Kuri yra Lietuvos sostinė?',
  choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
  endsAt: 20_000,
};

const IMAGE_QUESTION_WAITING: QuestionMessage = {
  type: 'question',
  index: 0,
  total: 1,
  questionType: 'image',
  prompt: 'Kuris kraštovaizdis matomas nuotraukoje?',
  choices: ['Kuršių nerija', 'Žemaitijos parkas'],
  endsAt: null,
  imageUrl: IMAGE_URL,
  imageAlt: 'Kuršių nerijos smėlio kopos',
};

const STANDINGS: StandingEntry[] = [
  { playerId: 'p1', number: 1, nickname: 'Aistė', score: 1000, deltaRank: 0 },
  { playerId: 'p2', number: 2, nickname: 'Bronius', score: 750, deltaRank: 0 },
];

function scoreboard(endsAt: number | null): ScoreboardMessage {
  return { type: 'scoreboard', standings: STANDINGS, endsAt };
}

describe('TV round-start cue on image questions (B040)', () => {
  it('waits for questionReady only when the question has an image and endsAt is null', () => {
    expect(questionAwaitsReady(IMAGE_QUESTION_WAITING)).toBe(true);
    // A text question starts its timer on the frame itself.
    expect(questionAwaitsReady(TEXT_QUESTION)).toBe(false);
    // A TV that reconnected mid-image-question already has the running deadline.
    expect(questionAwaitsReady({ ...IMAGE_QUESTION_WAITING, endsAt: 21_000 })).toBe(false);
    expect(questionAwaitsReady(null)).toBe(false);
  });
});

describe('TV scoreboard countdown (B004)', () => {
  it('computes the remaining time from the frame endsAt instead of a fresh 6 s', () => {
    const message = scoreboard(6_000);
    // A TV reconnecting 2 s into the 6 s countdown shows 4 s left, not 6 s.
    expect(scoreboardRemainingMs(message, 2_000)).toBe(4_000);
    expect(scoreboardRemainingMs(message, 6_000)).toBe(0);
    expect(scoreboardRemainingMs(message, 7_500)).toBe(0);
    // `finished` has no countdown at all.
    expect(scoreboardRemainingMs(scoreboard(null), 2_000)).toBe(0);
  });
});

describe('TV final scoreboard detection (B006, B017)', () => {
  it('recognises the final frame by phase or by its missing countdown', () => {
    // B006: the final scoreboard lands before the finished room frame (phase not yet set).
    expect(isFinalScoreboard(scoreboard(null), 'reveal')).toBe(true);
    // B017: a TV reconnecting at finished gets the scoreboard before the room frame.
    expect(isFinalScoreboard(scoreboard(null), 'lobby')).toBe(true);
    expect(isFinalScoreboard(scoreboard(null), 'finished')).toBe(true);
    // An inter-question scoreboard with a countdown is not the podium.
    expect(isFinalScoreboard(scoreboard(6_000), 'scoreboard')).toBe(false);
    expect(isFinalScoreboard(scoreboard(6_000), 'finished')).toBe(true);
  });
});

describe('phone scoreboard panel for spectators (B007)', () => {
  it('keeps a spectator on the waiting panel, from before standings arrive', () => {
    // A spectator has no row in the standings: never the scoreboard panel.
    expect(hasOwnPlace('p9', null)).toBe(false);
    expect(hasOwnPlace('p9', STANDINGS)).toBe(false);
    // Before the first standings frame lands no place is known.
    expect(hasOwnPlace('p1', null)).toBe(false);
    expect(hasOwnPlace(null, STANDINGS)).toBe(false);
    // A participant with a row shows the scoreboard panel.
    expect(hasOwnPlace('p1', STANDINGS)).toBe(true);
    expect(hasOwnPlace('p2', STANDINGS)).toBe(true);
  });
});

describe('answer button press rule (B018)', () => {
  it('has a single press-bounce rule without the redundant chosen variant', () => {
    const css = readFileSync(path.join(projectRoot, 'src', 'web', 'style.css'), 'utf8');
    expect(css).not.toContain('.answer-button.chosen.is-pressed');
    expect(css).toContain('.answer-button.is-pressed {');
  });
});

describe('TV wiring of the B040/B004/B005 helpers (B046)', () => {
  it('calls the extracted helpers from the screen, questionReady, countdown and progress reset', () => {
    // B040: showScreen asks the helper before firing the round-start cue.
    expect(tvFunction('showScreen')).toContain('!questionAwaitsReady(question)');
    // B040: the image question's cue plays in questionReady instead.
    expect(tvFunction('handleQuestionReady')).toContain('if (waitedForImage) roundStart();');
    // B004: the countdown reads the frame's endsAt, never a fresh 6 s.
    expect(tvFunction('startScoreboardCountdown')).toContain(
      'scoreboardRemainingMs(current, Date.now())',
    );
    // B005: a new question resets the counter to zero and never seeds it from the roster.
    const handleQuestion = tvFunction('handleQuestion');
    expect(handleQuestion).toContain(
      "progress = { type: 'progress', answered: 0, total: 0, answeredIds: [] };",
    );
    expect(handleQuestion).toContain('updateProgressCount();');
  });
});

describe('TV answered counter before the first progress frame (B005, B047)', () => {
  it('starts hidden and only shows a count the server reported', () => {
    expect(tvSource).toContain('answeredCount.hidden = true;');
    expect(tvSource).not.toContain("answeredCount.textContent = 'Atsakė 0 iš 0'");
    const update = tvFunction('updateProgressCount');
    expect(update).toContain('answeredCount.hidden = progress.total === 0');
    expect(update).toContain('Atsakė ${progress.answered} iš ${progress.total}');
  });
});

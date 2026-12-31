import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  Game,
  filterQuestionsByCategory,
  parseStartGameOptions,
  selectClassicQuestions,
  type ClassicQuestion,
  type GameClock,
  type GameEvent,
} from '../src/server/game.js';
import type {
  ProgressMessage,
  QuestionMessage,
  RevealMessage,
  ScoreboardMessage,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Deterministic clock: `set` moves time without firing timers, `advance` fires due ones. */
class FakeClock implements GameClock {
  private time = 0;
  private nextId = 1;
  private readonly timers = new Map<number, { at: number; callback: () => void }>();

  now(): number {
    return this.time;
  }

  setTimer(callback: () => void, delayMs: number): unknown {
    const id = this.nextId;
    this.nextId += 1;
    this.timers.set(id, { at: this.time + delayMs, callback });
    return id;
  }

  clearTimer(handle: unknown): void {
    this.timers.delete(handle as number);
  }

  set(time: number): void {
    this.time = time;
  }

  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      let dueId: number | null = null;
      let dueAt = Number.POSITIVE_INFINITY;
      for (const [id, timer] of this.timers) {
        if (timer.at <= target && timer.at < dueAt) {
          dueId = id;
          dueAt = timer.at;
        }
      }
      if (dueId === null) break;
      const timer = this.timers.get(dueId)!;
      this.timers.delete(dueId);
      this.time = timer.at;
      timer.callback();
    }
    this.time = target;
  }
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

interface Harness {
  game: Game;
  clock: FakeClock;
  questions: QuestionMessage[];
  progress: ProgressMessage[];
  reveals: RevealMessage[];
  scoreboards: ScoreboardMessage[];
  phaseEvents: number;
}

function makeGame(
  questions: ClassicQuestion[],
  players: string[] = ['p1'],
  options: { durationMs?: number; revealMs?: number; scoreboardMs?: number; random?: () => number } = {},
): Harness {
  const clock = new FakeClock();
  const questionsSent: QuestionMessage[] = [];
  const progress: ProgressMessage[] = [];
  const reveals: RevealMessage[] = [];
  const scoreboards: ScoreboardMessage[] = [];
  const harness: Harness = {
    game: null as unknown as Game,
    clock,
    questions: questionsSent,
    progress,
    reveals,
    scoreboards,
    phaseEvents: 0,
  };
  const game = new Game({
    questions,
    clock,
    // An identity random keeps pack and choice order, so these round tests read in order;
    // the shuffle itself is covered with seeded randoms in the S16 round-options tests.
    random: options.random ?? (() => 0.999999),
    questionDurationMs: options.durationMs ?? 20_000,
    revealDurationMs: options.revealMs ?? 5_000,
    scoreboardDurationMs: options.scoreboardMs ?? 6_000,
    onEvent: (event: GameEvent) => {
      if (event.type === 'question') questionsSent.push(event.message);
      else if (event.type === 'progress') progress.push(event.message);
      else if (event.type === 'reveal') reveals.push(event.message);
      else if (event.type === 'scoreboard') scoreboards.push(event.message);
      else harness.phaseEvents += 1;
    },
  });
  harness.game = game;
  game.syncPlayers(
    players.map((playerId, index) => ({
      playerId,
      connected: true,
      number: index + 1,
      nickname: playerId.toUpperCase(),
    })),
  );
  return harness;
}

const QUESTION_A: ClassicQuestion = {
  id: 'geografija-001',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'easy',
  type: 'multiple_choice',
  prompt: 'Kuri yra Lietuvos sostinė?',
  answers: ['Vilnius'],
  choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
};

const QUESTION_B: ClassicQuestion = {
  id: 'istorija-002',
  category: 'istorija',
  categoryLabel: 'Istorija',
  difficulty: 'medium',
  type: 'true_false',
  prompt: 'Vilnius buvo Lietuvos Didžiosios Kunigaikštystės sostinė.',
  answers: ['Tiesa'],
  choices: ['Tiesa', 'Netiesa'],
};

/** A second geography question, so a category filter can keep more than one. */
const QUESTION_C: ClassicQuestion = {
  id: 'geografija-002',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'easy',
  type: 'multiple_choice',
  prompt: 'Kuri upė teka pro Kauną?',
  answers: ['Nemunas'],
  choices: ['Nemunas', 'Minija', 'Venta', 'Šventoji'],
};

function correctChoice(question: ClassicQuestion, message: QuestionMessage): number {
  return message.choices.indexOf(question.answers[0] ?? '');
}

describe('classic question selection', () => {
  it('keeps only multiple_choice and true_false questions in pack order', () => {
    const packs = [
      {
        categories: { geografija: 'Geografija' },
        questions: [
          { id: 'a', category: 'geografija', difficulty: 'easy', type: 'multiple_choice', prompt: 'P1', answers: ['T1'], choices: ['T1', 'T2', 'T3', 'T4'] },
          { id: 'f1', category: 'geografija', difficulty: 'easy', type: 'fibbage', prompt: '___', answers: ['x'] },
          { id: 'b', category: 'geografija', difficulty: 'medium', type: 'true_false', prompt: 'P2', answers: ['Tiesa'], choices: ['Tiesa', 'Netiesa'] },
          { id: 'broken', category: 'geografija', difficulty: 'easy', type: 'multiple_choice', prompt: 'P3', answers: ['missing'], choices: ['one', 'two'] },
          { id: 'dup', category: 'geografija', difficulty: 'easy', type: 'multiple_choice', prompt: 'P3d', answers: ['A'], choices: ['A', 'A', 'B', 'C'] },
          { id: 'nocat', difficulty: 'easy', type: 'multiple_choice', prompt: 'P3n', answers: ['A'], choices: ['A', 'B'] },
        ],
      },
      {
        categories: { istorija: 'Istorija' },
        questions: [
          { id: 'c', category: 'istorija', difficulty: 'hard', type: 'multiple_choice', prompt: 'P4', answers: ['Teisingas'], choices: ['Klaida', 'Teisingas'] },
        ],
      },
    ];
    const selected = selectClassicQuestions(packs);
    expect(selected.map((question) => question.id)).toEqual(['a', 'b', 'c']);
    expect(selected.map((question) => question.type)).toEqual([
      'multiple_choice',
      'true_false',
      'multiple_choice',
    ]);
    // Each question carries its pack category slug and the Lithuanian label.
    expect(selected.map((question) => question.category)).toEqual([
      'geografija',
      'geografija',
      'istorija',
    ]);
    expect(selected[0]?.categoryLabel).toBe('Geografija');
    expect(selected[2]?.categoryLabel).toBe('Istorija');
  });

  it('skips the fibbage questions of the seed pack', () => {
    const seedPack = JSON.parse(
      readFileSync(path.join(projectRoot, 'tests', 'fixtures', 'questions', 'lt-basics.json'), 'utf8'),
    ) as { categories: Record<string, string>; questions: unknown[] };
    const selected = selectClassicQuestions([seedPack]);
    expect(selected.map((question) => question.id)).toEqual([
      'geografija-001',
      'geografija-002',
      'istorija-001',
      'istorija-002',
    ]);
    expect(selected.some((question) => (question.type as string) === 'fibbage')).toBe(false);
    // The Lithuanian labels come from the pack's categories map.
    expect(selected.map((question) => question.categoryLabel)).toEqual([
      'Geografija',
      'Geografija',
      'Istorija',
      'Istorija',
    ]);
  });
});

describe('classic round state machine', () => {
  it('starts only from the lobby and only with a classic question', () => {
    const empty = makeGame([]);
    expect(empty.game.start()).toBe(false);
    expect(empty.game.phase).toBe('lobby');
    expect(empty.questions).toHaveLength(0);

    const ready = makeGame([QUESTION_A]);
    expect(ready.game.start()).toBe(true);
    expect(ready.game.start()).toBe(false);
    expect(ready.game.phase).toBe('question');
  });

  it('scores 1000 at t=0, 500 at the deadline and 0 for a wrong choice', () => {
    const fast = makeGame([QUESTION_A], ['p1']);
    fast.game.start();
    const fastQuestion = fast.questions[0]!;
    expect(fastQuestion.index).toBe(0);
    expect(fastQuestion.total).toBe(1);
    expect(fastQuestion.questionType).toBe('multiple_choice');
    expect(fastQuestion.endsAt).toBe(20_000);
    expect('correctIndex' in fastQuestion).toBe(false);
    expect(fast.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, fastQuestion))).toBe(true);
    expect(fast.reveals[0]?.points.p1).toBe(1000);
    expect(fast.game.scoreOf('p1')).toBe(1000);

    const deadline = makeGame([QUESTION_A], ['p1']);
    deadline.game.start();
    const deadlineQuestion = deadline.questions[0]!;
    deadline.clock.set(deadlineQuestion.endsAt!);
    expect(deadline.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, deadlineQuestion))).toBe(true);
    expect(deadline.reveals[0]?.points.p1).toBe(500);
    expect(deadline.game.scoreOf('p1')).toBe(500);

    const wrong = makeGame([QUESTION_A], ['p1']);
    wrong.game.start();
    const wrongQuestion = wrong.questions[0]!;
    const correct = correctChoice(QUESTION_A, wrongQuestion);
    expect(wrong.game.submitAnswer('p1', 0, (correct + 1) % wrongQuestion.choices.length)).toBe(true);
    expect(wrong.reveals[0]?.points.p1).toBe(0);
    expect(wrong.game.scoreOf('p1')).toBe(0);
  });

  it('keeps the first answer and first score when the same player answers twice', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    const correct = correctChoice(QUESTION_A, question);
    const wrong = (correct + 1) % question.choices.length;

    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(true);
    harness.clock.set(10_000);
    expect(harness.game.submitAnswer('p1', 0, wrong)).toBe(false);
    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(false);
    expect(harness.game.submitAnswer('p2', 0, correct)).toBe(true);

    expect(harness.game.phase).toBe('reveal');
    const reveal = harness.reveals[0]!;
    expect(reveal.points.p1).toBe(1000);
    expect(reveal.points.p2).toBe(750);
    expect(reveal.counts[correct]).toBe(2);
    expect(reveal.counts[wrong]).toBe(0);
    expect(harness.game.scoreOf('p1')).toBe(1000);
    expect(harness.game.scoreOf('p2')).toBe(750);
    expect(harness.progress).toEqual([
      { type: 'progress', answered: 0, total: 2, answeredIds: [] },
      { type: 'progress', answered: 1, total: 2, answeredIds: ['p1'] },
      { type: 'progress', answered: 2, total: 2, answeredIds: ['p1', 'p2'] },
    ]);
  });

  it('emits progress right after the question when a question opens', () => {
    const events: GameEvent[] = [];
    const clock = new FakeClock();
    const game = new Game({
      questions: [QUESTION_A],
      clock,
      random: () => 0.42,
      questionDurationMs: 20_000,
      revealDurationMs: 5_000,
      onEvent: (event) => events.push(event),
    });
    game.syncPlayers([
      { playerId: 'p1', connected: true, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'P2' },
    ]);
    expect(game.start()).toBe(true);
    expect(events.map((event) => event.type)).toEqual(['question', 'progress', 'phase']);
    expect(events[1]).toEqual({
      type: 'progress',
      message: { type: 'progress', answered: 0, total: 2, answeredIds: [] },
    });
  });

  it('ignores late answers, answers in reveal and answers with bad indexes', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    const correct = correctChoice(QUESTION_A, question);

    expect(harness.game.submitAnswer('p1', 1, correct)).toBe(false);
    expect(harness.game.submitAnswer('p1', 0, 99)).toBe(false);
    expect(harness.game.submitAnswer('p1', 0, -1)).toBe(false);
    expect(harness.game.submitAnswer('p1', 0, 1.5)).toBe(false);
    expect(harness.game.submitAnswer('p1', 0, '0')).toBe(false);
    // Only the progress frame sent when the question opened; rejected answers add none.
    expect(harness.progress).toEqual([
      { type: 'progress', answered: 0, total: 2, answeredIds: [] },
    ]);

    harness.clock.set(question.endsAt! + 1);
    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(false);
    harness.clock.advance(1);
    expect(harness.game.phase).toBe('reveal');
    // Absent players are listed with 0 points.
    expect(harness.reveals[0]?.points).toEqual({ p1: 0, p2: 0 });

    expect(harness.game.submitAnswer('p2', 0, correct)).toBe(false);
    expect(harness.game.scoreOf('p2')).toBe(0);
    expect(harness.reveals).toHaveLength(1);
  });

  it('ends the question early once every connected player has answered', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    const correct = correctChoice(QUESTION_A, question);

    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(true);
    expect(harness.game.phase).toBe('question');
    expect(harness.reveals).toHaveLength(0);
    expect(harness.progress[0]).toEqual({ type: 'progress', answered: 0, total: 2, answeredIds: [] });
    expect(harness.progress[1]).toEqual({
      type: 'progress',
      answered: 1,
      total: 2,
      answeredIds: ['p1'],
    });

    harness.clock.set(1_000);
    expect(harness.game.submitAnswer('p2', 0, (correct + 1) % question.choices.length)).toBe(true);
    expect(harness.game.phase).toBe('reveal');
    expect(harness.reveals).toHaveLength(1);

    // The question timer was cancelled: no second reveal before the 5 s are over.
    harness.clock.advance(4_000);
    expect(harness.game.phase).toBe('reveal');
    harness.clock.advance(1_000);
    // After the reveal the scoreboard runs for 6 s before the next question.
    expect(harness.game.phase).toBe('scoreboard');
    harness.clock.advance(5_999);
    expect(harness.game.phase).toBe('scoreboard');
    harness.clock.advance(1);
    expect(harness.game.phase).toBe('question');
    expect(harness.questions[1]?.index).toBe(1);
  });

  it('keeps the points of a player who disconnected before the deadline', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    const correct = correctChoice(QUESTION_A, question);

    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(true);
    harness.game.syncPlayers([
      { playerId: 'p1', connected: false, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'P2' },
    ]);
    harness.clock.set(10_000);
    expect(harness.game.submitAnswer('p2', 0, correct)).toBe(true);

    expect(harness.game.phase).toBe('reveal');
    const reveal = harness.reveals[0]!;
    expect(reveal.points.p1).toBe(1000);
    expect(reveal.points.p2).toBe(750);
    expect(reveal.counts[correct]).toBe(2);
    expect(harness.game.scoreOf('p1')).toBe(1000);
  });

  it('drops departed players from the reveal points', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    expect(harness.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, question))).toBe(true);

    // p2 leaves the roster: p1 has answered, so the question closes and p2 is gone.
    harness.game.syncPlayers([{ playerId: 'p1', connected: true, number: 1, nickname: 'P1' }]);
    expect(harness.game.phase).toBe('reveal');
    expect(harness.reveals[0]?.points).toEqual({ p1: 1000 });
    expect(harness.game.scoreOf('p2')).toBe(0);
  });

  it('ends the question when the last unanswered connected player drops', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    expect(harness.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, question))).toBe(true);
    expect(harness.game.phase).toBe('question');

    harness.game.syncPlayers([
      { playerId: 'p1', connected: true, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: false, number: 2, nickname: 'P2' },
    ]);
    expect(harness.game.phase).toBe('reveal');
    expect(harness.reveals[0]?.points.p1).toBe(1000);
  });

  it('advances through every question with a scoreboard between them and ends in finished', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1']);
    harness.game.start();
    expect(harness.game.phase).toBe('question');

    harness.clock.advance(20_000);
    expect(harness.game.phase).toBe('reveal');
    expect(harness.game.currentQuestion).toBeNull();
    expect(harness.game.currentReveal?.index).toBe(0);

    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('scoreboard');
    expect(harness.game.currentScoreboard?.standings).toHaveLength(1);
    expect(harness.scoreboards).toHaveLength(1);

    harness.clock.advance(6_000);
    expect(harness.game.phase).toBe('question');
    expect(harness.questions).toHaveLength(2);
    expect(harness.questions[1]?.index).toBe(1);
    expect(harness.questions[1]?.total).toBe(2);
    expect(harness.questions[1]?.questionType).toBe('true_false');

    harness.clock.advance(20_000);
    expect(harness.game.phase).toBe('reveal');
    expect(harness.reveals).toHaveLength(2);
    expect(harness.reveals[1]?.index).toBe(1);

    // No scoreboard phase after the last reveal: the podium follows directly.
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.game.currentQuestion).toBeNull();
    expect(harness.game.currentReveal).toBeNull();
    expect(harness.game.currentScoreboard?.standings).toHaveLength(1);
    expect(harness.scoreboards).toHaveLength(2);
    expect(harness.phaseEvents).toBe(6);
  });

  it('shuffles choices as a permutation and keeps the correct choice at correctIndex', () => {
    for (const seed of [1, 2, 3, 7, 42, 99]) {
      const harness = makeGame([QUESTION_A], ['p1'], { random: seededRandom(seed) });
      harness.game.start();
      const message = harness.questions[0]!;
      expect([...message.choices].sort()).toEqual([...QUESTION_A.choices].sort());
      expect('correctIndex' in message).toBe(false);

      const correct = correctChoice(QUESTION_A, message);
      expect(correct).toBeGreaterThanOrEqual(0);
      expect(harness.game.submitAnswer('p1', 0, correct)).toBe(true);

      const reveal = harness.reveals[0]!;
      expect(reveal.choices).toEqual(message.choices);
      expect(reveal.correctIndex).toBe(correct);
      expect(reveal.choices[reveal.correctIndex]).toBe(QUESTION_A.answers[0]);
    }
  });
});

describe('scoreboard, podium and play again', () => {
  function wrongChoice(question: ClassicQuestion, message: QuestionMessage): number {
    const correct = correctChoice(question, message);
    return (correct + 1) % message.choices.length;
  }

  it('sorts standings by score then number and gives deltaRank after an overtake', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1', 'p2']);
    harness.game.start();
    const questionOne = harness.questions[0]!;
    const correctOne = correctChoice(QUESTION_A, questionOne);

    // Question 1: p1 is faster (1000) than p2 (750).
    expect(harness.game.submitAnswer('p1', 0, correctOne)).toBe(true);
    harness.clock.set(10_000);
    expect(harness.game.submitAnswer('p2', 0, correctOne)).toBe(true);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('scoreboard');
    expect(harness.scoreboards).toHaveLength(1);
    expect(harness.scoreboards[0]).toEqual({
      type: 'scoreboard',
      standings: [
        { playerId: 'p1', number: 1, nickname: 'P1', score: 1000, deltaRank: 0 },
        { playerId: 'p2', number: 2, nickname: 'P2', score: 750, deltaRank: 0 },
      ],
      // B004: the scoreboard carries the server deadline of the next question (15 s + 6 s).
      endsAt: 21_000,
    });

    harness.clock.advance(6_000);
    expect(harness.game.phase).toBe('question');
    const questionTwo = harness.questions[1]!;
    const correctTwo = correctChoice(QUESTION_B, questionTwo);
    const openedAt = harness.clock.now();

    // Question 2: p2 is fastest (1000) and p1 answers at the deadline (500).
    expect(harness.game.submitAnswer('p2', 1, correctTwo)).toBe(true);
    harness.clock.set(openedAt + 20_000);
    expect(harness.game.submitAnswer('p1', 1, correctTwo)).toBe(true);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.scoreboards).toHaveLength(2);
    // p2 overtook p1: +1 for moving up, -1 for moving down.
    expect(harness.scoreboards[1]).toEqual({
      type: 'scoreboard',
      standings: [
        { playerId: 'p2', number: 2, nickname: 'P2', score: 1750, deltaRank: 1 },
        { playerId: 'p1', number: 1, nickname: 'P1', score: 1500, deltaRank: -1 },
      ],
      // B004: `finished` has no countdown, so the final scoreboard carries null.
      endsAt: null,
    });
  });

  it('emits the final scoreboard before the finished phase so clients repaint first (B006)', () => {
    const events: GameEvent[] = [];
    const clock = new FakeClock();
    const game = new Game({
      questions: [QUESTION_A],
      clock,
      random: () => 0.42,
      questionDurationMs: 20_000,
      revealDurationMs: 5_000,
      scoreboardDurationMs: 6_000,
      onEvent: (event) => events.push(event),
    });
    game.syncPlayers([{ playerId: 'p1', connected: true, number: 1, nickname: 'P1' }]);
    expect(game.start()).toBe(true);
    clock.advance(20_000);
    events.length = 0;
    clock.advance(5_000);

    expect(game.phase).toBe('finished');
    expect(events.map((event) => event.type)).toEqual(['scoreboard', 'phase']);
    const scoreboardEvent = events[0];
    expect(scoreboardEvent?.type === 'scoreboard' && scoreboardEvent.message.endsAt).toBeNull();
  });

  it('keeps a player who joins during finished out of the ended game (B008)', () => {
    const harness = makeGame([QUESTION_A], ['p1']);
    harness.game.start();
    harness.clock.advance(20_000);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');

    harness.game.syncPlayers([
      { playerId: 'p1', connected: true, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'P2' },
    ]);
    expect(harness.game.isParticipant('p2')).toBe(false);
    expect(harness.game.scoreOf('p2')).toBe(0);
    // The final standings stay as they were and the joiner is not in them.
    expect(harness.game.currentScoreboard?.standings.map((entry) => entry.playerId)).toEqual(['p1']);

    // playAgain lets the joiner into the next game.
    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.isParticipant('p2')).toBe(true);
    expect(harness.game.start()).toBe(true);
    expect(harness.game.isParticipant('p2')).toBe(true);
  });

  it('does not show a rank change when a player above leaves between scoreboards (B009)', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1', 'p2']);
    harness.game.start();
    const questionOne = harness.questions[0]!;
    const correctOne = correctChoice(QUESTION_A, questionOne);
    expect(harness.game.submitAnswer('p1', 0, correctOne)).toBe(true);
    harness.clock.set(10_000);
    expect(harness.game.submitAnswer('p2', 0, correctOne)).toBe(true);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('scoreboard');
    expect(harness.scoreboards[0]?.standings.map((entry) => entry.playerId)).toEqual(['p1', 'p2']);

    // p1 (rank 1) leaves the roster before the next scoreboard.
    harness.game.syncPlayers([{ playerId: 'p2', connected: true, number: 2, nickname: 'P2' }]);
    harness.clock.advance(6_000);
    const questionTwo = harness.questions[1]!;
    const correctTwo = correctChoice(QUESTION_B, questionTwo);
    expect(harness.game.submitAnswer('p2', 1, correctTwo)).toBe(true);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');

    // p2 is now rank 1, exactly where the previous scoreboard already had them once p1
    // is left out, so the removal earns no up arrow.
    expect(harness.scoreboards[1]?.standings).toEqual([
      { playerId: 'p2', number: 2, nickname: 'P2', score: 1750, deltaRank: 0 },
    ]);
  });

  it('breaks a score tie by number ascending', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    // Swap the numbers around so the tie order comes from `number`, not insertion order.
    harness.game.syncPlayers([
      { playerId: 'p1', connected: true, number: 2, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 1, nickname: 'P2' },
    ]);
    harness.game.start();
    harness.clock.advance(20_000);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.scoreboards[0]?.standings.map((entry) => entry.number)).toEqual([1, 2]);
    expect(harness.scoreboards[0]?.standings.map((entry) => entry.playerId)).toEqual(['p2', 'p1']);
  });

  it('shares rank 1 for a tie and gives the next player rank 3', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1', 'p2', 'p3']);
    harness.game.start();
    const questionOne = harness.questions[0]!;
    const correctOne = correctChoice(QUESTION_A, questionOne);
    // Question 1: p1 and p2 tie at 1000; p3 answers wrong.
    expect(harness.game.submitAnswer('p1', 0, correctOne)).toBe(true);
    expect(harness.game.submitAnswer('p2', 0, correctOne)).toBe(true);
    expect(harness.game.submitAnswer('p3', 0, wrongChoice(QUESTION_A, questionOne))).toBe(true);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('scoreboard');
    expect(harness.scoreboards[0]?.standings.map((entry) => entry.score)).toEqual([
      1000, 1000, 0,
    ]);

    harness.clock.advance(6_000);
    const questionTwo = harness.questions[1]!;
    // Question 2: only p3 answers correctly, so all three tie on 1000.
    expect(
      harness.game.submitAnswer('p3', 1, correctChoice(QUESTION_B, questionTwo)),
    ).toBe(true);
    harness.clock.advance(20_000);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    const final = harness.scoreboards[1]!;
    expect(final.standings.map((entry) => entry.playerId)).toEqual(['p1', 'p2', 'p3']);
    expect(final.standings.map((entry) => entry.score)).toEqual([1000, 1000, 1000]);
    // p1 and p2 were rank 1 and stay there (delta 0). p3 was rank 3 (two players had
    // strictly higher scores) and is now rank 1, so deltaRank = previous 3 - current 1 = 2.
    expect(final.standings.map((entry) => entry.deltaRank)).toEqual([0, 0, 2]);
  });

  it('playAgain zeroes scores, keeps players and identities and returns to lobby', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    expect(harness.game.playAgain()).toBe(false);
    harness.game.start();
    expect(harness.game.playAgain()).toBe(false);
    const question = harness.questions[0]!;
    expect(harness.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, question))).toBe(true);
    expect(harness.game.submitAnswer('p2', 0, wrongChoice(QUESTION_A, question))).toBe(true);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.game.scoreOf('p1')).toBe(1000);

    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.phase).toBe('lobby');
    expect(harness.game.currentScoreboard).toBeNull();
    expect(harness.game.scoreOf('p1')).toBe(0);
    expect(harness.game.scoreOf('p2')).toBe(0);
    expect(harness.game.isParticipant('p1')).toBe(true);
    expect(harness.game.isParticipant('p2')).toBe(true);

    // A second game starts in the same room with the same players and identities.
    expect(harness.game.start()).toBe(true);
    const second = harness.questions[1]!;
    expect(harness.game.submitAnswer('p2', 0, correctChoice(QUESTION_A, second))).toBe(true);
    expect(harness.game.submitAnswer('p1', 0, wrongChoice(QUESTION_A, second))).toBe(true);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    const standings = harness.scoreboards[harness.scoreboards.length - 1]!.standings;
    expect(standings).toEqual([
      { playerId: 'p2', number: 2, nickname: 'P2', score: 1000, deltaRank: 0 },
      { playerId: 'p1', number: 1, nickname: 'P1', score: 0, deltaRank: 0 },
    ]);
  });

  it('keeps a late joiner out of the standings and the round, then lets them into playAgain', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1']);
    harness.game.start();
    const questionOne = harness.questions[0]!;

    // p2 joins while question 1 is open: spectator, score 0, not an answered participant.
    harness.game.syncPlayers([
      { playerId: 'p1', connected: true, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'P2' },
    ]);
    expect(harness.game.isParticipant('p2')).toBe(false);
    expect(harness.game.scoreOf('p2')).toBe(0);
    expect(harness.game.submitAnswer('p2', 0, correctChoice(QUESTION_A, questionOne))).toBe(false);
    // The spectator does not block the early end: p1 answering closes the question.
    expect(harness.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, questionOne))).toBe(true);
    expect(harness.game.phase).toBe('reveal');
    expect(harness.reveals[0]?.points).toEqual({ p1: 1000 });
    expect(harness.progress[0]).toEqual({ type: 'progress', answered: 0, total: 1, answeredIds: [] });

    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('scoreboard');
    expect(harness.scoreboards[0]?.standings.map((entry) => entry.playerId)).toEqual(['p1']);

    harness.clock.advance(6_000);
    expect(harness.game.phase).toBe('question');
    expect(harness.game.isParticipant('p2')).toBe(false);
    expect(harness.questions).toHaveLength(2);

    harness.clock.advance(20_000);
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.scoreboards[1]?.standings.map((entry) => entry.playerId)).toEqual(['p1']);

    // The next game in the same room includes the spectator.
    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.isParticipant('p2')).toBe(true);
    expect(harness.game.start()).toBe(true);
    expect(harness.game.isParticipant('p2')).toBe(true);
    const third = harness.questions[2]!;
    expect(harness.game.submitAnswer('p2', 0, correctChoice(QUESTION_A, third))).toBe(true);
  });
});

describe('startGame options (S07)', () => {
  it('accepts every allowed duration and keeps the 20000 ms default', () => {
    for (const durationMs of [10_000, 20_000, 30_000, 45_000]) {
      expect(parseStartGameOptions({ durationMs })).toEqual({
        mode: 'classic',
        durationMs,
        categories: [],
        difficulty: 'mixed',
        questionCount: 10,
      });
      const harness = makeGame([QUESTION_A], ['p1']);
      const options = parseStartGameOptions({ durationMs })!;
      expect(harness.game.start(options)).toBe(true);
      const question = harness.questions[0]!;
      expect(question.endsAt! - harness.clock.now()).toBe(durationMs);
      // The scoring window scales with the chosen duration: 1000 at once, 500 at the end.
      expect(harness.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, question))).toBe(true);
      expect(harness.reveals[0]?.points.p1).toBe(1000);
    }

    // A missing durationMs keeps the Game's default, which is 20000 without a test hook.
    expect(parseStartGameOptions({})).toEqual({
      mode: 'classic',
      categories: [],
      difficulty: 'mixed',
      questionCount: 10,
    });
    const clock = new FakeClock();
    const questions: QuestionMessage[] = [];
    const game = new Game({
      questions: [QUESTION_A],
      clock,
      random: () => 0.42,
      revealDurationMs: 5_000,
      onEvent: (event: GameEvent) => {
        if (event.type === 'question') questions.push(event.message);
      },
    });
    game.syncPlayers([{ playerId: 'p1', connected: true, number: 1, nickname: 'P1' }]);
    expect(game.start(parseStartGameOptions({})!)).toBe(true);
    expect(questions[0]?.endsAt).toBe(20_000);
    // The default 20000 ms window also scales the score: halfway is 750 points.
    clock.set(10_000);
    expect(game.submitAnswer('p1', 0, correctChoice(QUESTION_A, questions[0]!))).toBe(true);
    expect(game.scoreOf('p1')).toBe(750);
  });

  it('drops the frame for any other duration, mode or malformed categories', () => {
    for (const durationMs of [0, 5_000, 15_000, 25_000, 60_000, -10_000, 10_001, '10000', null]) {
      expect(parseStartGameOptions({ durationMs })).toBeNull();
    }
    for (const mode of ['other', 'Fibbage', 'classic ', 1, null]) {
      expect(parseStartGameOptions({ mode })).toBeNull();
    }
    expect(parseStartGameOptions({ mode: 'classic', durationMs: 30_000 })).toEqual({
      mode: 'classic',
      durationMs: 30_000,
      categories: [],
      difficulty: 'mixed',
      questionCount: 10,
    });
    // S09: `fibbage` is a valid mode; a missing mode becomes `classic`.
    expect(parseStartGameOptions({ mode: 'fibbage', durationMs: 20_000 })).toEqual({
      mode: 'fibbage',
      durationMs: 20_000,
      categories: [],
      difficulty: 'mixed',
      questionCount: 10,
    });
    expect(parseStartGameOptions({ categories: 'geografija' })).toBeNull();
    expect(parseStartGameOptions({ categories: ['geografija', 7] })).toBeNull();
    expect(parseStartGameOptions({ categories: ['geografija', 'istorija'] })).toEqual({
      mode: 'classic',
      categories: ['geografija', 'istorija'],
      difficulty: 'mixed',
      questionCount: 10,
    });
  });

  it('filters the classic set by category, ignoring unknown slugs and keeping order', () => {
    const questions = [QUESTION_A, QUESTION_B, QUESTION_C];

    // All: missing or empty categories keeps every question in pack order.
    expect(filterQuestionsByCategory(questions, [])).toEqual([QUESTION_A, QUESTION_B, QUESTION_C]);

    // A subset keeps pack order, not the order the slugs were sent in.
    expect(filterQuestionsByCategory(questions, ['geografija'])).toEqual([QUESTION_A, QUESTION_C]);
    expect(filterQuestionsByCategory(questions, ['istorija', 'geografija'])).toEqual(questions);

    // Unknown slugs are ignored; they neither add nor remove a question.
    expect(filterQuestionsByCategory(questions, ['istorija', 'nezinoma'])).toEqual([QUESTION_B]);
    expect(filterQuestionsByCategory(questions, ['nezinoma'])).toEqual([]);

    const harness = makeGame(questions, ['p1']);
    expect(harness.game.start({ durationMs: 10_000, categories: ['istorija', 'nezinoma'] })).toBe(true);
    expect(harness.game.questionCount).toBe(1);
    expect(harness.questions[0]?.prompt).toBe(QUESTION_B.prompt);
    expect(harness.questions[0]?.total).toBe(1);
  });

  it('keeps the room in the lobby when the chosen categories hold no question', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1']);
    expect(harness.game.start({ categories: ['nezinoma'] })).toBe(false);
    expect(harness.game.phase).toBe('lobby');
    expect(harness.questions).toHaveLength(0);
    expect(harness.game.currentQuestion).toBeNull();
    expect(harness.phaseEvents).toBe(0);

    // A failed start changes nothing: the full set still plays afterwards.
    expect(harness.game.start()).toBe(true);
    expect(harness.game.questionCount).toBe(2);
    expect(harness.questions[0]?.total).toBe(2);

    // And after playAgain the same filter fails again without touching the room.
    harness.clock.advance(20_000);
    harness.clock.advance(5_000);
    harness.clock.advance(6_000);
    harness.clock.advance(20_000);
    harness.clock.advance(5_000);
    expect(harness.game.playAgain()).toBe(true);
    const opened = harness.questions.length;
    expect(harness.game.start({ categories: ['nezinoma'] })).toBe(false);
    expect(harness.questions).toHaveLength(opened);
    expect(harness.game.phase).toBe('lobby');
  });
});

describe('progress answeredIds and phone reveals (S07)', () => {
  it('lists answeredIds after one and after two answers and never a spectator', () => {
    const harness = makeGame([QUESTION_A, QUESTION_B], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    const correct = correctChoice(QUESTION_A, question);
    expect(harness.progress[0]).toEqual({
      type: 'progress',
      answered: 0,
      total: 2,
      answeredIds: [],
    });

    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(true);
    expect(harness.progress[1]).toEqual({
      type: 'progress',
      answered: 1,
      total: 2,
      answeredIds: ['p1'],
    });

    // p3 joins while question 1 is open: a spectator, never in answeredIds.
    harness.game.syncPlayers([
      { playerId: 'p1', connected: true, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'P2' },
      { playerId: 'p3', connected: true, number: 3, nickname: 'P3' },
    ]);
    expect(harness.game.isParticipant('p3')).toBe(false);
    expect(harness.game.submitAnswer('p3', 0, correct)).toBe(false);

    harness.clock.set(1_000);
    const wrong = (correct + 1) % question.choices.length;
    expect(harness.game.submitAnswer('p2', 0, wrong)).toBe(true);
    expect(harness.progress[harness.progress.length - 1]).toEqual({
      type: 'progress',
      answered: 2,
      total: 2,
      answeredIds: ['p1', 'p2'],
    });
  });

  it('drops answeredIds of a participant who disconnected but keeps the answered count', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    expect(harness.game.submitAnswer('p1', 0, correctChoice(QUESTION_A, question))).toBe(true);

    // p1 drops after answering: the score stands, the chip is no longer a live player.
    harness.game.syncPlayers([
      { playerId: 'p1', connected: false, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'P2' },
    ]);
    expect(harness.game.phase).toBe('question');
    const last = harness.progress[harness.progress.length - 1]!;
    expect(last.answered).toBe(1);
    expect(last.total).toBe(2);
    expect(last.answeredIds).toEqual([]);
  });

  it('gives each phone only its own reveal and never the correct index', () => {
    const harness = makeGame([QUESTION_A], ['p1', 'p2', 'p3']);
    harness.game.start();
    const question = harness.questions[0]!;
    const correct = correctChoice(QUESTION_A, question);
    const wrong = (correct + 1) % question.choices.length;

    // p1 is right at once (1000), p2 is wrong, p3 never answers.
    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(true);
    harness.clock.set(10_000);
    expect(harness.game.submitAnswer('p2', 0, wrong)).toBe(true);
    harness.clock.advance(10_000);
    expect(harness.game.phase).toBe('reveal');

    const forP1 = harness.game.phoneRevealFor('p1');
    expect(forP1).toEqual({
      type: 'reveal',
      index: 0,
      correct: true,
      points: 1000,
      correctText: QUESTION_A.answers[0],
    });
    expect(forP1).not.toHaveProperty('correctIndex');
    expect(forP1).not.toHaveProperty('counts');
    expect(forP1).not.toHaveProperty('choices');
    expect(Object.keys(forP1!).sort()).toEqual(['correct', 'correctText', 'index', 'points', 'type']);

    expect(harness.game.phoneRevealFor('p2')).toEqual({
      type: 'reveal',
      index: 0,
      correct: false,
      points: 0,
      correctText: QUESTION_A.answers[0],
    });
    // No answer at all is wrong with 0 points and still shows the correct text.
    expect(harness.game.phoneRevealFor('p3')).toEqual({
      type: 'reveal',
      index: 0,
      correct: false,
      points: 0,
      correctText: QUESTION_A.answers[0],
    });

    // The TV keeps the full reveal with the correct index, counts and points map.
    const tvReveal = harness.reveals[0]!;
    expect(tvReveal.correctIndex).toBe(correct);
    expect(tvReveal.counts[correct]).toBe(1);
    expect(tvReveal.points).toEqual({ p1: 1000, p2: 0, p3: 0 });

    // A spectator gets no reveal, and nobody gets one outside the reveal phase.
    harness.game.syncPlayers([
      { playerId: 'p1', connected: true, number: 1, nickname: 'P1' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'P2' },
      { playerId: 'p3', connected: true, number: 3, nickname: 'P3' },
      { playerId: 'p4', connected: true, number: 4, nickname: 'P4' },
    ]);
    expect(harness.game.phoneRevealFor('p4')).toBeNull();
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.game.phoneRevealFor('p1')).toBeNull();
  });
});

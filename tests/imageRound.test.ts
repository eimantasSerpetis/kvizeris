import { describe, expect, it } from 'vitest';
import {
  Game,
  selectClassicQuestions,
  type ClassicQuestion,
  type GameClock,
  type GameEvent,
} from '../src/server/game.js';
import {
  IMAGE_READY_TIMEOUT_MS,
  type ProgressMessage,
  type QuestionMessage,
  type QuestionReadyMessage,
  type RevealMessage,
} from '../src/shared/protocol.js';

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

const IMAGE_URL = 'https://upload.wikimedia.org/wikipedia/commons/1/11/Curonian_Spit_%2854%29.jpg';

const IMAGE_QUESTION: ClassicQuestion = {
  id: 'geografija-601',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'easy',
  type: 'image',
  prompt: 'Kuris kraštovaizdis matomas nuotraukoje?',
  answers: ['Kuršių nerija'],
  choices: ['Kuršių nerija', 'Žemaitijos nacionalinis parkas', 'Aukštaitijos nacionalinis parkas', 'Dzūkijos nacionalinis parkas'],
  imageUrl: IMAGE_URL,
  imageAlt: 'Kuršių nerijos smėlio kopos',
};

const TEXT_QUESTION: ClassicQuestion = {
  id: 'geografija-001',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'easy',
  type: 'multiple_choice',
  prompt: 'Kokia yra Lietuvos sostinė?',
  answers: ['Vilnius'],
  choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
};

interface Harness {
  game: Game;
  clock: FakeClock;
  questions: QuestionMessage[];
  ready: QuestionReadyMessage[];
  progress: ProgressMessage[];
  reveals: RevealMessage[];
}

function makeGame(
  questions: ClassicQuestion[],
  players: string[] = ['p1'],
  options: { durationMs?: number; imageReadyTimeoutMs?: number } = {},
): Harness {
  const clock = new FakeClock();
  const questionsSent: QuestionMessage[] = [];
  const ready: QuestionReadyMessage[] = [];
  const progress: ProgressMessage[] = [];
  const reveals: RevealMessage[] = [];
  const game = new Game({
    questions,
    clock,
    // An identity random keeps pack order so these image tests read in order (S16).
    random: () => 0.999999,
    questionDurationMs: options.durationMs ?? 20_000,
    revealDurationMs: 5_000,
    scoreboardDurationMs: 6_000,
    ...(options.imageReadyTimeoutMs === undefined
      ? {}
      : { imageReadyTimeoutMs: options.imageReadyTimeoutMs }),
    onEvent: (event: GameEvent) => {
      if (event.type === 'question') questionsSent.push(event.message);
      else if (event.type === 'questionReady') ready.push(event.message);
      else if (event.type === 'progress') progress.push(event.message);
      else if (event.type === 'reveal') reveals.push(event.message);
    },
  });
  game.syncPlayers(
    players.map((playerId, index) => ({
      playerId,
      connected: true,
      number: index + 1,
      nickname: playerId.toUpperCase(),
    })),
  );
  return { game, clock, questions: questionsSent, ready, progress, reveals };
}

function correctChoice(question: ClassicQuestion, message: QuestionMessage): number {
  return message.choices.indexOf(question.answers[0] ?? '');
}

describe('image question selection (S13)', () => {
  it('keeps image questions with their URL and alt text and skips broken media blocks', () => {
    const packs = [
      {
        categories: { geografija: 'Geografija' },
        questions: [
          {
            id: 'img-ok',
            category: 'geografija',
            difficulty: 'easy',
            type: 'image',
            prompt: 'P1',
            answers: ['T1'],
            choices: ['T1', 'T2', 'T3', 'T4'],
            media: { image: IMAGE_URL, alt: 'Kopos' },
          },
          {
            id: 'img-no-media',
            category: 'geografija',
            difficulty: 'easy',
            type: 'image',
            prompt: 'P2',
            answers: ['T1'],
            choices: ['T1', 'T2'],
          },
          {
            id: 'img-http',
            category: 'geografija',
            difficulty: 'easy',
            type: 'image',
            prompt: 'P3',
            answers: ['T1'],
            choices: ['T1', 'T2'],
            media: { image: 'http://example.test/a.jpg', alt: 'Kopos' },
          },
          {
            id: 'img-no-alt',
            category: 'geografija',
            difficulty: 'easy',
            type: 'image',
            prompt: 'P4',
            answers: ['T1'],
            choices: ['T1', 'T2'],
            media: { image: IMAGE_URL },
          },
          {
            id: 'img-answer-missing',
            category: 'geografija',
            difficulty: 'easy',
            type: 'image',
            prompt: 'P5',
            answers: ['Nope'],
            choices: ['T1', 'T2'],
            media: { image: IMAGE_URL, alt: 'Kopos' },
          },
        ],
      },
    ];
    const selected = selectClassicQuestions(packs);
    expect(selected.map((question) => question.id)).toEqual(['img-ok']);
    expect(selected[0]?.type).toBe('image');
    expect(selected[0]?.imageUrl).toBe(IMAGE_URL);
    expect(selected[0]?.imageAlt).toBe('Kopos');
    // The pack's Lithuanian category label still comes from the categories map.
    expect(selected[0]?.categoryLabel).toBe('Geografija');
  });
});

describe('image question round (S13, D033)', () => {
  it('opens with endsAt null, an image URL and no timer running', () => {
    const harness = makeGame([IMAGE_QUESTION]);
    expect(harness.game.start()).toBe(true);

    const question = harness.questions[0]!;
    expect(question.questionType).toBe('image');
    expect(question.endsAt).toBeNull();
    expect(question.imageUrl).toBe(IMAGE_URL);
    expect(question.imageAlt).toBe('Kuršių nerijos smėlio kopos');
    expect(harness.ready).toHaveLength(0);
    // The TV that reconnects mid-question reads the same waiting frame.
    expect(harness.game.currentQuestion?.endsAt).toBeNull();

    // No timer runs yet: time passes and the question is still open.
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('question');
    expect(harness.reveals).toHaveLength(0);
    harness.game.dispose();
  });

  it('starts the timer on imageReady and broadcasts questionReady with a numeric endsAt', () => {
    const harness = makeGame([IMAGE_QUESTION]);
    harness.game.start();
    const question = harness.questions[0]!;
    harness.clock.set(1_000);

    expect(harness.game.imageReady(0)).toBe(true);
    expect(harness.ready).toEqual([{ type: 'questionReady', index: 0, endsAt: 21_000 }]);
    // The open question now carries the running deadline for a reconnecting TV.
    expect(harness.game.currentQuestion?.endsAt).toBe(21_000);
    expect(question.endsAt).toBe(21_000);

    // A second imageReady for the same question is ignored.
    harness.clock.set(2_000);
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.ready).toHaveLength(1);

    // The deadline timer runs from the ready moment (1 s + 20 s), not from the opening.
    harness.clock.advance(18_999);
    expect(harness.game.phase).toBe('question');
    harness.clock.advance(1);
    expect(harness.game.phase).toBe('reveal');
  });

  it('ignores answers before imageReady: no score, no progress bump, no lock', () => {
    const harness = makeGame([IMAGE_QUESTION, TEXT_QUESTION], ['p1', 'p2']);
    harness.game.start();
    const question = harness.questions[0]!;
    const correct = correctChoice(IMAGE_QUESTION, question);

    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(false);
    expect(harness.game.scoreOf('p1')).toBe(0);
    expect(harness.game.hasAnswered('p1')).toBe(false);
    // Only the progress frame of the question opening exists.
    expect(harness.progress).toEqual([
      { type: 'progress', answered: 0, total: 2, answeredIds: [] },
    ]);
    expect(harness.reveals).toHaveLength(0);
    expect(harness.game.phase).toBe('question');

    // After the image arrived the same player still answers and scores.
    expect(harness.game.imageReady(0)).toBe(true);
    harness.clock.set(5_000);
    expect(harness.game.submitAnswer('p1', 0, correct)).toBe(true);
    expect(harness.game.scoreOf('p1')).toBe(875);
    expect(harness.progress[1]).toEqual({
      type: 'progress',
      answered: 1,
      total: 2,
      answeredIds: ['p1'],
    });
  });

  it('starts the timer itself after the 12 s imageReady fallback', () => {
    expect(IMAGE_READY_TIMEOUT_MS).toBe(12_000);
    const harness = makeGame([IMAGE_QUESTION]);
    harness.game.start();

    harness.clock.advance(11_999);
    expect(harness.ready).toHaveLength(0);
    expect(harness.game.currentQuestion?.endsAt).toBeNull();

    harness.clock.advance(1);
    expect(harness.ready).toEqual([{ type: 'questionReady', index: 0, endsAt: 32_000 }]);
    expect(harness.game.phase).toBe('question');
    // A late imageReady then changes nothing.
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.ready).toHaveLength(1);

    harness.clock.advance(19_999);
    expect(harness.game.phase).toBe('question');
    harness.clock.advance(1);
    expect(harness.game.phase).toBe('reveal');
    expect(harness.reveals[0]?.index).toBe(0);
  });

  it('clears the fallback timer on dispose', () => {
    const harness = makeGame([IMAGE_QUESTION]);
    harness.game.start();
    harness.game.dispose();
    harness.clock.advance(60_000);
    expect(harness.ready).toHaveLength(0);
    expect(harness.reveals).toHaveLength(0);
  });

  it('ignores imageReady with a wrong index, a bad type or in another phase', () => {
    const harness = makeGame([IMAGE_QUESTION]);
    harness.game.start();

    expect(harness.game.imageReady(1)).toBe(false);
    expect(harness.game.imageReady(-1)).toBe(false);
    expect(harness.game.imageReady('0')).toBe(false);
    expect(harness.game.imageReady(0.5)).toBe(false);
    expect(harness.game.imageReady(null)).toBe(false);
    expect(harness.ready).toHaveLength(0);

    expect(harness.game.imageReady(0)).toBe(true);
    harness.clock.advance(20_000);
    expect(harness.game.phase).toBe('reveal');
    // In the reveal the frame is ignored as well.
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.ready).toHaveLength(1);
  });

  it('keeps non-image questions numeric and never emits questionReady for them', () => {
    const harness = makeGame([TEXT_QUESTION]);
    harness.game.start();
    expect(harness.questions[0]?.endsAt).toBe(20_000);
    expect(harness.questions[0]).not.toHaveProperty('imageUrl');
    expect(harness.ready).toHaveLength(0);
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.ready).toHaveLength(0);
  });

  it('shows the image in the TV reveal and keeps the scoring window from ready', () => {
    const harness = makeGame([IMAGE_QUESTION], ['p1'], { durationMs: 10_000 });
    harness.game.start();
    const question = harness.questions[0]!;
    expect(harness.game.imageReady(0)).toBe(true);
    harness.clock.set(5_000);
    expect(harness.game.submitAnswer('p1', 0, correctChoice(IMAGE_QUESTION, question))).toBe(true);

    expect(harness.game.phase).toBe('reveal');
    const reveal = harness.reveals[0]!;
    expect(reveal.imageUrl).toBe(IMAGE_URL);
    expect(reveal.imageAlt).toBe('Kuršių nerijos smėlio kopos');
    // Half of the 10 s window is left, so the correct answer scores 750.
    expect(reveal.points.p1).toBe(750);
  });
});

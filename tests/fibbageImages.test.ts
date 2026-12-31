import { describe, expect, it } from 'vitest';
import {
  Game,
  selectClassicQuestions,
  selectFibbageQuestions,
  type FibbageQuestion,
  type GameClock,
  type GameEvent,
} from '../src/server/game.js';
import {
  IMAGE_READY_TIMEOUT_MS,
  type FibRevealMessage,
  type LieMessage,
  type QuestionReadyMessage,
  type VoteMessage,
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

const IMAGE_URL =
  'https://upload.wikimedia.org/wikipedia/commons/thumb/3/35/Rainforest_cloud_forming_Kinabalu_Sabah_Borneo_Kampong_Kundasang_1.jpg/1280px-Rainforest_cloud_forming_Kinabalu_Sabah_Borneo_Kampong_Kundasang_1.jpg';
const IMAGE_ALT = 'Kinabalu kalnas ir atogrąžų miškas Borneo saloje';

const IMAGE_FIB: FibbageQuestion = {
  id: 'geografija-604',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'medium',
  type: 'fibbage',
  prompt: 'Šioje saloje telpa net ___ valstybės.',
  answers: ['3', 'trys', '3 valstybės'],
  imageUrl: IMAGE_URL,
  imageAlt: IMAGE_ALT,
};

const PLAIN_FIB: FibbageQuestion = {
  id: 'geografija-481',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'easy',
  type: 'fibbage',
  prompt: 'Didžiausias Lietuvos miestas pagal gyventojų skaičių yra ___.',
  answers: ['Vilnius'],
};

interface FibHarness {
  game: Game;
  clock: FakeClock;
  lies: LieMessage[];
  votes: VoteMessage[];
  fibReveals: FibRevealMessage[];
  readies: QuestionReadyMessage[];
}

function makeFibGame(
  fibbageQuestions: FibbageQuestion[] = [IMAGE_FIB],
  players: string[] = ['p1', 'p2'],
  options: { durationMs?: number; imageReadyTimeoutMs?: number } = {},
): FibHarness {
  const clock = new FakeClock();
  const lies: LieMessage[] = [];
  const votes: VoteMessage[] = [];
  const fibReveals: FibRevealMessage[] = [];
  const readies: QuestionReadyMessage[] = [];
  const game = new Game({
    questions: [],
    fibbageQuestions,
    clock,
    // An identity random keeps pack order and the option order predictable.
    random: () => 0.999999,
    questionDurationMs: options.durationMs ?? 20_000,
    fibRevealDurationMs: 8_000,
    scoreboardDurationMs: 6_000,
    ...(options.imageReadyTimeoutMs === undefined
      ? {}
      : { imageReadyTimeoutMs: options.imageReadyTimeoutMs }),
    onEvent: (event: GameEvent) => {
      if (event.type === 'lie') lies.push(event.message);
      else if (event.type === 'vote') votes.push(event.message);
      else if (event.type === 'fibreveal') fibReveals.push(event.message);
      else if (event.type === 'questionReady') readies.push(event.message);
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
  return { game, clock, lies, votes, fibReveals, readies };
}

describe('fibbage image question selection (S20)', () => {
  it('keeps a fibbage question with a media block and its URL and alt text', () => {
    const packs = [
      {
        categories: { geografija: 'Geografija' },
        questions: [
          {
            id: 'fib-img-ok',
            category: 'geografija',
            difficulty: 'medium',
            type: 'fibbage',
            prompt: 'Šioje saloje telpa net ___ valstybės.',
            answers: ['3', 'trys'],
            media: { image: IMAGE_URL, alt: IMAGE_ALT },
          },
        ],
      },
    ];
    const selected = selectFibbageQuestions(packs);
    expect(selected).toHaveLength(1);
    expect(selected[0]?.imageUrl).toBe(IMAGE_URL);
    expect(selected[0]?.imageAlt).toBe(IMAGE_ALT);
    // The classic set still skips fibbage questions, with or without media.
    expect(selectClassicQuestions(packs)).toEqual([]);
  });

  it('keeps playing a fibbage question whose media block is malformed, without an image', () => {
    const packs = [
      {
        categories: { geografija: 'Geografija' },
        questions: [
          {
            id: 'fib-no-alt',
            category: 'geografija',
            difficulty: 'easy',
            type: 'fibbage',
            prompt: 'P ___',
            answers: ['A'],
            media: { image: IMAGE_URL },
          },
          {
            id: 'fib-http',
            category: 'geografija',
            difficulty: 'easy',
            type: 'fibbage',
            prompt: 'P ___',
            answers: ['A'],
            media: { image: 'http://example.test/a.jpg', alt: 'Kopos' },
          },
          {
            id: 'fib-empty-alt',
            category: 'geografija',
            difficulty: 'easy',
            type: 'fibbage',
            prompt: 'P ___',
            answers: ['A'],
            media: { image: IMAGE_URL, alt: '   ' },
          },
          {
            id: 'fib-media-string',
            category: 'geografija',
            difficulty: 'easy',
            type: 'fibbage',
            prompt: 'P ___',
            answers: ['A'],
            media: 'not-an-object',
          },
          {
            id: 'fib-no-media',
            category: 'geografija',
            difficulty: 'easy',
            type: 'fibbage',
            prompt: 'P ___',
            answers: ['A'],
          },
        ],
      },
    ];
    const selected = selectFibbageQuestions(packs);
    expect(selected.map((question) => question.id)).toEqual([
      'fib-no-alt',
      'fib-http',
      'fib-empty-alt',
      'fib-media-string',
      'fib-no-media',
    ]);
    for (const question of selected) {
      expect(question).not.toHaveProperty('imageUrl');
      expect(question).not.toHaveProperty('imageAlt');
    }
  });
});

describe('fibbage image question round (S20, D042)', () => {
  it('opens the lie phase with endsAt null and no timer running', () => {
    const harness = makeFibGame();
    expect(harness.game.start({ mode: 'fibbage' })).toBe(true);
    expect(harness.game.phase).toBe('lie');

    const lie = harness.lies[0]!;
    expect(lie).toEqual({
      type: 'lie',
      index: 0,
      total: 1,
      prompt: IMAGE_FIB.prompt,
      endsAt: null,
      imageUrl: IMAGE_URL,
      imageAlt: IMAGE_ALT,
    });
    // A TV that reconnects during the waiting lie reads the same frame.
    expect(harness.game.currentLie?.endsAt).toBeNull();
    expect(harness.game.currentLie?.imageUrl).toBe(IMAGE_URL);
    expect(harness.readies).toHaveLength(0);

    // No timer runs yet: time passes and the lie phase is still open.
    harness.clock.advance(5_000);
    expect(harness.game.phase).toBe('lie');
    expect(harness.votes).toHaveLength(0);
    harness.game.dispose();
  });

  it('starts the lie timer on imageReady, emits questionReady and carries the image on', () => {
    const harness = makeFibGame([IMAGE_FIB], ['p1', 'p2'], { durationMs: 10_000 });
    harness.game.start({ mode: 'fibbage' });
    const lie = harness.lies[0]!;
    harness.clock.set(1_000);

    expect(harness.game.imageReady(0)).toBe(true);
    expect(harness.readies).toEqual([{ type: 'questionReady', index: 0, endsAt: 11_000 }]);
    expect(harness.game.currentLie?.endsAt).toBe(11_000);
    expect(lie.endsAt).toBe(11_000);

    // A second imageReady for the same lie is ignored.
    harness.clock.set(2_000);
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.readies).toHaveLength(1);

    // The lie window runs from the ready moment (1 s + 10 s), not from the opening.
    harness.clock.set(1_000);
    harness.clock.advance(10_000);
    expect(harness.game.phase).toBe('vote');
    const vote = harness.votes[0]!;
    expect(vote.index).toBe(0);
    expect(vote.imageUrl).toBe(IMAGE_URL);
    expect(vote.imageAlt).toBe(IMAGE_ALT);
    expect(vote.endsAt).toBe(21_000);

    // The vote timer starts at once, exactly like a non-image question.
    harness.clock.set(2_500);
    expect(harness.game.submitVote('p1', 0, vote.options.indexOf('3'))).toBe(true);
    expect(harness.game.submitVote('p2', 0, vote.options.indexOf('3'))).toBe(true);
    expect(harness.game.phase).toBe('fibreveal');
    const reveal = harness.fibReveals[0]!;
    expect(reveal.imageUrl).toBe(IMAGE_URL);
    expect(reveal.imageAlt).toBe(IMAGE_ALT);
    // The phone reveal never carries the image fields.
    const phoneReveal = harness.game.phoneFibRevealFor('p1');
    expect(phoneReveal).not.toBeNull();
    expect(phoneReveal).not.toHaveProperty('imageUrl');
    expect(phoneReveal).not.toHaveProperty('imageAlt');
  });

  it('ignores lies before questionReady and accepts them after the timer starts', () => {
    const harness = makeFibGame([IMAGE_FIB, PLAIN_FIB], ['p1', 'p2'], { durationMs: 10_000 });
    harness.game.start({ mode: 'fibbage' });

    expect(harness.game.submitLie('p1', 0, 'Kaunas')).toBe('ignored');
    expect(harness.game.submitLie('p2', 0, 'Klaipėda')).toBe('ignored');
    expect(harness.game.hasSubmittedLie('p1')).toBe(false);
    expect(harness.game.hasSubmittedLie('p2')).toBe(false);
    expect(harness.votes).toHaveLength(0);
    expect(harness.game.phase).toBe('lie');

    // After the ready frame the same lies are accepted and the vote opens early.
    expect(harness.game.imageReady(0)).toBe(true);
    expect(harness.game.submitLie('p1', 0, 'Kaunas')).toBe('accepted');
    expect(harness.game.submitLie('p2', 0, 'Klaipėda')).toBe('accepted');
    expect(harness.game.phase).toBe('vote');
    const vote = harness.votes[0]!;
    expect([...vote.options].sort()).toEqual(['3', 'Kaunas', 'Klaipėda'].sort());
    expect(vote.imageUrl).toBe(IMAGE_URL);
  });

  it('starts the lie timer itself after the 12 s imageReady fallback', () => {
    expect(IMAGE_READY_TIMEOUT_MS).toBe(12_000);
    const harness = makeFibGame();
    harness.game.start({ mode: 'fibbage' });

    harness.clock.advance(11_999);
    expect(harness.readies).toHaveLength(0);
    expect(harness.game.currentLie?.endsAt).toBeNull();
    expect(harness.game.submitLie('p1', 0, 'Kaunas')).toBe('ignored');

    harness.clock.advance(1);
    expect(harness.readies).toEqual([{ type: 'questionReady', index: 0, endsAt: 32_000 }]);
    expect(harness.game.phase).toBe('lie');
    // A late imageReady then changes nothing, but lies are accepted now.
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.readies).toHaveLength(1);
    expect(harness.game.submitLie('p1', 0, 'Kaunas')).toBe('accepted');

    harness.clock.advance(20_000);
    expect(harness.game.phase).toBe('vote');
    expect(harness.votes[0]?.endsAt).toBe(52_000);
  });

  it('starts the lie timer for imageReady { failed: true } and drops a non-boolean failed', () => {
    const harness = makeFibGame();
    harness.game.start({ mode: 'fibbage' });

    expect(harness.game.imageReady(0, 'yes')).toBe(false);
    expect(harness.readies).toHaveLength(0);
    expect(harness.game.currentLie?.endsAt).toBeNull();

    harness.clock.set(1_000);
    expect(harness.game.imageReady(0, true)).toBe(true);
    expect(harness.readies).toEqual([{ type: 'questionReady', index: 0, endsAt: 21_000 }]);
    expect(harness.game.phase).toBe('lie');
  });

  it('ignores imageReady with a wrong index, a bad type or in another phase', () => {
    const harness = makeFibGame([IMAGE_FIB], ['p1', 'p2'], { durationMs: 10_000 });
    harness.game.start({ mode: 'fibbage' });

    expect(harness.game.imageReady(1)).toBe(false);
    expect(harness.game.imageReady(-1)).toBe(false);
    expect(harness.game.imageReady('0')).toBe(false);
    expect(harness.game.imageReady(0.5)).toBe(false);
    expect(harness.game.imageReady(null)).toBe(false);
    expect(harness.readies).toHaveLength(0);

    expect(harness.game.imageReady(0)).toBe(true);
    harness.clock.advance(10_000);
    expect(harness.game.phase).toBe('vote');
    // In the vote and the fibreveal the frame is ignored as well.
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.readies).toHaveLength(1);
    const vote = harness.votes[0]!;
    harness.game.submitVote('p1', 0, vote.options.indexOf('3'));
    harness.game.submitVote('p2', 0, vote.options.indexOf('3'));
    expect(harness.game.phase).toBe('fibreveal');
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.readies).toHaveLength(1);
  });

  it('keeps a fibbage question without an image numeric and never emits questionReady', () => {
    const harness = makeFibGame([PLAIN_FIB]);
    harness.game.start({ mode: 'fibbage' });

    expect(harness.lies[0]).toEqual({
      type: 'lie',
      index: 0,
      total: 1,
      prompt: PLAIN_FIB.prompt,
      endsAt: 20_000,
    });
    expect(harness.readies).toHaveLength(0);
    expect(harness.game.imageReady(0)).toBe(false);
    expect(harness.readies).toHaveLength(0);
    expect(harness.game.submitLie('p1', 0, 'Kaunas')).toBe('accepted');
    harness.game.submitLie('p2', 0, 'Klaipėda');
    const vote = harness.votes[0]!;
    expect(vote).not.toHaveProperty('imageUrl');
    expect(vote).not.toHaveProperty('imageAlt');
    harness.game.submitVote('p1', 0, vote.options.indexOf('Vilnius'));
    harness.game.submitVote('p2', 0, vote.options.indexOf('Vilnius'));
    expect(harness.fibReveals[0]).not.toHaveProperty('imageUrl');
    expect(harness.fibReveals[0]).not.toHaveProperty('imageAlt');
  });

  it('clears the fallback timer on dispose', () => {
    const harness = makeFibGame();
    harness.game.start({ mode: 'fibbage' });
    harness.game.dispose();
    harness.clock.advance(60_000);
    expect(harness.readies).toHaveLength(0);
    expect(harness.votes).toHaveLength(0);
  });
});

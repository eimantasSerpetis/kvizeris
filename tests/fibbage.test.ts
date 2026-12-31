import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  Game,
  FIBGAGE_LIE_VOTE_POINTS,
  FIBGAGE_TRUTH_POINTS,
  filterQuestionsByCategory,
  normalizeLieText,
  parseStartGameOptions,
  selectClassicQuestions,
  selectFibbageQuestions,
  shuffleList,
  type ClassicQuestion,
  type FibbageQuestion,
  type GameClock,
  type GameEvent,
} from '../src/server/game.js';
import type {
  FibRevealMessage,
  LieMessage,
  PhoneFibRevealMessage,
  QuestionMessage,
  ScoreboardMessage,
  VoteMessage,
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

const FIB_A: FibbageQuestion = {
  id: 'geografija-003',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'easy',
  type: 'fibbage',
  prompt: 'Vilnius įsikūręs prie ___ upės.',
  answers: ['Neries', 'neries'],
};

const FIB_B: FibbageQuestion = {
  id: 'istorija-003',
  category: 'istorija',
  categoryLabel: 'Istorija',
  difficulty: 'medium',
  type: 'fibbage',
  prompt: 'Lietuvos valstybės diena minima ___ mėnesio 6 dieną.',
  answers: ['Liepos', 'liepos'],
};

const CLASSIC_A: ClassicQuestion = {
  id: 'geografija-001',
  category: 'geografija',
  categoryLabel: 'Geografija',
  difficulty: 'easy',
  type: 'multiple_choice',
  prompt: 'Kuri yra Lietuvos sostinė?',
  answers: ['Vilnius'],
  choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
};

interface FibHarness {
  game: Game;
  clock: FakeClock;
  lies: LieMessage[];
  votes: VoteMessage[];
  fibReveals: FibRevealMessage[];
  scoreboards: ScoreboardMessage[];
  questions: QuestionMessage[];
  phaseEvents: number;
}

function makeFibGame(
  fibbageQuestions: FibbageQuestion[] = [FIB_A, FIB_B],
  players: Array<{ playerId: string; nickname?: string }> = [
    { playerId: 'p1', nickname: 'Jonas' },
    { playerId: 'p2', nickname: 'Aistė' },
  ],
  options: {
    durationMs?: number;
    fibRevealMs?: number;
    scoreboardMs?: number;
    random?: () => number;
    classicQuestions?: ClassicQuestion[];
  } = {},
): FibHarness {
  const clock = new FakeClock();
  const lies: LieMessage[] = [];
  const votes: VoteMessage[] = [];
  const fibReveals: FibRevealMessage[] = [];
  const scoreboards: ScoreboardMessage[] = [];
  const questions: QuestionMessage[] = [];
  const harness: FibHarness = {
    game: null as unknown as Game,
    clock,
    lies,
    votes,
    fibReveals,
    scoreboards,
    questions,
    phaseEvents: 0,
  };
  const game = new Game({
    questions: options.classicQuestions ?? [CLASSIC_A],
    fibbageQuestions,
    clock,
    // An identity random keeps pack order; the seeded tests below cover the shuffles.
    random: options.random ?? (() => 0.999999),
    questionDurationMs: options.durationMs ?? 20_000,
    fibRevealDurationMs: options.fibRevealMs ?? 8_000,
    scoreboardDurationMs: options.scoreboardMs ?? 6_000,
    onEvent: (event: GameEvent) => {
      if (event.type === 'lie') lies.push(event.message);
      else if (event.type === 'vote') votes.push(event.message);
      else if (event.type === 'fibreveal') fibReveals.push(event.message);
      else if (event.type === 'scoreboard') scoreboards.push(event.message);
      else if (event.type === 'question') questions.push(event.message);
      else harness.phaseEvents += 1;
    },
  });
  harness.game = game;
  game.syncPlayers(
    players.map((player, index) => ({
      playerId: player.playerId,
      connected: true,
      number: index + 1,
      nickname: player.nickname ?? player.playerId.toUpperCase(),
    })),
  );
  return harness;
}

function optionIndex(vote: VoteMessage, text: string): number {
  return vote.options.indexOf(text);
}

describe('fibbage question selection (S09)', () => {
  it('reads the seed pack fibbage questions with their categories', () => {
    const seedPack = JSON.parse(
      readFileSync(path.join(projectRoot, 'tests', 'fixtures', 'questions', 'lt-basics.json'), 'utf8'),
    ) as { categories: Record<string, string>; questions: unknown[] };
    const fibbage = selectFibbageQuestions([seedPack]);
    expect(fibbage.map((question) => question.id)).toEqual(['geografija-003', 'istorija-003']);
    expect(fibbage.map((question) => question.type)).toEqual(['fibbage', 'fibbage']);
    expect(fibbage.map((question) => question.categoryLabel)).toEqual(['Geografija', 'Istorija']);
    expect(fibbage[0]?.prompt).toContain('___');
    expect(fibbage[0]?.answers).toEqual(['Neries', 'neries']);
    expect(fibbage[1]?.answers).toEqual(['Liepos', 'liepos']);
    // The classic set is unchanged: it still skips fibbage questions.
    expect(selectClassicQuestions([seedPack]).map((question) => question.id)).toEqual([
      'geografija-001',
      'geografija-002',
      'istorija-001',
      'istorija-002',
    ]);
  });

  it('skips malformed fibbage questions and keeps pack order', () => {
    const packs = [
      {
        categories: { geografija: 'Geografija', istorija: 'Istorija' },
        questions: [
          CLASSIC_A,
          { id: 'f1', category: 'geografija', difficulty: 'easy', type: 'fibbage', prompt: 'P ___', answers: ['A'] },
          { id: 'bad', category: 'geografija', difficulty: 'easy', type: 'fibbage', prompt: 'P ___', answers: [] },
          { id: 'noprompt', category: 'geografija', difficulty: 'easy', type: 'fibbage', prompt: ' ', answers: ['A'] },
          { id: 'noanswers', category: 'geografija', difficulty: 'easy', type: 'fibbage', prompt: 'P ___' },
          { id: 'nocat', difficulty: 'easy', type: 'fibbage', prompt: 'P ___', answers: ['A'] },
          { id: 'f2', category: 'istorija', difficulty: 'medium', type: 'fibbage', prompt: 'Q ___', answers: ['B', 'b'] },
        ],
      },
    ];
    const selected = selectFibbageQuestions(packs);
    expect(selected.map((question) => question.id)).toEqual(['f1', 'f2']);
    expect(selected.map((question) => question.category)).toEqual(['geografija', 'istorija']);
    expect(selected.map((question) => question.categoryLabel)).toEqual([
      'Geografija',
      'Istorija',
    ]);
  });

  it('filters the fibbage set by category and starts only with a fibbage question', () => {
    expect(filterQuestionsByCategory([FIB_A, FIB_B], ['istorija'])).toEqual([FIB_B]);
    expect(filterQuestionsByCategory([FIB_A, FIB_B], [])).toEqual([FIB_A, FIB_B]);
    expect(filterQuestionsByCategory([FIB_A, FIB_B], ['nezinoma'])).toEqual([]);

    const empty = makeFibGame([]);
    expect(empty.game.start({ mode: 'fibbage' })).toBe(false);
    expect(empty.game.phase).toBe('lobby');
    expect(empty.lies).toHaveLength(0);

    const harness = makeFibGame([FIB_A, FIB_B]);
    expect(harness.game.start({ mode: 'fibbage', categories: ['istorija', 'nezinoma'] })).toBe(true);
    expect(harness.game.questionCount).toBe(1);
    expect(harness.lies[0]).toEqual({
      type: 'lie',
      index: 0,
      total: 1,
      prompt: FIB_B.prompt,
      endsAt: 20_000,
    });
    expect(harness.game.phase).toBe('lie');
  });

  it('classic mode still uses the classic set and drops frame mode values it refuses', () => {
    // Fibbage questions passed alongside classic ones never leak into a classic game.
    const harness = makeFibGame([FIB_A]);
    expect(harness.game.start(parseStartGameOptions({})!)).toBe(true);
    expect(harness.questions[0]?.questionType).toBe('multiple_choice');
    expect(harness.questions[0]?.prompt).toBe(CLASSIC_A.prompt);
    expect(parseStartGameOptions({ mode: 'fibbage' })?.mode).toBe('fibbage');
    expect(parseStartGameOptions({ mode: 'other' })).toBeNull();
  });
});

describe('fibbage lie phase (S09)', () => {
  it('normalises lie text: trim, collapse whitespace, 1-80 characters', () => {
    expect(normalizeLieText('  Kauno   pilis  ')).toBe('Kauno pilis');
    expect(normalizeLieText('   ')).toBeNull();
    expect(normalizeLieText('a'.repeat(80))).toHaveLength(80);
    expect(normalizeLieText('a'.repeat(81))).toBeNull();
    expect(normalizeLieText(42)).toBeNull();
  });

  it('accepts 1-80 characters, rejects a truth, keeps the first lie and ignores bad frames', () => {
    const harness = makeFibGame([FIB_A], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
      { playerId: 'p3', nickname: 'Bronius' },
    ]);
    harness.game.start({ mode: 'fibbage' });

    expect(harness.game.submitLie('p1', 0, '   ')).toBe('ignored');
    expect(harness.game.submitLie('p1', 0, 'x'.repeat(81))).toBe('ignored');
    expect(harness.game.submitLie('p1', 1, 'Kaunas')).toBe('ignored');
    expect(harness.game.submitLie('p9', 0, 'Kaunas')).toBe('ignored');
    expect(harness.game.submitLie('p1', 0, 42)).toBe('ignored');

    // Any accepted truth, case-insensitively and trimmed, is rejected with a hint.
    expect(harness.game.submitLie('p2', 0, '  neries ')).toBe('lie_is_truth');
    expect(harness.game.submitLie('p2', 0, 'NERIES')).toBe('lie_is_truth');
    expect(harness.game.hasSubmittedLie('p2')).toBe(false);

    // Trimmed and whitespace-collapsed lie is accepted; the first submission stands.
    expect(harness.game.submitLie('p2', 0, '  Kauno   pilis ')).toBe('accepted');
    expect(harness.game.submitLie('p2', 0, 'Klaipėda')).toBe('ignored');
    expect(harness.game.submitLie('p2', 0, 'Neries')).toBe('ignored');

    // Exactly 80 characters is still accepted.
    expect(harness.game.submitLie('p1', 0, 'x'.repeat(80))).toBe('accepted');
    expect(harness.game.phase).toBe('lie');

    // A lie after the deadline is ignored.
    harness.clock.set(20_001);
    expect(harness.game.submitLie('p3', 0, 'Šiauliai')).toBe('ignored');
  });

  it('merges duplicate lies by case-insensitive trimmed text and pays every author', () => {
    const harness = makeFibGame([FIB_A], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
      { playerId: 'p3', nickname: 'Bronius' },
    ]);
    harness.game.start({ mode: 'fibbage' });
    expect(harness.game.submitLie('p1', 0, 'Kaunas')).toBe('accepted');
    expect(harness.game.submitLie('p2', 0, '  kaunas  ')).toBe('accepted');
    expect(harness.game.submitLie('p3', 0, 'Klaipėda')).toBe('accepted');

    // All three submitted: the vote phase opens early with merged anonymous options.
    expect(harness.game.phase).toBe('vote');
    const vote = harness.votes[0]!;
    expect(vote.options).toHaveLength(3);
    expect([...vote.options].sort()).toEqual(['Kaunas', 'Klaipėda', 'Neries']);
    // Plain texts only: no author names in the vote frame.
    for (const option of vote.options) {
      expect(option).not.toContain('Jonas');
      expect(option).not.toContain('Aistė');
      expect(option).not.toContain('Bronius');
    }

    const truth = optionIndex(vote, 'Neries');
    const merged = optionIndex(vote, 'Kaunas');
    const other = optionIndex(vote, 'Klaipėda');

    // Own-lie votes are ignored silently: p1 and p2 wrote the merged lie.
    expect(harness.game.submitVote('p1', 0, merged)).toBe(false);
    expect(harness.game.submitVote('p2', 0, merged)).toBe(false);
    // Wrong index and bad option ids are ignored too.
    expect(harness.game.submitVote('p1', 1, truth)).toBe(false);
    expect(harness.game.submitVote('p1', 0, 99)).toBe(false);
    expect(harness.game.submitVote('p1', 0, -1)).toBe(false);

    // p1 finds the truth; p2 votes for Bronius's lie; p3 votes for the merged lie.
    expect(harness.game.submitVote('p1', 0, truth)).toBe(true);
    // The first vote stands; a second vote from p1 is ignored.
    expect(harness.game.submitVote('p1', 0, other)).toBe(false);
    expect(harness.game.submitVote('p2', 0, other)).toBe(true);
    expect(harness.game.phase).toBe('vote');
    expect(harness.game.submitVote('p3', 0, merged)).toBe(true);

    // All three voted: fibreveal opens early.
    expect(harness.game.phase).toBe('fibreveal');
    const reveal = harness.fibReveals[0]!;
    expect(reveal.index).toBe(0);
    expect(reveal.prompt).toBe(FIB_A.prompt);
    expect(reveal.points).toEqual({
      p1: FIBGAGE_TRUTH_POINTS + FIBGAGE_LIE_VOTE_POINTS,
      p2: FIBGAGE_LIE_VOTE_POINTS,
      p3: FIBGAGE_LIE_VOTE_POINTS,
    });
    expect(harness.game.scoreOf('p1')).toBe(1500);
    expect(harness.game.scoreOf('p2')).toBe(500);
    expect(harness.game.scoreOf('p3')).toBe(500);

    const truthOption = reveal.options.find((option) => option.isTruth)!;
    expect(truthOption.text).toBe('Neries');
    expect(truthOption.authorNickname).toBeNull();
    expect(truthOption.votes).toBe(1);

    const mergedOption = reveal.options.find((option) => option.text === 'Kaunas')!;
    expect(mergedOption.isTruth).toBe(false);
    expect(mergedOption.votes).toBe(1);
    // A merged lie lists both authors, and both were paid above.
    expect(mergedOption.authorNickname).toBe('Jonas, Aistė');

    const otherOption = reveal.options.find((option) => option.text === 'Klaipėda')!;
    expect(otherOption.authorNickname).toBe('Bronius');
    expect(otherOption.votes).toBe(1);
  });

  it('gives each author +500 per vote their lie received, not just once', () => {
    const harness = makeFibGame([FIB_A], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
      { playerId: 'p3', nickname: 'Bronius' },
      { playerId: 'p4', nickname: 'Greta' },
    ]);
    harness.game.start({ mode: 'fibbage' });
    // p1 and p2 merge; only p3 writes a different lie, p4 writes nothing.
    harness.game.submitLie('p1', 0, 'Kaunas');
    harness.game.submitLie('p2', 0, 'kaunas');
    harness.game.submitLie('p3', 0, 'Klaipėda');
    // p4 never submitted, so the lie phase runs to its timer.
    expect(harness.game.phase).toBe('lie');
    harness.clock.advance(20_000);
    expect(harness.game.phase).toBe('vote');

    const vote = harness.votes[0]!;
    expect(vote.options).toHaveLength(3);
    const merged = optionIndex(vote, 'Kaunas');
    const other = optionIndex(vote, 'Klaipėda');
    // p3 and p4 both vote the merged lie; p1 votes the other lie; p2 votes the truth.
    expect(harness.game.submitVote('p3', 0, merged)).toBe(true);
    expect(harness.game.submitVote('p4', 0, merged)).toBe(true);
    expect(harness.game.submitVote('p1', 0, other)).toBe(true);
    expect(harness.game.submitVote('p2', 0, optionIndex(vote, 'Neries'))).toBe(true);

    expect(harness.game.phase).toBe('fibreveal');
    const reveal = harness.fibReveals[0]!;
    // Merged lie: 2 votes -> both authors get 2 x 500. Other lie: 1 vote -> p3 +500.
    expect(reveal.points).toEqual({
      p1: 1000,
      p2: 1000 + 1000,
      p3: 500,
      p4: 0,
    });
    expect(harness.game.scoreOf('p1')).toBe(1000);
    expect(harness.game.scoreOf('p2')).toBe(2000);
    expect(harness.game.scoreOf('p3')).toBe(500);
    expect(harness.game.scoreOf('p4')).toBe(0);
  });

  it('lets a participant who submitted nothing still vote and score the truth', () => {
    const harness = makeFibGame([FIB_A], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
    ]);
    harness.game.start({ mode: 'fibbage' });
    expect(harness.game.submitLie('p1', 0, 'Kaunas')).toBe('accepted');
    harness.clock.advance(20_000);
    const vote = harness.votes[0]!;
    expect([...vote.options].sort()).toEqual(['Kaunas', 'Neries']);
    expect(harness.game.submitVote('p2', 0, optionIndex(vote, 'Neries'))).toBe(true);
    expect(harness.game.submitVote('p1', 0, optionIndex(vote, 'Kaunas'))).toBe(false);
    expect(harness.game.submitVote('p1', 0, optionIndex(vote, 'Neries'))).toBe(true);
    expect(harness.game.phase).toBe('fibreveal');
    expect(harness.fibReveals[0]?.points).toEqual({ p1: 1000, p2: 1000 });
  });

  it('pays no truth bonus when nobody submitted a lie (B012)', () => {
    const harness = makeFibGame([FIB_A], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
    ]);
    harness.game.start({ mode: 'fibbage' });
    // Nobody writes a lie: the lie timer opens a vote with the truth option only.
    harness.clock.advance(20_000);
    expect(harness.game.phase).toBe('vote');
    const vote = harness.votes[0]!;
    expect(vote.options).toEqual(['Neries']);

    expect(harness.game.submitVote('p1', 0, 0)).toBe(true);
    expect(harness.game.submitVote('p2', 0, 0)).toBe(true);
    expect(harness.game.phase).toBe('fibreveal');
    // No lie -> no truth points for anyone; the vote still shows on the reveal.
    expect(harness.fibReveals[0]?.points).toEqual({ p1: 0, p2: 0 });
    expect(harness.game.scoreOf('p1')).toBe(0);
    expect(harness.game.scoreOf('p2')).toBe(0);
    expect(harness.fibReveals[0]?.options).toEqual([
      { text: 'Neries', votes: 2, isTruth: true, authorNickname: null },
    ]);
  });
});

describe('fibbage vote options and phone reveal (S09)', () => {
  it('shuffles the option list as a permutation preserving every text', () => {
    for (const seed of [1, 2, 3, 7, 42, 99]) {
      const harness = makeFibGame([FIB_A], [
        { playerId: 'p1', nickname: 'Jonas' },
        { playerId: 'p2', nickname: 'Aistė' },
        { playerId: 'p3', nickname: 'Bronius' },
      ], { random: seededRandom(seed) });
      harness.game.start({ mode: 'fibbage' });
      harness.game.submitLie('p1', 0, 'Kaunas');
      harness.game.submitLie('p2', 0, 'Klaipėda');
      harness.game.submitLie('p3', 0, 'Šiauliai');
      const vote = harness.votes[0]!;
      expect([...vote.options].sort()).toEqual(
        ['Kaunas', 'Klaipėda', 'Neries', 'Šiauliai'].sort(),
      );
      expect(new Set(vote.options).size).toBe(4);
    }
    // The generic shuffle helper never mutates and always keeps every item.
    const source = ['a', 'b', 'c'];
    const shuffled = shuffleList(source, seededRandom(5));
    expect(source).toEqual(['a', 'b', 'c']);
    expect([...shuffled].sort()).toEqual(['a', 'b', 'c']);
  });

  it('gives each phone only its own fibbage reveal and never authors or other points', () => {
    const harness = makeFibGame([FIB_A], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
      { playerId: 'p3', nickname: 'Bronius' },
    ]);
    harness.game.start({ mode: 'fibbage' });
    harness.game.submitLie('p1', 0, 'Kaunas');
    harness.game.submitLie('p2', 0, 'Klaipėda');
    harness.game.submitLie('p3', 0, 'Šiauliai');
    const vote = harness.votes[0]!;
    harness.game.submitVote('p1', 0, optionIndex(vote, 'Neries'));
    harness.game.submitVote('p2', 0, optionIndex(vote, 'Kaunas'));
    harness.game.submitVote('p3', 0, optionIndex(vote, 'Klaipėda'));

    const forP1 = harness.game.phoneFibRevealFor('p1');
    const forP2 = harness.game.phoneFibRevealFor('p2');
    const forP3 = harness.game.phoneFibRevealFor('p3');
    expect(forP1).toEqual({
      type: 'fibreveal',
      index: 0,
      correct: true,
      points: 1000 + 500,
      truthText: 'Neries',
    });
    expect(forP2).toEqual({
      type: 'fibreveal',
      index: 0,
      correct: false,
      points: 500,
      truthText: 'Neries',
    });
    // p3 voted Klaipėda; author of Šiauliai, which nobody voted for, so 0 points.
    expect(forP3).toEqual({
      type: 'fibreveal',
      index: 0,
      correct: false,
      points: 0,
      truthText: 'Neries',
    });
    for (const phone of [forP1, forP2, forP3] as PhoneFibRevealMessage[]) {
      expect(Object.keys(phone).sort()).toEqual(['correct', 'index', 'points', 'truthText', 'type']);
      expect(phone).not.toHaveProperty('options');
      expect(phone).not.toHaveProperty('authorNickname');
    }

    // A late joiner is a spectator and gets no fibbage reveal.
    harness.game.syncPlayers([
      { playerId: 'p1', connected: true, number: 1, nickname: 'Jonas' },
      { playerId: 'p2', connected: true, number: 2, nickname: 'Aistė' },
      { playerId: 'p3', connected: true, number: 3, nickname: 'Bronius' },
      { playerId: 'p4', connected: true, number: 4, nickname: 'Greta' },
    ]);
    expect(harness.game.phoneFibRevealFor('p4')).toBeNull();
    expect(harness.game.isParticipant('p4')).toBe(false);

    // Outside fibreveal nobody gets a phone fibbage reveal.
    harness.clock.advance(8_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.game.phoneFibRevealFor('p1')).toBeNull();
  });

  it('lasts 8 s in fibreveal, shows the 6 s scoreboard between questions and finishes', () => {
    const harness = makeFibGame([FIB_A, FIB_B], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
    ]);
    expect(harness.game.start({ mode: 'fibbage', durationMs: 10_000 })).toBe(true);
    expect(harness.lies[0]?.endsAt).toBe(10_000);
    harness.game.submitLie('p1', 0, 'Kaunas');
    harness.game.submitLie('p2', 0, 'Klaipėda');
    expect(harness.game.phase).toBe('vote');
    const firstVote = harness.votes[0]!;
    expect(firstVote.endsAt).toBe(harness.clock.now() + 10_000);
    harness.game.submitVote('p1', 0, optionIndex(firstVote, 'Neries'));
    harness.game.submitVote('p2', 0, optionIndex(firstVote, 'Kaunas'));
    expect(harness.game.phase).toBe('fibreveal');

    // fibreveal is fixed at 8 s even with a 10 s round duration.
    harness.clock.advance(7_999);
    expect(harness.game.phase).toBe('fibreveal');
    harness.clock.advance(1);
    expect(harness.game.phase).toBe('scoreboard');
    expect(harness.scoreboards).toHaveLength(1);
    harness.clock.advance(6_000);
    expect(harness.game.phase).toBe('lie');
    expect(harness.lies).toHaveLength(2);
    expect(harness.lies[1]?.index).toBe(1);
    expect(harness.lies[1]?.total).toBe(2);
    expect(harness.lies[1]?.prompt).toBe(FIB_B.prompt);

    // Second question: both submit and vote; the last fibreveal ends in finished.
    harness.game.submitLie('p1', 1, 'Birželio');
    harness.game.submitLie('p2', 1, 'Rugpjūčio');
    const secondVote = harness.votes[1]!;
    harness.game.submitVote('p1', 1, optionIndex(secondVote, 'Liepos'));
    harness.game.submitVote('p2', 1, optionIndex(secondVote, 'Birželio'));
    expect(harness.game.phase).toBe('fibreveal');
    harness.clock.advance(8_000);
    expect(harness.game.phase).toBe('finished');
    expect(harness.scoreboards).toHaveLength(2);
    expect(harness.game.currentQuestion).toBeNull();
    expect(harness.game.currentFibReveal).toBeNull();

    // playAgain returns to the lobby with the mode reset to classic.
    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.phase).toBe('lobby');
    expect(harness.game.scoreOf('p1')).toBe(0);
    expect(harness.game.start({ mode: 'classic' })).toBe(true);
    expect(harness.questions[0]?.prompt).toBe(CLASSIC_A.prompt);
  });

  it('ends lie and vote on the timer when connected players stay silent', () => {
    const harness = makeFibGame([FIB_A], [
      { playerId: 'p1', nickname: 'Jonas' },
      { playerId: 'p2', nickname: 'Aistė' },
    ], { durationMs: 30_000 });
    harness.game.start({ mode: 'fibbage' });
    harness.game.submitLie('p1', 0, 'Kaunas');
    // p2 stays silent: no early end.
    harness.clock.advance(29_999);
    expect(harness.game.phase).toBe('lie');
    harness.clock.advance(1);
    expect(harness.game.phase).toBe('vote');
    expect(harness.votes).toHaveLength(1);
    const vote = harness.votes[0]!;
    expect([...vote.options].sort()).toEqual(['Kaunas', 'Neries']);
    // p1 votes the truth; p2 stays silent, so the vote timer ends the phase.
    expect(harness.game.submitVote('p1', 0, optionIndex(vote, 'Neries'))).toBe(true);
    harness.clock.advance(30_000);
    expect(harness.game.phase).toBe('fibreveal');
    expect(harness.fibReveals[0]?.points).toEqual({ p1: 1000, p2: 0 });
  });
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import {
  Game,
  parseStartGameOptions,
  shuffleList,
  type ClassicQuestion,
  type FibbageQuestion,
  type GameClock,
  type GameEvent,
} from '../src/server/game.js';
import type {
  LieMessage,
  PlayerView,
  QuestionMessage,
  ScoreboardMessage,
  ServerMessage,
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

function classicQuestion(
  id: string,
  difficulty: ClassicQuestion['difficulty'],
  category = 'geografija',
): ClassicQuestion {
  return {
    id,
    category,
    categoryLabel: 'Geografija',
    difficulty,
    type: 'multiple_choice',
    prompt: `Klausimas ${id}`,
    answers: ['Taip'],
    choices: ['Taip', 'Ne', 'Gal', 'Nežinau'],
  };
}

function fibbageQuestion(
  id: string,
  difficulty: FibbageQuestion['difficulty'],
): FibbageQuestion {
  return {
    id,
    category: 'geografija',
    categoryLabel: 'Geografija',
    difficulty,
    type: 'fibbage',
    prompt: `Fibbage ${id} ___`,
    answers: [`Tiesa ${id}`],
  };
}

interface Harness {
  game: Game;
  clock: FakeClock;
  questions: QuestionMessage[];
  lies: LieMessage[];
  scoreboards: ScoreboardMessage[];
}

function makeGame(options: {
  questions: ClassicQuestion[];
  fibbageQuestions?: FibbageQuestion[];
  random?: () => number;
}): Harness {
  const clock = new FakeClock();
  const questions: QuestionMessage[] = [];
  const lies: LieMessage[] = [];
  const scoreboards: ScoreboardMessage[] = [];
  const game = new Game({
    questions: options.questions,
    ...(options.fibbageQuestions === undefined
      ? {}
      : { fibbageQuestions: options.fibbageQuestions }),
    clock,
    random: options.random ?? (() => 0.999999),
    questionDurationMs: 20_000,
    revealDurationMs: 5_000,
    fibRevealDurationMs: 8_000,
    scoreboardDurationMs: 6_000,
    onEvent: (event: GameEvent) => {
      if (event.type === 'question') questions.push(event.message);
      else if (event.type === 'lie') lies.push(event.message);
      else if (event.type === 'scoreboard') scoreboards.push(event.message);
    },
  });
  game.syncPlayers([{ playerId: 'p1', connected: true, number: 1, nickname: 'P1' }]);
  return { game, clock, questions, lies, scoreboards };
}

describe('round options (S16, D038)', () => {
  it('draws the filtered pool in shuffled order, not pack order, for classic and fibbage', () => {
    const classic = [
      classicQuestion('c1', 'easy'),
      classicQuestion('c2', 'easy'),
      classicQuestion('c3', 'easy'),
      classicQuestion('c4', 'easy'),
    ];
    const expectedClassic = shuffleList(classic, seededRandom(7));
    // A seed that moves at least one question away from pack order.
    expect(expectedClassic.map((question) => question.id)).not.toEqual(classic.map((q) => q.id));

    const classicHarness = makeGame({ questions: classic, random: seededRandom(7) });
    expect(classicHarness.game.start({})).toBe(true);
    expect(classicHarness.questions[0]?.prompt).toBe(expectedClassic[0]?.prompt);
    for (let index = 0; index < classic.length; index += 1) {
      classicHarness.clock.advance(20_000);
      classicHarness.clock.advance(5_000);
      if (index < classic.length - 1) classicHarness.clock.advance(6_000);
    }
    expect(classicHarness.game.phase).toBe('finished');
    expect(classicHarness.questions.map((question) => question.index)).toEqual([0, 1, 2, 3]);
    expect(classicHarness.questions[0]?.prompt).toBe(expectedClassic[0]?.prompt);

    const fibbage = [
      fibbageQuestion('f1', 'easy'),
      fibbageQuestion('f2', 'easy'),
      fibbageQuestion('f3', 'easy'),
    ];
    const expectedFibbage = shuffleList(fibbage, seededRandom(11));
    expect(expectedFibbage.map((question) => question.id)).not.toEqual(fibbage.map((q) => q.id));

    const fibHarness = makeGame({
      questions: [],
      fibbageQuestions: fibbage,
      random: seededRandom(11),
    });
    expect(fibHarness.game.start({ mode: 'fibbage' })).toBe(true);
    expect(fibHarness.lies[0]?.prompt).toBe(expectedFibbage[0]?.prompt);
  });

  it('keeps only hard questions for classic and fibbage when difficulty is hard', () => {
    const classic = [
      classicQuestion('c1', 'easy'),
      classicQuestion('c2', 'medium'),
      classicQuestion('c3', 'hard'),
      classicQuestion('c4', 'hard'),
    ];
    const classicHarness = makeGame({ questions: classic });
    expect(classicHarness.game.start({ difficulty: 'hard' })).toBe(true);
    expect(classicHarness.game.questionCount).toBe(2);
    expect(classicHarness.questions[0]?.total).toBe(2);
    expect(['Klausimas c3', 'Klausimas c4']).toContain(classicHarness.questions[0]?.prompt);

    const fibbage = [
      fibbageQuestion('f1', 'easy'),
      fibbageQuestion('f2', 'hard'),
      fibbageQuestion('f3', 'medium'),
    ];
    const fibHarness = makeGame({ questions: [], fibbageQuestions: fibbage });
    expect(fibHarness.game.start({ mode: 'fibbage', difficulty: 'hard' })).toBe(true);
    expect(fibHarness.game.questionCount).toBe(1);
    expect(fibHarness.lies[0]).toMatchObject({
      index: 0,
      total: 1,
      prompt: 'Fibbage f2 ___',
    });
  });

  it('answers no_questions when the difficulty filter empties the pool', () => {
    const harness = makeGame({ questions: [classicQuestion('c1', 'easy')] });
    expect(harness.game.start({ difficulty: 'hard' })).toBe(false);
    expect(harness.game.phase).toBe('lobby');
    expect(harness.questions).toHaveLength(0);

    const fibHarness = makeGame({
      questions: [],
      fibbageQuestions: [fibbageQuestion('f1', 'easy')],
    });
    expect(fibHarness.game.start({ mode: 'fibbage', difficulty: 'hard' })).toBe(false);
    expect(fibHarness.game.phase).toBe('lobby');
  });

  it('caps the planned total at questionCount and finishes after that many questions', () => {
    const pool = Array.from({ length: 8 }, (_, index) =>
      classicQuestion(`c${index + 1}`, 'easy'),
    );
    const harness = makeGame({ questions: pool });
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    expect(harness.game.questionCount).toBe(5);
    expect(harness.questions[0]?.total).toBe(5);

    for (let index = 0; index < 5; index += 1) {
      harness.clock.advance(20_000);
      harness.clock.advance(5_000);
      if (index < 4) {
        expect(harness.game.phase).toBe('scoreboard');
        harness.clock.advance(6_000);
        expect(harness.game.phase).toBe('question');
        expect(harness.questions[index + 1]?.total).toBe(5);
      }
    }
    expect(harness.game.phase).toBe('finished');
    expect(harness.questions).toHaveLength(5);
    expect(harness.questions.map((question) => question.index)).toEqual([0, 1, 2, 3, 4]);
  });

  it('still starts with fewer questions than the requested count and plays what exists', () => {
    const harness = makeGame({
      questions: [classicQuestion('c1', 'easy'), classicQuestion('c2', 'easy')],
    });
    expect(harness.game.start({ questionCount: 20 })).toBe(true);
    expect(harness.game.questionCount).toBe(2);
    expect(harness.questions[0]?.total).toBe(2);
  });

  it('drops invalid difficulty and questionCount frames, and keeps mixed/10 when missing', () => {
    for (const difficulty of ['extreme', 'Easy', 'mixed ', 1, null, '']) {
      expect(parseStartGameOptions({ difficulty })).toBeNull();
    }
    for (const questionCount of [0, 1, 7, 25, -5, '10', 10.5, null]) {
      expect(parseStartGameOptions({ questionCount })).toBeNull();
    }

    const missing = parseStartGameOptions({});
    expect(missing).not.toBeNull();
    expect(missing?.difficulty).toBe('mixed');
    expect(missing?.questionCount).toBe(10);

    for (const difficulty of ['mixed', 'easy', 'medium', 'hard'] as const) {
      const options = parseStartGameOptions({ mode: 'fibbage', difficulty });
      expect(options?.difficulty).toBe(difficulty);
    }
    for (const questionCount of [5, 10, 15, 20] as const) {
      expect(parseStartGameOptions({ questionCount })?.questionCount).toBe(questionCount);
    }
  });
});

interface RoomMessage {
  type: 'room';
  phase: string;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
}

type Waiter = { match: (message: ServerMessage) => boolean; resolve: (message: ServerMessage) => void };

class Client {
  private readonly queue: ServerMessage[] = [];
  private readonly waiters: Waiter[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      const waiter = this.waiters.find((candidate) => candidate.match(message));
      if (waiter !== undefined) {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        waiter.resolve(message);
        return;
      }
      this.queue.push(message);
    });
  }

  static connect(port: number): Promise<Client> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      socket.once('open', () => resolve(new Client(socket)));
      socket.once('error', reject);
    });
  }

  send(message: unknown): void {
    this.socket.send(JSON.stringify(message));
  }

  next(type: string, timeoutMs = 3000): Promise<ServerMessage> {
    return this.waitMatching((message) => message.type === type, timeoutMs);
  }

  waitMatching(match: (message: ServerMessage) => boolean, timeoutMs = 3000): Promise<ServerMessage> {
    const index = this.queue.findIndex(match);
    if (index >= 0) return Promise.resolve(this.queue.splice(index, 1)[0]!);
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        match,
        resolve: (message) => {
          clearTimeout(timer);
          resolve(message);
        },
      };
      const timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        reject(new Error('Timed out waiting for a matching message'));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  close(): void {
    this.socket.close();
  }
}

describe('round options over WebSocket (S16)', () => {
  it('plays only easy questions and finishes after 5 when asked for easy / 5', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-round-options-'));
    const easyPrompts = Array.from({ length: 6 }, (_, index) => `Lengvas klausimas ${index + 1}`);
    const hardPrompts = ['Sunku 1', 'Sunku 2', 'Sunku 3'];
    const questions = [
      ...easyPrompts.map((prompt, index) => ({
        id: `easy-${index + 1}`,
        category: 'geografija',
        difficulty: 'easy',
        type: 'multiple_choice',
        prompt,
        answers: ['Taip'],
        choices: ['Taip', 'Ne', 'Gal', 'Nežinau'],
      })),
      ...hardPrompts.map((prompt, index) => ({
        id: `hard-${index + 1}`,
        category: 'geografija',
        difficulty: 'hard',
        type: 'multiple_choice',
        prompt,
        answers: ['Taip'],
        choices: ['Taip', 'Ne', 'Gal', 'Nežinau'],
      })),
    ];
    writeFileSync(
      path.join(dir, 'round-options.json'),
      JSON.stringify({
        schemaVersion: 1,
        pack: 'round-options',
        categories: { geografija: 'Geografija' },
        questions,
      }),
    );

    const { server } = createKvizerisServer({
      webRoot: path.join(projectRoot, 'dist', 'web'),
      questionsDir: dir,
      fallbackPort: 0,
      questionDurationMs: 40,
      revealDurationMs: 20,
      scoreboardDurationMs: 20,
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const tv = await Client.connect(port);
    try {
      tv.send({ type: 'host' });
      const room = (await tv.next('room')) as unknown as RoomMessage;
      expect(room.phase).toBe('lobby');

      tv.send({ type: 'startGame', difficulty: 'easy', questionCount: 5 });

      for (let index = 0; index < 5; index += 1) {
        const question = (await tv.next('question')) as QuestionMessage;
        expect(question.index).toBe(index);
        expect(question.total).toBe(5);
        expect(easyPrompts).toContain(question.prompt);
        expect(hardPrompts).not.toContain(question.prompt);
        await tv.next('reveal');
      }

      // After the fifth reveal the run finishes; no sixth question ever opens.
      const finished = (await tv.waitMatching(
        (message) => message.type === 'room' && (message as unknown as RoomMessage).phase === 'finished',
      )) as unknown as RoomMessage;
      expect(finished.phase).toBe('finished');
      await expect(tv.next('question', 150)).rejects.toThrow();
    } finally {
      tv.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);
});

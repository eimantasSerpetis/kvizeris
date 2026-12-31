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
  type ClassicQuestion,
  type FibbageQuestion,
  type GameClock,
  type GameEvent,
} from '../src/server/game.js';
import {
  RECENT_QUESTION_LIMIT,
  type LieMessage,
  type PlayerView,
  type QuestionMessage,
  type ServerMessage,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Deterministic clock: `advance` fires timers in time order without real delays. */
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

/** Prompts never embed the id, so a serialized frame can be checked for the id itself. */
function classicQuestion(number: number, id = `c${number}`): ClassicQuestion {
  return {
    id,
    category: 'geografija',
    categoryLabel: 'Geografija',
    difficulty: 'easy',
    type: 'multiple_choice',
    prompt: `Klausimas numeris ${number}`,
    answers: ['Taip'],
    choices: ['Taip', 'Ne', 'Gal', 'Nežinau'],
  };
}

function fibbageQuestion(number: number, id = `f${number}`): FibbageQuestion {
  return {
    id,
    category: 'geografija',
    categoryLabel: 'Geografija',
    difficulty: 'easy',
    type: 'fibbage',
    prompt: `Fibbage klausimas ${number} ___`,
    answers: [`Tiesa ${number}`],
  };
}

interface Harness {
  game: Game;
  clock: FakeClock;
  questions: QuestionMessage[];
  lies: LieMessage[];
  events: GameEvent[];
}

function makeGame(options: {
  questions: ClassicQuestion[];
  fibbageQuestions?: FibbageQuestion[];
  random?: () => number;
}): Harness {
  const clock = new FakeClock();
  const questions: QuestionMessage[] = [];
  const lies: LieMessage[] = [];
  const events: GameEvent[] = [];
  const game = new Game({
    questions: options.questions,
    ...(options.fibbageQuestions === undefined
      ? {}
      : { fibbageQuestions: options.fibbageQuestions }),
    clock,
    random: options.random ?? seededRandom(1),
    questionDurationMs: 20_000,
    revealDurationMs: 5_000,
    fibRevealDurationMs: 8_000,
    scoreboardDurationMs: 6_000,
    onEvent: (event: GameEvent) => {
      events.push(event);
      if (event.type === 'question') questions.push(event.message);
      else if (event.type === 'lie') lies.push(event.message);
    },
  });
  game.syncPlayers([{ playerId: 'p1', connected: true, number: 1, nickname: 'P1' }]);
  return { game, clock, questions, lies, events };
}

/** Advances through `count` classic questions without any answer: 20 s + 5 s + 6 s each. */
function finishClassic(harness: Harness, count: number): void {
  for (let index = 0; index < count; index += 1) {
    harness.clock.advance(20_000);
    harness.clock.advance(5_000);
    if (index < count - 1) harness.clock.advance(6_000);
  }
}

/** Advances through `count` fibbage questions with no lies or votes: 20 s + 20 s + 8 s + 6 s. */
function finishFibbage(harness: Harness, count: number): void {
  for (let index = 0; index < count; index += 1) {
    harness.clock.advance(20_000);
    harness.clock.advance(20_000);
    harness.clock.advance(8_000);
    if (index < count - 1) harness.clock.advance(6_000);
  }
}

describe('recent questions (S17, D039)', () => {
  it('plays a second game in the same room without repeating a question from the first', () => {
    const pool = Array.from({ length: 12 }, (_, index) => classicQuestion(index + 1));
    const harness = makeGame({ questions: pool, random: seededRandom(5) });
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    finishClassic(harness, 5);
    expect(harness.game.phase).toBe('finished');
    const first = harness.questions.map((question) => question.prompt);
    expect(new Set(first).size).toBe(5);

    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    expect(harness.game.questionCount).toBe(5);
    finishClassic(harness, 5);
    expect(harness.game.phase).toBe('finished');
    const second = harness.questions.slice(5).map((question) => question.prompt);
    expect(new Set(second).size).toBe(5);
    for (const prompt of second) expect(first).not.toContain(prompt);
  });

  it('relaxes the oldest recent ids one by one when a pool of 6 cannot fill 5 questions', () => {
    const pool = Array.from({ length: 6 }, (_, index) => classicQuestion(index + 1));
    const idByPrompt = new Map(pool.map((question) => [question.prompt, question.id]));
    const harness = makeGame({ questions: pool, random: seededRandom(9) });
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    finishClassic(harness, 5);
    expect(harness.game.phase).toBe('finished');
    const firstIds = harness.questions.map((question) => idByPrompt.get(question.prompt)!);
    expect(firstIds).toHaveLength(5);
    expect(harness.game.recentQuestionIds).toEqual(firstIds);
    const newest = firstIds[firstIds.length - 1]!;

    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    expect(harness.game.questionCount).toBe(5);
    expect(harness.questions[5]?.total).toBe(5);
    finishClassic(harness, 5);
    expect(harness.game.phase).toBe('finished');
    const secondIds = harness.questions.slice(5).map((question) => idByPrompt.get(question.prompt)!);
    expect(secondIds).toHaveLength(5);
    // The four oldest ids of game 1 were relaxed; only the newest stays excluded.
    expect(secondIds).not.toContain(newest);
    expect([...secondIds].sort()).toEqual(
      pool
        .map((question) => question.id)
        .filter((id) => id !== newest)
        .sort(),
    );
  });

  it('caps the recent list at RECENT_QUESTION_LIMIT = 20 ids', () => {
    expect(RECENT_QUESTION_LIMIT).toBe(20);
    const pool = Array.from({ length: 30 }, (_, index) => classicQuestion(index + 1));
    const idByPrompt = new Map(pool.map((question) => [question.prompt, question.id]));
    const harness = makeGame({ questions: pool, random: seededRandom(21) });
    expect(harness.game.start({ questionCount: 20 })).toBe(true);
    finishClassic(harness, 20);
    expect(harness.game.phase).toBe('finished');
    const firstIds = harness.questions.map((question) => idByPrompt.get(question.prompt)!);
    expect(firstIds).toHaveLength(20);
    expect(harness.game.recentQuestionIds).toEqual(firstIds);

    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.start({ questionCount: 20 })).toBe(true);
    finishClassic(harness, 20);
    expect(harness.game.phase).toBe('finished');
    const secondIds = harness.questions.slice(20).map((question) => idByPrompt.get(question.prompt)!);
    expect(secondIds).toHaveLength(20);
    // The 20 newest shown ids are the whole list; game 1's newest unplayed-back id fell out.
    expect(harness.game.recentQuestionIds).toHaveLength(20);
    expect(harness.game.recentQuestionIds).toEqual(secondIds);
    expect(harness.game.recentQuestionIds).not.toContain(firstIds[19]);
  });

  it('keeps one shared recent list across classic and fibbage games', () => {
    const classic = [classicQuestion(1, 'shared-id'), classicQuestion(2, 'classic-only')];
    const fibbage = [
      fibbageQuestion(1, 'shared-id'),
      ...Array.from({ length: 5 }, (_, index) => fibbageQuestion(index + 2)),
    ];
    const classicByPrompt = new Map(classic.map((question) => [question.prompt, question.id]));
    const harness = makeGame({
      questions: classic,
      fibbageQuestions: fibbage,
      random: seededRandom(13),
    });
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    finishClassic(harness, 2);
    expect(harness.game.phase).toBe('finished');
    const classicIds = harness.questions.map(
      (question) => classicByPrompt.get(question.prompt)!,
    );
    expect(harness.game.recentQuestionIds).toEqual(classicIds);

    // The fibbage draw excludes the shared id shown in classic; classic-only is not in the
    // fibbage pool, so the remaining 5 fibbage questions are enough and nothing relaxes.
    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.start({ mode: 'fibbage', questionCount: 5 })).toBe(true);
    expect(harness.game.questionCount).toBe(5);
    expect(harness.lies[0]?.prompt).not.toBe(fibbage[0]?.prompt);
    expect(harness.game.recentQuestionIds.slice(0, 2)).toEqual(classicIds);
    expect(harness.game.recentQuestionIds).toHaveLength(3);
  });

  it('relaxes recent ids inside a fibbage draw when its pool is too small (B064)', () => {
    // Classic shows five questions; the fibbage pool reuses three of those ids and adds
    // two new ones, so drawing five has to relax three recent ids instead of refusing to
    // start.
    const classic = Array.from({ length: 5 }, (_, index) => classicQuestion(index + 1));
    const fibbage = [
      fibbageQuestion(1, 'c1'),
      fibbageQuestion(2, 'c2'),
      fibbageQuestion(3, 'c3'),
      fibbageQuestion(4, 'f4'),
      fibbageQuestion(5, 'f5'),
    ];
    const idByPrompt = new Map(fibbage.map((question) => [question.prompt, question.id]));
    const harness = makeGame({
      questions: classic,
      fibbageQuestions: fibbage,
      random: seededRandom(13),
    });
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    finishClassic(harness, 5);
    expect(harness.game.phase).toBe('finished');
    expect(harness.game.recentQuestionIds).toHaveLength(5);

    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.start({ mode: 'fibbage', questionCount: 5 })).toBe(true);
    expect(harness.game.questionCount).toBe(5);
    finishFibbage(harness, 5);
    expect(harness.game.phase).toBe('finished');
    const shownIds = harness.lies.map((lie) => idByPrompt.get(lie.prompt) ?? lie.prompt);
    expect(shownIds).toHaveLength(5);
    expect([...shownIds].sort()).toEqual(['c1', 'c2', 'c3', 'f4', 'f5']);
    // The two classic ids the fibbage pool never used were kept, and the five shown fibbage
    // ids were recorded again.
    expect([...harness.game.recentQuestionIds].sort()).toEqual([
      'c1',
      'c2',
      'c3',
      'c4',
      'c5',
      'f4',
      'f5',
    ]);
  });

  it('keeps classic recent ids when a short fibbage draw relaxes its own pool (B061)', () => {
    const classic = [
      classicQuestion(1, 'classic-1'),
      classicQuestion(2, 'classic-2'),
      classicQuestion(3, 'shared-1'),
      classicQuestion(4, 'shared-2'),
      classicQuestion(5, 'classic-5'),
    ];
    const fibbage = [fibbageQuestion(1, 'shared-1'), fibbageQuestion(2, 'shared-2')];
    const harness = makeGame({
      questions: classic,
      fibbageQuestions: fibbage,
      random: seededRandom(17),
    });
    expect(harness.game.start({ questionCount: 5 })).toBe(true);
    finishClassic(harness, 5);
    expect(harness.game.phase).toBe('finished');
    expect(harness.game.recentQuestionIds).toHaveLength(5);

    // The fibbage pool is exactly the two shared ids, so the draw must relax those two
    // and nothing else: the three classic-only ids stay remembered.
    expect(harness.game.playAgain()).toBe(true);
    expect(harness.game.start({ mode: 'fibbage', questionCount: 5 })).toBe(true);
    expect(harness.game.questionCount).toBe(2);
    expect([...harness.game.recentQuestionIds.slice(0, 3)].sort()).toEqual([
      'classic-1',
      'classic-2',
      'classic-5',
    ]);

    finishFibbage(harness, 2);
    expect(harness.game.phase).toBe('finished');
    expect(harness.game.recentQuestionIds).toContain('classic-1');
    expect(harness.game.recentQuestionIds).toContain('classic-2');
    expect(harness.game.recentQuestionIds).toContain('classic-5');
  });

  it('never puts a question id in a game event sent to clients', () => {
    const classic = Array.from({ length: 3 }, (_, index) =>
      classicQuestion(index + 1, `secret-classic-${index + 1}`),
    );
    const classicHarness = makeGame({ questions: classic, random: seededRandom(2) });
    expect(classicHarness.game.start({})).toBe(true);
    finishClassic(classicHarness, 3);
    expect(classicHarness.game.phase).toBe('finished');

    const fibbage = Array.from({ length: 2 }, (_, index) =>
      fibbageQuestion(index + 1, `secret-fib-${index + 1}`),
    );
    const fibHarness = makeGame({ questions: [], fibbageQuestions: fibbage, random: seededRandom(4) });
    expect(fibHarness.game.start({ mode: 'fibbage' })).toBe(true);
    // lie 20 s -> vote 20 s -> fibreveal 8 s -> scoreboard 6 s -> lie 20 s -> vote 20 s ->
    // fibreveal 8 s -> finished.
    for (const step of [20_000, 20_000, 8_000, 6_000, 20_000, 20_000, 8_000]) {
      fibHarness.clock.advance(step);
    }
    expect(fibHarness.game.phase).toBe('finished');

    const serialized = JSON.stringify([...classicHarness.events, ...fibHarness.events]);
    for (const question of [...classic, ...fibbage]) {
      expect(serialized).not.toContain(question.id);
    }
    expect(serialized.toLowerCase()).not.toContain('recent');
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
  readonly raw: string[] = [];
  private readonly queue: ServerMessage[] = [];
  private readonly waiters: Waiter[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.on('message', (data) => {
      const text = data.toString();
      this.raw.push(text);
      const message = JSON.parse(text) as ServerMessage;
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

describe('recent questions over WebSocket (S17)', () => {
  it('plays two games in one room with no question id repeating while enough exist', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-recent-'));
    const ids = Array.from({ length: 12 }, (_, index) => `recent-id-${index + 1}`);
    const questions = ids.map((id, index) => ({
      id,
      category: 'geografija',
      difficulty: 'easy',
      type: 'multiple_choice',
      prompt: `Klausimas numeris ${index + 1}`,
      answers: ['Taip'],
      choices: ['Taip', 'Ne', 'Gal', 'Nežinau'],
    }));
    writeFileSync(
      path.join(dir, 'recent.json'),
      JSON.stringify({
        schemaVersion: 1,
        pack: 'recent',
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
    let phone: Client | null = null;
    try {
      tv.send({ type: 'host' });
      const room = (await tv.next('room')) as unknown as RoomMessage;
      expect(room.phase).toBe('lobby');

      phone = await Client.connect(port);
      phone.send({ type: 'join', code: room.code, nickname: 'Aistė' });
      await phone.next('joined');
      await tv.waitMatching(
        (message) =>
          message.type === 'room' && (message as unknown as RoomMessage).players.length === 1,
      );

      const firstGame: string[] = [];
      tv.send({ type: 'startGame', questionCount: 5 });
      for (let index = 0; index < 5; index += 1) {
        const question = (await tv.next('question')) as QuestionMessage;
        expect(question.index).toBe(index);
        expect(question.total).toBe(5);
        firstGame.push(question.prompt);
        await tv.next('reveal');
      }
      await tv.waitMatching(
        (message) =>
          message.type === 'room' && (message as unknown as RoomMessage).phase === 'finished',
      );
      expect(new Set(firstGame).size).toBe(5);

      tv.send({ type: 'playAgain' });
      await tv.waitMatching(
        (message) => message.type === 'room' && (message as unknown as RoomMessage).phase === 'lobby',
      );

      const secondGame: string[] = [];
      tv.send({ type: 'startGame', questionCount: 5 });
      for (let index = 0; index < 5; index += 1) {
        const question = (await tv.next('question')) as QuestionMessage;
        expect(question.index).toBe(index);
        expect(question.total).toBe(5);
        secondGame.push(question.prompt);
        await tv.next('reveal');
      }
      await tv.waitMatching(
        (message) =>
          message.type === 'room' && (message as unknown as RoomMessage).phase === 'finished',
      );
      expect(new Set(secondGame).size).toBe(5);
      for (const prompt of secondGame) expect(firstGame).not.toContain(prompt);

      // Neither the TV nor the phone ever receives a question id or the recent list.
      for (const raw of [...tv.raw, ...phone.raw]) {
        for (const id of ids) expect(raw).not.toContain(id);
        expect(raw.toLowerCase()).not.toContain('recent');
      }
    } finally {
      phone?.close();
      tv.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);
});

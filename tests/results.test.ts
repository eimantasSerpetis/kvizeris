import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type { GameClock } from '../src/server/game.js';
import type {
  JoinedMessage,
  PlayerView,
  ProgressMessage,
  QuestionMessage,
  RevealMessage,
  ScoreboardMessage,
  ServerMessage,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface RoomMessage {
  type: 'room';
  phase: string;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
  hostConnected?: boolean;
}

interface SeedQuestion {
  answers: string[];
  choices: string[];
}

const seedPack = JSON.parse(
  readFileSync(path.join(projectRoot, 'tests', 'fixtures', 'questions', 'lt-basics.json'), 'utf8'),
) as { questions: Array<Record<string, unknown>> };

const classicByPrompt = new Map<string, SeedQuestion>();
for (const question of seedPack.questions) {
  if (question.type !== 'multiple_choice' && question.type !== 'true_false') continue;
  classicByPrompt.set(String(question.prompt), {
    answers: question.answers as string[],
    choices: question.choices as string[],
  });
}

/**
 * Deterministic clock (B010): the tests drive the round timers themselves instead of
 * relying on wall-clock margins between answers or on real delays between frames.
 */
class ManualClock implements GameClock {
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
    if (index >= 0) {
      return Promise.resolve(this.queue.splice(index, 1)[0]!);
    }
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

  /** Drops every already received frame so the next wait only sees new ones. */
  drain(): void {
    this.queue.length = 0;
  }

  close(): void {
    this.socket.close();
  }
}

interface TestServer {
  port: number;
  close(): Promise<void>;
}

async function startServer(timings: {
  clock: ManualClock;
  questionDurationMs?: number;
  revealDurationMs?: number;
  scoreboardDurationMs?: number;
}): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'questions'),
    fallbackPort: 0,
    clock: timings.clock,
    questionDurationMs: timings.questionDurationMs ?? 3000,
    revealDurationMs: timings.revealDurationMs ?? 60,
    scoreboardDurationMs: timings.scoreboardDurationMs ?? 60,
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function hostRoom(port: number, clients: Client[]): Promise<{ tv: Client; code: string }> {
  const tv = await Client.connect(port);
  clients.push(tv);
  tv.send({ type: 'host' });
  const room = (await tv.next('room')) as unknown as RoomMessage;
  return { tv, code: room.code };
}

async function joinPhone(
  port: number,
  clients: Client[],
  code: string,
  nickname: string,
): Promise<{ phone: Client; joined: JoinedMessage }> {
  const phone = await Client.connect(port);
  clients.push(phone);
  phone.send({ type: 'join', code, nickname });
  const joined = (await phone.next('joined')) as JoinedMessage;
  return { phone, joined };
}

function roomWaiter(match: (room: RoomMessage) => boolean): (message: ServerMessage) => boolean {
  return (message) =>
    message.type === 'room' && match(message as unknown as RoomMessage);
}

describe('scoreboard, podium and play again over WebSocket', () => {
  it('shows the scoreboard between questions, finishes with the podium and restarts in the room', async () => {
    const clock = new ManualClock();
    const server = await startServer({
      clock,
      questionDurationMs: 3000,
      revealDurationMs: 60,
      scoreboardDurationMs: 60,
    });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const playerA = await joinPhone(server.port, clients, code, 'Aistė');
      const playerB = await joinPhone(server.port, clients, code, 'Bronius');

      await tv.waitMatching(
        roomWaiter((room) => room.players.filter((player) => player.connected).length === 2),
      );

      tv.send({ type: 'startGame' });

      const scores = new Map<string, number>([
        [playerA.joined.playerId, 0],
        [playerB.joined.playerId, 0],
      ]);

      for (let index = 0; index < 4; index += 1) {
        const tvQuestion = (await tv.next('question')) as QuestionMessage;
        await playerA.phone.next('question');
        await playerB.phone.next('question');
        expect(await tv.next('progress')).toEqual({
          type: 'progress',
          answered: 0,
          total: 2,
          answeredIds: [],
        });
        expect(tvQuestion.endsAt).toBe(clock.now() + 3000);

        const source = classicByPrompt.get(tvQuestion.prompt)!;
        const correctIndex = tvQuestion.choices.indexOf(source.answers[0]!);

        // B010: the clock, not wall time, decides the score. Aistė answers at once (1000),
        // Bronius with half the window left (750).
        const openedAt = clock.now();
        playerA.phone.send({ type: 'answer', index, choice: correctIndex });
        expect(await tv.next('progress')).toEqual({
          type: 'progress',
          answered: 1,
          total: 2,
          answeredIds: [playerA.joined.playerId],
        });
        clock.set(openedAt + 1500);
        playerB.phone.send({ type: 'answer', index, choice: correctIndex });
        const full = (await tv.next('progress')) as ProgressMessage;
        expect(full).toEqual({
          type: 'progress',
          answered: 2,
          total: 2,
          answeredIds: [playerA.joined.playerId, playerB.joined.playerId],
        });

        const reveal = (await tv.next('reveal')) as RevealMessage;
        expect(reveal.index).toBe(index);
        await playerA.phone.next('reveal');
        await playerB.phone.next('reveal');

        expect(reveal.points[playerA.joined.playerId]).toBe(1000);
        expect(reveal.points[playerB.joined.playerId]).toBe(750);
        scores.set(playerA.joined.playerId, scores.get(playerA.joined.playerId)! + 1000);
        scores.set(playerB.joined.playerId, scores.get(playerB.joined.playerId)! + 750);

        if (index === 3) continue;

        // Every reveal except the last is followed by the scoreboard phase.
        clock.advance(60);
        const between = (await tv.waitMatching(
          roomWaiter((room) => room.phase === 'scoreboard'),
        )) as unknown as RoomMessage;
        expect(between.phase).toBe('scoreboard');

        const scoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
        expect(scoreboard.type).toBe('scoreboard');
        expect(scoreboard.standings).toHaveLength(2);
        expect(scoreboard.standings.map((entry) => entry.score)).toEqual([
          scores.get(playerA.joined.playerId),
          scores.get(playerB.joined.playerId),
        ]);
        expect(scoreboard.standings.map((entry) => entry.number)).toEqual([1, 2]);
        // B004: the frame carries the server deadline of the next question.
        expect(scoreboard.endsAt).toBe(clock.now() + 60);
        // The phone gets the same frame so it can show its own place.
        expect(await playerA.phone.next('scoreboard')).toEqual(scoreboard);

        if (index === 0) {
          // Before the first scoreboard every deltaRank is 0.
          expect(scoreboard.standings.map((entry) => entry.deltaRank)).toEqual([0, 0]);
        }
        clock.advance(60);
      }

      // The last reveal goes straight to finished, which also carries the final standings.
      clock.advance(60);
      const finished = (await tv.waitMatching(
        roomWaiter((room) => room.phase === 'finished'),
      )) as unknown as RoomMessage;
      const finalScoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
      expect(finalScoreboard.endsAt).toBeNull();
      expect(finalScoreboard.standings.map((entry) => entry.playerId)).toEqual([
        playerA.joined.playerId,
        playerB.joined.playerId,
      ]);
      expect(finalScoreboard.standings.map((entry) => entry.score)).toEqual([
        scores.get(playerA.joined.playerId),
        scores.get(playerB.joined.playerId),
      ]);
      expect(finalScoreboard.standings.map((entry) => entry.nickname)).toEqual(['Aistė', 'Bronius']);
      const finalA = finished.players.find((player) => player.playerId === playerA.joined.playerId);
      expect(finalA?.score).toBe(scores.get(playerA.joined.playerId));

      // A phone's playAgain is ignored: the room never returns to lobby.
      tv.drain();
      playerA.phone.drain();
      playerA.phone.send({ type: 'playAgain' });
      await expect(
        tv.waitMatching(roomWaiter((room) => room.phase === 'lobby'), 150),
      ).rejects.toThrow();

      // The host starts another game in the same room: scores zero, same players.
      tv.send({ type: 'playAgain' });
      const lobby = (await tv.waitMatching(
        roomWaiter((room) => room.phase === 'lobby'),
      )) as unknown as RoomMessage;
      expect(lobby.players.map((player) => player.playerId)).toEqual([
        playerA.joined.playerId,
        playerB.joined.playerId,
      ]);
      expect(lobby.players.every((player) => player.score === 0)).toBe(true);
      const lobbyA = lobby.players.find((player) => player.playerId === playerA.joined.playerId);
      expect(lobbyA?.number).toBe(playerA.joined.number);
      expect(lobbyA?.color).toBe(playerA.joined.color);
      expect(lobbyA?.shape).toBe(playerA.joined.shape);

      const phoneLobby = (await playerA.phone.waitMatching(
        (message) => message.type === 'room' && (message as unknown as RoomMessage).phase === 'lobby',
      )) as unknown as RoomMessage;
      expect(phoneLobby.players.every((player) => player.score === 0)).toBe(true);

      // A second game can start at once with the same players.
      tv.send({ type: 'startGame' });
      const secondQuestion = (await tv.next('question')) as QuestionMessage;
      expect(secondQuestion.index).toBe(0);
      expect(secondQuestion.total).toBe(4);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('keeps a late joiner spectating the running game and lets them into the next one', async () => {
    const clock = new ManualClock();
    const server = await startServer({
      clock,
      questionDurationMs: 200,
      revealDurationMs: 60,
      scoreboardDurationMs: 60,
    });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const player = await joinPhone(server.port, clients, code, 'Aistė');
      await tv.waitMatching(
        roomWaiter((room) => room.players.filter((p) => p.connected).length === 1),
      );

      tv.send({ type: 'startGame' });
      const firstQuestion = (await tv.next('question')) as QuestionMessage;
      await player.phone.next('question');
      expect(await tv.next('progress')).toEqual({
        type: 'progress',
        answered: 0,
        total: 1,
        answeredIds: [],
      });
      const source = classicByPrompt.get(firstQuestion.prompt)!;
      const correctIndex = firstQuestion.choices.indexOf(source.answers[0]!);

      // The late joiner arrives while question 1 is open: a spectator, never in progress.
      const late = await joinPhone(server.port, clients, code, 'Vėlyvas');
      await tv.waitMatching(
        roomWaiter((room) => room.players.filter((p) => p.connected).length === 2),
      );
      await expect(
        late.phone.waitMatching((message) => message.type === 'question', 150),
      ).rejects.toThrow();

      player.phone.send({ type: 'answer', index: 0, choice: correctIndex });
      // B005: total counts participants only, never the connected spectator.
      expect(await tv.next('progress')).toEqual({
        type: 'progress',
        answered: 1,
        total: 1,
        answeredIds: [player.joined.playerId],
      });
      await tv.next('reveal');
      await player.phone.next('reveal');

      clock.advance(60);
      await tv.waitMatching(roomWaiter((room) => room.phase === 'scoreboard'));
      const scoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
      expect(scoreboard.standings.map((entry) => entry.playerId)).toEqual([player.joined.playerId]);
      expect(scoreboard.endsAt).toBe(clock.now() + 60);
      clock.advance(60);

      // Question 2 opens while the spectator is still in the room: the opening progress
      // frame of the question still counts one participant, never two (B005).
      const secondQuestion = (await tv.next('question')) as QuestionMessage;
      expect(secondQuestion.index).toBe(1);
      expect(await tv.next('progress')).toEqual({
        type: 'progress',
        answered: 0,
        total: 1,
        answeredIds: [],
      });
      await expect(
        late.phone.waitMatching((message) => message.type === 'question', 150),
      ).rejects.toThrow();

      // Questions 2 and 3 run out their timers unanswered, each with a scoreboard after.
      for (const [expectedIndex, next] of [
        [1, 2],
        [2, 3],
      ] as const) {
        clock.advance(200);
        expect(((await tv.next('reveal')) as RevealMessage).index).toBe(expectedIndex);
        clock.advance(60);
        await tv.waitMatching(roomWaiter((room) => room.phase === 'scoreboard'));
        const between = (await tv.next('scoreboard')) as ScoreboardMessage;
        expect(between.standings.map((entry) => entry.playerId)).toEqual([player.joined.playerId]);
        clock.advance(60);
        const opened = (await tv.next('question')) as QuestionMessage;
        expect(opened.index).toBe(next);
        expect(await tv.next('progress')).toEqual({
          type: 'progress',
          answered: 0,
          total: 1,
          answeredIds: [],
        });
      }

      // Question 4 times out and the game ends in `finished`.
      clock.advance(200);
      expect(((await tv.next('reveal')) as RevealMessage).index).toBe(3);
      clock.advance(60);
      await tv.waitMatching(roomWaiter((room) => room.phase === 'finished'), 5000);
      const finalScoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
      expect(finalScoreboard.endsAt).toBeNull();
      expect(finalScoreboard.standings.map((entry) => entry.playerId)).toEqual([
        player.joined.playerId,
      ]);
      // The spectator never received a question of the running game.
      const queuedQuestion = await late.phone
        .waitMatching((message) => message.type === 'question', 100)
        .then(() => true)
        .catch(() => false);
      expect(queuedQuestion).toBe(false);

      // After playAgain the spectator takes part in the next game.
      tv.send({ type: 'playAgain' });
      const lobby = (await tv.waitMatching(
        roomWaiter((room) => room.phase === 'lobby'),
      )) as unknown as RoomMessage;
      expect(lobby.players).toHaveLength(2);
      expect(lobby.players.every((entry) => entry.score === 0)).toBe(true);

      tv.send({ type: 'startGame' });
      const lateQuestion = (await late.phone.next('question')) as QuestionMessage;
      expect(lateQuestion.index).toBe(0);
      // S19/D041: a phone gets the prompt, never the TV-only image fields.
      expect(lateQuestion.prompt).toBeTypeOf('string');
      expect(lateQuestion).not.toHaveProperty('imageUrl');
      expect(lateQuestion).not.toHaveProperty('imageAlt');
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('sends endsAt on the scoreboard so a reconnecting TV sees the time left (B004)', async () => {
    const clock = new ManualClock();
    const server = await startServer({
      clock,
      questionDurationMs: 3000,
      revealDurationMs: 60,
      scoreboardDurationMs: 6000,
    });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const player = await joinPhone(server.port, clients, code, 'Aistė');
      await tv.waitMatching(
        roomWaiter((room) => room.players.filter((p) => p.connected).length === 1),
      );

      tv.send({ type: 'startGame' });
      const question = (await tv.next('question')) as QuestionMessage;
      await player.phone.next('question');
      await tv.next('progress');
      const source = classicByPrompt.get(question.prompt)!;
      player.phone.send({
        type: 'answer',
        index: 0,
        choice: question.choices.indexOf(source.answers[0]!),
      });
      await tv.next('reveal');
      await player.phone.next('reveal');

      clock.advance(60);
      await tv.waitMatching(roomWaiter((room) => room.phase === 'scoreboard'));
      const scoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
      expect(scoreboard.endsAt).toBe(clock.now() + 6000);

      // Two seconds into the 6 s scoreboard a second TV connects and gets the same frame.
      clock.advance(2000);
      const secondTv = await Client.connect(server.port);
      clients.push(secondTv);
      secondTv.send({ type: 'host' });
      const reconnected = (await secondTv.next('scoreboard')) as ScoreboardMessage;
      expect(reconnected.endsAt).toBe(scoreboard.endsAt);
      // The reconnecting TV computes the remaining time from the server deadline.
      expect(scoreboard.endsAt! - clock.now()).toBe(4000);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

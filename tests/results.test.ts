import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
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
  questionDurationMs?: number;
  revealDurationMs?: number;
  scoreboardDurationMs?: number;
}): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'questions'),
    fallbackPort: 0,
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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    const server = await startServer({ questionDurationMs: 3000, revealDurationMs: 60, scoreboardDurationMs: 60 });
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

        const source = classicByPrompt.get(tvQuestion.prompt)!;
        const correctIndex = tvQuestion.choices.indexOf(source.answers[0]!);

        playerA.phone.send({ type: 'answer', index, choice: correctIndex });
        expect(await tv.next('progress')).toEqual({
          type: 'progress',
          answered: 1,
          total: 2,
          answeredIds: [playerA.joined.playerId],
        });
        await delay(50);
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

        const pointsA = reveal.points[playerA.joined.playerId] ?? 0;
        const pointsB = reveal.points[playerB.joined.playerId] ?? 0;
        scores.set(playerA.joined.playerId, scores.get(playerA.joined.playerId)! + pointsA);
        scores.set(playerB.joined.playerId, scores.get(playerB.joined.playerId)! + pointsB);

        if (index === 3) continue;

        // Every reveal except the last is followed by the scoreboard phase.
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
        // The phone gets the same frame so it can show its own place.
        expect(await playerA.phone.next('scoreboard')).toEqual(scoreboard);

        if (index === 0) {
          // Before the first scoreboard every deltaRank is 0.
          expect(scoreboard.standings.map((entry) => entry.deltaRank)).toEqual([0, 0]);
        }
      }

      // The last reveal goes straight to finished, which also carries the final standings.
      const finished = (await tv.waitMatching(
        roomWaiter((room) => room.phase === 'finished'),
      )) as unknown as RoomMessage;
      const finalScoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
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
    const server = await startServer({ questionDurationMs: 200, revealDurationMs: 60, scoreboardDurationMs: 60 });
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
      await tv.next('progress');
      const source = classicByPrompt.get(firstQuestion.prompt)!;
      const correctIndex = firstQuestion.choices.indexOf(source.answers[0]!);

      // The late joiner arrives while question 1 is open.
      const late = await joinPhone(server.port, clients, code, 'Vėlyvas');
      await tv.waitMatching(
        roomWaiter((room) => room.players.filter((p) => p.connected).length === 2),
      );
      await expect(late.phone.waitMatching((message) => message.type === 'question', 150)).rejects.toThrow();

      player.phone.send({ type: 'answer', index: 0, choice: correctIndex });
      await tv.next('reveal');
      const scoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
      expect(scoreboard.standings.map((entry) => entry.playerId)).toEqual([player.joined.playerId]);

      // Let the rest of the round run out.
      await tv.waitMatching(roomWaiter((room) => room.phase === 'finished'), 5000);
      const finalScoreboard = (await tv.next('scoreboard')) as ScoreboardMessage;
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
      expect(lateQuestion).not.toHaveProperty('prompt');
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

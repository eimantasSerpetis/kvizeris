import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type {
  ErrorMessage,
  JoinedMessage,
  PlayerView,
  ProgressMessage,
  QuestionMessage,
  RevealMessage,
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
  prompt: string;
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
    prompt: String(question.prompt),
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

  close(): void {
    this.socket.close();
  }
}

interface TestServer {
  port: number;
  close(): Promise<void>;
}

async function startServer(
  questionsDir = path.join(projectRoot, 'tests', 'fixtures', 'questions'),
  timings: { questionDurationMs?: number; revealDurationMs?: number; scoreboardDurationMs?: number } = {},
): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir,
    fallbackPort: 0,
    // Short timings keep the round test fast; the defaults stay 20000, 5000 and 6000 ms.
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

describe('classic round over WebSocket', () => {
  it('runs the seed pack from lobby to finished with different scores for faster answers', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const playerA = await joinPhone(server.port, clients, code, 'Aistė');
      const playerB = await joinPhone(server.port, clients, code, 'Bronius');

      await tv.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.filter((player) => player.connected).length ===
            2,
      );

      // A phone cannot start the game: the frame is ignored and no question opens.
      playerA.phone.send({ type: 'startGame' });
      await expect(tv.next('question', 80)).rejects.toThrow();

      tv.send({ type: 'startGame' });

      const scores = new Map<string, number>([
        [playerA.joined.playerId, 0],
        [playerB.joined.playerId, 0],
      ]);

      for (let index = 0; index < 4; index += 1) {
        const tvQuestion = (await tv.next('question')) as QuestionMessage;
        const questionA = (await playerA.phone.next('question')) as QuestionMessage;
        const questionB = (await playerB.phone.next('question')) as QuestionMessage;
        // The question opens with a progress frame before any answer arrives.
        expect(await tv.next('progress')).toEqual({
          type: 'progress',
          answered: 0,
          total: 2,
          answeredIds: [],
        });

        // S19/D041: phones get the prompt and a false image flag; the rest matches the TV.
        const expectedPhoneQuestion = {
          type: 'question',
          index: tvQuestion.index,
          total: tvQuestion.total,
          questionType: tvQuestion.questionType,
          prompt: tvQuestion.prompt,
          choices: tvQuestion.choices,
          endsAt: tvQuestion.endsAt,
          hasImage: false,
        };
        expect(questionA).toEqual(expectedPhoneQuestion);
        expect(questionB).toEqual(expectedPhoneQuestion);
        expect(questionA).not.toHaveProperty('correctIndex');
        expect(questionA).not.toHaveProperty('imageUrl');
        expect(questionA).not.toHaveProperty('imageAlt');
        expect(tvQuestion.prompt).toBeTypeOf('string');
        expect(tvQuestion.index).toBe(index);
        expect(tvQuestion.total).toBe(4);
        expect(tvQuestion.endsAt).toBeGreaterThan(Date.now());
        expect(tvQuestion).not.toHaveProperty('correctIndex');

        const source = classicByPrompt.get(tvQuestion.prompt);
        expect(source).toBeDefined();
        expect([...tvQuestion.choices].sort()).toEqual([...source!.choices].sort());
        const correctIndex = tvQuestion.choices.indexOf(source!.answers[0]!);
        expect(correctIndex).toBeGreaterThanOrEqual(0);

        // Aistė answers first; a duplicate answer from her is ignored.
        playerA.phone.send({ type: 'answer', index, choice: correctIndex });
        const firstProgress = (await tv.next('progress')) as ProgressMessage;
        expect(firstProgress).toEqual({
          type: 'progress',
          answered: 1,
          total: 2,
          answeredIds: [playerA.joined.playerId],
        });
        playerA.phone.send({
          type: 'answer',
          index,
          choice: (correctIndex + 1) % tvQuestion.choices.length,
        });

        await delay(60);
        playerB.phone.send({ type: 'answer', index, choice: correctIndex });
        const secondProgress = (await tv.next('progress')) as ProgressMessage;
        expect(secondProgress).toEqual({
          type: 'progress',
          answered: 2,
          total: 2,
          answeredIds: [playerA.joined.playerId, playerB.joined.playerId],
        });

        const reveal = (await tv.next('reveal')) as RevealMessage;
        expect(reveal.index).toBe(index);
        expect(reveal.correctIndex).toBe(correctIndex);
        expect(reveal.choices[reveal.correctIndex]).toBe(source!.answers[0]);
        expect(reveal.counts.reduce((sum, count) => sum + count, 0)).toBe(2);
        expect(reveal.counts[correctIndex]).toBe(2);

        const pointsA = reveal.points[playerA.joined.playerId] ?? 0;
        const pointsB = reveal.points[playerB.joined.playerId] ?? 0;
        expect(pointsA).toBeGreaterThan(pointsB);
        expect(pointsB).toBeGreaterThan(0);
        scores.set(playerA.joined.playerId, scores.get(playerA.joined.playerId)! + pointsA);
        scores.set(playerB.joined.playerId, scores.get(playerB.joined.playerId)! + pointsB);

        // Each phone learns only its own result, never the correct index or the counts.
        const phoneRevealA = await playerA.phone.next('reveal');
        const phoneRevealB = await playerB.phone.next('reveal');
        expect(phoneRevealA).toEqual({
          type: 'reveal',
          index,
          correct: true,
          points: pointsA,
          correctText: source!.answers[0],
        });
        expect(phoneRevealB).toEqual({
          type: 'reveal',
          index,
          correct: true,
          points: pointsB,
          correctText: source!.answers[0],
        });
        expect(phoneRevealA).not.toHaveProperty('correctIndex');
        expect(phoneRevealA).not.toHaveProperty('counts');
      }

      const finished = (await tv.waitMatching(
        (message) =>
          message.type === 'room' && (message as unknown as RoomMessage).phase === 'finished',
      )) as unknown as RoomMessage;
      const finalA = finished.players.find((player) => player.playerId === playerA.joined.playerId);
      const finalB = finished.players.find((player) => player.playerId === playerB.joined.playerId);
      expect(finalA?.connected).toBe(true);
      expect(finalB?.connected).toBe(true);
      expect(finalA?.score).toBe(scores.get(playerA.joined.playerId));
      expect(finalB?.score).toBe(scores.get(playerB.joined.playerId));
      expect(finalA!.score).toBeGreaterThan(finalB!.score);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('ignores a host frame from a phone socket during the reveal', async () => {
    const server = await startServer(undefined, { revealDurationMs: 500 });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const player = await joinPhone(server.port, clients, code, 'Aistė');
      await tv.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.some((candidate) => candidate.connected),
      );

      tv.send({ type: 'startGame' });
      const tvQuestion = (await tv.next('question')) as QuestionMessage;
      const phoneQuestionMessage = (await player.phone.next('question')) as QuestionMessage;
      expect(phoneQuestionMessage.prompt).toBe(tvQuestion.prompt);
      expect(phoneQuestionMessage).not.toHaveProperty('imageUrl');
      await tv.next('progress');

      const source = classicByPrompt.get(tvQuestion.prompt)!;
      const correctIndex = tvQuestion.choices.indexOf(source.answers[0]!);
      player.phone.send({ type: 'answer', index: tvQuestion.index, choice: correctIndex });

      // The phone learns only its own result; the TV gets the correct index.
      const phoneReveal = await player.phone.next('reveal');
      expect(phoneReveal).toEqual({
        type: 'reveal',
        index: tvQuestion.index,
        correct: true,
        points: expect.any(Number),
        correctText: source.answers[0],
      });
      expect(phoneReveal).not.toHaveProperty('correctIndex');
      const tvReveal = (await tv.next('reveal')) as RevealMessage;
      expect(tvReveal.correctIndex).toBe(correctIndex);

      // A phone socket that sends `host` is ignored: no TV-only frame reaches it.
      player.phone.send({ type: 'host' });
      await expect(
        player.phone.waitMatching(
          (message) => message.type === 'reveal' && 'correctIndex' in message,
          150,
        ),
      ).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('answers startGame with no_questions and stays in lobby when no classic question exists', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-questions-'));
    writeFileSync(
      path.join(dir, 'only-fibbage.json'),
      JSON.stringify({
        schemaVersion: 1,
        pack: 'only-fibbage',
        categories: { istorija: 'Istorija' },
        questions: [
          {
            id: 'fib-001',
            category: 'istorija',
            difficulty: 'easy',
            type: 'fibbage',
            prompt: 'Vilnius įsikūręs prie ___ upės.',
            answers: ['Neries'],
          },
        ],
      }),
    );

    const server = await startServer(dir);
    const clients: Client[] = [];
    try {
      const { tv } = await hostRoom(server.port, clients);
      tv.send({ type: 'startGame' });
      const error = (await tv.next('error')) as ErrorMessage;
      expect(error.code).toBe('no_questions');

      // The room stayed in the lobby: the start frame can be retried and fails the same way.
      tv.send({ type: 'startGame' });
      expect(((await tv.next('error')) as ErrorMessage).code).toBe('no_questions');
    } finally {
      for (const client of clients) client.close();
      await server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);
});

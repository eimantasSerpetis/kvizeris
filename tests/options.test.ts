import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type {
  CategoryOption,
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
  categories?: CategoryOption[];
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
  /** Every frame this socket ever received, for "never leaks" assertions. */
  readonly received: ServerMessage[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      this.received.push(message);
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

async function startServer(): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'questions'),
    fallbackPort: 0,
    // Only the first question is played here; the round timing comes from startGame.
    questionDurationMs: 30_000,
    revealDurationMs: 60,
    scoreboardDurationMs: 60,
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

describe('startGame options over WebSocket (S07)', () => {
  it('starts with one category and the chosen duration and sends each phone its own reveal', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const playerA = await joinPhone(server.port, clients, code, 'Aistė');
      const playerB = await joinPhone(server.port, clients, code, 'Bronius');
      const lobby = (await tv.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.filter((player) => player.connected).length ===
            2,
      )) as unknown as RoomMessage;

      // The TV room frame carries the pack's categories with their Lithuanian labels.
      expect(lobby.categories).toEqual([
        { slug: 'geografija', label: 'Geografija' },
        { slug: 'istorija', label: 'Istorija' },
      ]);
      // The phone's room frame never carries the TV-only category list.
      for (const phoneFrame of [playerA.phone, playerB.phone].flatMap((client) => client.received)) {
        if (phoneFrame.type !== 'room') continue;
        expect(phoneFrame).not.toHaveProperty('categories');
      }

      // 10 s round, history only: the two classic istorija questions remain.
      tv.send({ type: 'startGame', durationMs: 10_000, categories: ['istorija'] });
      const tvQuestion = (await tv.next('question')) as QuestionMessage;
      const questionA = (await playerA.phone.next('question')) as QuestionMessage;
      const questionB = (await playerB.phone.next('question')) as QuestionMessage;

      expect(tvQuestion.index).toBe(0);
      expect(tvQuestion.total).toBe(2);
      expect(tvQuestion.endsAt! - Date.now()).toBeLessThanOrEqual(10_000);
      expect(tvQuestion.endsAt! - Date.now()).toBeGreaterThan(0);
      expect(questionA.endsAt).toBe(tvQuestion.endsAt);
      expect(questionB.endsAt).toBe(tvQuestion.endsAt);

      const source = classicByPrompt.get(tvQuestion.prompt);
      expect(source).toBeDefined();
      // Only an istorija question plays, never a geografija one.
      expect(['istorija-001', 'istorija-002']).toContain(
        seedPack.questions.find((question) => question.prompt === tvQuestion.prompt)?.id,
      );
      const correctIndex = tvQuestion.choices.indexOf(source!.answers[0]!);
      expect(correctIndex).toBeGreaterThanOrEqual(0);

      expect(await tv.next('progress')).toEqual({
        type: 'progress',
        answered: 0,
        total: 2,
        answeredIds: [],
      });

      // Aistė is right, Bronius is wrong.
      playerA.phone.send({ type: 'answer', index: 0, choice: correctIndex });
      const firstProgress = (await tv.next('progress')) as ProgressMessage;
      expect(firstProgress.answeredIds).toEqual([playerA.joined.playerId]);
      playerB.phone.send({ type: 'answer', index: 0, choice: (correctIndex + 1) % tvQuestion.choices.length });
      const secondProgress = (await tv.next('progress')) as ProgressMessage;
      expect(secondProgress).toEqual({
        type: 'progress',
        answered: 2,
        total: 2,
        answeredIds: [playerA.joined.playerId, playerB.joined.playerId],
      });

      // The TV keeps the full reveal: correct index, counts and the points map.
      const tvReveal = (await tv.next('reveal')) as RevealMessage;
      expect(tvReveal.index).toBe(0);
      expect(tvReveal.correctIndex).toBe(correctIndex);
      expect(tvReveal.counts[correctIndex]).toBe(1);
      expect(tvReveal.points[playerA.joined.playerId]).toBeGreaterThan(0);
      expect(tvReveal.points[playerB.joined.playerId]).toBe(0);

      // Each phone gets only its own result, with the correct text from the pack.
      const phoneRevealA = await playerA.phone.next('reveal');
      const phoneRevealB = await playerB.phone.next('reveal');
      expect(phoneRevealA).toEqual({
        type: 'reveal',
        index: 0,
        correct: true,
        points: tvReveal.points[playerA.joined.playerId],
        correctText: source!.answers[0],
      });
      expect(phoneRevealB).toEqual({
        type: 'reveal',
        index: 0,
        correct: false,
        points: 0,
        correctText: source!.answers[0],
      });
      expect(Object.keys(phoneRevealA as object).sort()).toEqual([
        'correct',
        'correctText',
        'index',
        'points',
        'type',
      ]);

      // Not one frame the phones ever received carries the correct index or the counts.
      for (const client of [playerA.phone, playerB.phone]) {
        for (const frame of client.received) {
          const record = frame as unknown as Record<string, unknown>;
          expect(record).not.toHaveProperty('correctIndex');
          expect(record).not.toHaveProperty('counts');
        }
      }
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('drops an invalid start frame and answers no_questions when a category has no question', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      await joinPhone(server.port, clients, code, 'Aistė');
      await tv.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.some((player) => player.connected),
      );

      // A duration outside the allowed four drops the frame: no question, no error.
      tv.send({ type: 'startGame', durationMs: 12_345 });
      await expect(tv.next('question', 150)).rejects.toThrow();

      // An unknown category filters every question away: no_questions, still in lobby.
      tv.send({ type: 'startGame', categories: ['nezinoma'] });
      const error = (await tv.next('error')) as ErrorMessage;
      expect(error.code).toBe('no_questions');
      await expect(tv.next('question', 150)).rejects.toThrow();

      // An unknown mode is dropped as well, and the room is still in the lobby.
      tv.send({ type: 'startGame', mode: 'other' });
      await expect(tv.next('question', 150)).rejects.toThrow();

      // The lobby was never left: a valid start frame still runs the chosen category.
      tv.send({ type: 'startGame', durationMs: 45_000, categories: ['istorija', 'nezinoma'] });
      const question = (await tv.next('question')) as QuestionMessage;
      expect(question.total).toBe(2);
      expect(question.endsAt! - Date.now()).toBeLessThanOrEqual(45_000);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type {
  FibRevealMessage,
  JoinedMessage,
  LieMessage,
  PhoneFibRevealMessage,
  PlayerView,
  ScoreboardMessage,
  ServerMessage,
  VoteMessage,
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

interface SeedFibbage {
  prompt: string;
  answers: string[];
}

const seedPack = JSON.parse(
  readFileSync(path.join(projectRoot, 'tests', 'fixtures', 'questions', 'lt-basics.json'), 'utf8'),
) as { questions: Array<Record<string, unknown>> };

const fibbageByPrompt = new Map<string, SeedFibbage>();
for (const question of seedPack.questions) {
  if (question.type !== 'fibbage') continue;
  fibbageByPrompt.set(String(question.prompt), {
    prompt: String(question.prompt),
    answers: question.answers as string[],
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
    // Short timings keep the test fast; the production defaults stay 20000/8000/6000 ms.
    questionDurationMs: 3_000,
    revealDurationMs: 60,
    fibRevealDurationMs: 150,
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

describe('fibbage mode over WebSocket (S09)', () => {
  it('runs the two seed fibbage questions to finished without leaking names or points to phones', async () => {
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

      const startedAt = Date.now();
      tv.send({ type: 'startGame', mode: 'fibbage', durationMs: 10_000 });

      // Question 1: lie phase -------------------------------------------------
      const tvLie = (await tv.next('lie')) as LieMessage;
      const lieA = (await playerA.phone.next('lie')) as LieMessage;
      const lieB = (await playerB.phone.next('lie')) as LieMessage;
      expect(tvLie.type).toBe('lie');
      expect(tvLie.index).toBe(0);
      expect(tvLie.total).toBe(2);
      const sourceOne = fibbageByPrompt.get(tvLie.prompt);
      expect(sourceOne).toBeDefined();
      expect(tvLie.prompt).toContain('___');
      // A non-image fibbage question starts its timer on the frame itself (S20).
      const lieEndsAt = tvLie.endsAt;
      expect(lieEndsAt).not.toBeNull();
      // 50 ms of wall-clock slack: the server stamps `endsAt` just after `startedAt`.
      expect((lieEndsAt as number) - startedAt).toBeLessThanOrEqual(10_050);
      expect((lieEndsAt as number) - startedAt).toBeGreaterThan(0);
      // Phones get the prompt so the blank can be filled.
      expect(lieA).toEqual({
        type: 'lie',
        index: 0,
        total: 2,
        prompt: tvLie.prompt,
        endsAt: lieEndsAt,
      });
      expect(lieB).toEqual(lieA);

      // The truth as a lie is rejected with the dedicated error, and the room stays in `lie`.
      playerA.phone.send({ type: 'lie', index: 0, text: sourceOne!.answers[0] });
      const truthError = await playerA.phone.next('error');
      expect(truthError).toEqual({ type: 'error', code: 'lie_is_truth' });
      await expect(tv.next('vote', 100)).rejects.toThrow();

      // Both players write different lies; the vote phase opens early.
      playerA.phone.send({ type: 'lie', index: 0, text: 'Kaunas' });
      playerB.phone.send({ type: 'lie', index: 0, text: 'Klaipėda' });
      const tvVote = (await tv.next('vote')) as VoteMessage;
      const voteA = (await playerA.phone.next('vote')) as VoteMessage;
      const voteB = (await playerB.phone.next('vote')) as VoteMessage;
      expect(tvVote.index).toBe(0);
      expect(tvVote.prompt).toBe(tvLie.prompt);
      const expectedOptions = [sourceOne!.answers[0], 'Kaunas', 'Klaipėda'];
      expect([...tvVote.options].sort()).toEqual([...expectedOptions].sort());
      // Options are anonymous plain texts on every screen.
      expect(voteA.options).toEqual(tvVote.options);
      expect(voteB.options).toEqual(tvVote.options);
      for (const option of tvVote.options) expect(option).toBeTypeOf('string');

      // Player A finds the truth; player B votes for Aistė's lie.
      const truthIndex = tvVote.options.indexOf(sourceOne!.answers[0]);
      const kaunasIndex = tvVote.options.indexOf('Kaunas');
      expect(truthIndex).toBeGreaterThanOrEqual(0);
      expect(kaunasIndex).toBeGreaterThanOrEqual(0);
      playerA.phone.send({ type: 'vote', index: 0, optionId: truthIndex });
      playerB.phone.send({ type: 'vote', index: 0, optionId: kaunasIndex });

      // Fibreveal: the TV gets authors, votes and the points map.
      const tvReveal = (await tv.next('fibreveal')) as FibRevealMessage;
      expect(tvReveal.index).toBe(0);
      expect(tvReveal.prompt).toBe(tvLie.prompt);
      expect(tvReveal.points).toEqual({
        [playerA.joined.playerId]: 1500,
        [playerB.joined.playerId]: 0,
      });
      const truthOption = tvReveal.options.find((option) => option.isTruth);
      expect(truthOption).toEqual({
        text: sourceOne!.answers[0],
        votes: 1,
        isTruth: true,
        authorNickname: null,
      });
      expect(tvReveal.options.find((option) => option.text === 'Kaunas')).toEqual({
        text: 'Kaunas',
        votes: 1,
        isTruth: false,
        authorNickname: 'Aistė',
      });
      expect(tvReveal.options.find((option) => option.text === 'Klaipėda')).toEqual({
        text: 'Klaipėda',
        votes: 0,
        isTruth: false,
        authorNickname: 'Bronius',
      });

      // Each phone gets only its own result.
      const phoneRevealA = (await playerA.phone.next('fibreveal')) as PhoneFibRevealMessage;
      const phoneRevealB = (await playerB.phone.next('fibreveal')) as PhoneFibRevealMessage;
      expect(phoneRevealA).toEqual({
        type: 'fibreveal',
        index: 0,
        correct: true,
        points: 1500,
        truthText: sourceOne!.answers[0],
      });
      expect(phoneRevealB).toEqual({
        type: 'fibreveal',
        index: 0,
        correct: false,
        points: 0,
        truthText: sourceOne!.answers[0],
      });

      // The 6 s scoreboard runs between questions, then question 2 opens in `lie`.
      const scoreboardOne = (await tv.next('scoreboard')) as ScoreboardMessage;
      expect(scoreboardOne.standings.map((entry) => entry.score)).toEqual([1500, 0]);
      const tvLieTwo = (await tv.next('lie')) as LieMessage;
      const lieTwoA = (await playerA.phone.next('lie')) as LieMessage;
      const lieTwoB = (await playerB.phone.next('lie')) as LieMessage;
      expect(tvLieTwo.index).toBe(1);
      expect(tvLieTwo.total).toBe(2);
      expect(lieTwoA.prompt).toBe(tvLieTwo.prompt);
      expect(lieTwoB.prompt).toBe(tvLieTwo.prompt);
      const sourceTwo = fibbageByPrompt.get(tvLieTwo.prompt);
      expect(sourceTwo).toBeDefined();

      // Question 2: both write lies and vote; the game ends in `finished`.
      playerA.phone.send({ type: 'lie', index: 1, text: 'Birželio' });
      playerB.phone.send({ type: 'lie', index: 1, text: 'Rugpjūčio' });
      const voteTwo = (await tv.next('vote')) as VoteMessage;
      await playerA.phone.next('vote');
      await playerB.phone.next('vote');
      const truthIndexTwo = voteTwo.options.indexOf(sourceTwo!.answers[0]);
      const birzelioIndex = voteTwo.options.indexOf('Birželio');
      playerA.phone.send({ type: 'vote', index: 1, optionId: truthIndexTwo });
      playerB.phone.send({ type: 'vote', index: 1, optionId: birzelioIndex });
      const revealTwo = (await tv.next('fibreveal')) as FibRevealMessage;
      expect(revealTwo.points).toEqual({
        [playerA.joined.playerId]: 1500,
        [playerB.joined.playerId]: 0,
      });
      await playerA.phone.next('fibreveal');
      await playerB.phone.next('fibreveal');

      // No scoreboard phase before the last podium; `finished` carries the final standings.
      const finished = (await tv.waitMatching(
        (message) =>
          message.type === 'room' && (message as unknown as RoomMessage).phase === 'finished',
      )) as unknown as RoomMessage;
      const finalA = finished.players.find((player) => player.playerId === playerA.joined.playerId);
      const finalB = finished.players.find((player) => player.playerId === playerB.joined.playerId);
      expect(finalA?.score).toBe(3000);
      expect(finalB?.score).toBe(0);

      // Leak check: no phone frame ever carried authors or the TV points map.
      for (const phone of [playerA.phone, playerB.phone]) {
        for (const frame of phone.received) {
          expect(frame).not.toHaveProperty('authorNickname');
          expect(frame).not.toHaveProperty('correctIndex');
          if (frame.type === 'vote') {
            for (const option of frame.options) expect(option).toBeTypeOf('string');
          }
          if (frame.type === 'fibreveal') {
            // Only the phone frame shape; never the TV option list or points map.
            expect(Object.keys(frame).sort()).toEqual([
              'correct',
              'index',
              'points',
              'truthText',
              'type',
            ]);
            expect(frame).not.toHaveProperty('options');
          }
        }
      }
      // The phone fibreveal frames carried only each player's own delta.
      const phoneRevealsA = playerA.phone.received.filter(
        (frame): frame is PhoneFibRevealMessage =>
          frame.type === 'fibreveal' && 'truthText' in frame,
      );
      expect(phoneRevealsA.map((frame) => frame.points)).toEqual([1500, 1500]);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

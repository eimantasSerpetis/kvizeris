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
  QuestionReadyMessage,
  ServerMessage,
  VoteMessage,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const IMAGE_URL = 'https://example.invalid/fibbage-image.webp';
const IMAGE_ALT = 'Kinabalu kalnas ir atogrąžų miškas Borneo saloje';
const PROMPT = 'Šioje saloje telpa net ___ valstybės.';
const TRUTH = '3';

interface RoomMessage {
  type: 'room';
  phase: string;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
  hostConnected?: boolean;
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

async function startServer(options: { imageReadyTimeoutMs?: number } = {}): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'fibbage-image'),
    fallbackPort: 0,
    // Short timings keep the test fast; the production defaults stay 20000/8000/6000 ms.
    questionDurationMs: 5_000,
    revealDurationMs: 60,
    fibRevealDurationMs: 200,
    scoreboardDurationMs: 60,
    ...(options.imageReadyTimeoutMs === undefined
      ? {}
      : { imageReadyTimeoutMs: options.imageReadyTimeoutMs }),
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

/** Every frame that reaches a phone must stay free of the image and the TV-only data. */
function expectNoImageLeak(phone: Client): void {
  for (const frame of phone.received) {
    expect(frame).not.toHaveProperty('imageUrl');
    expect(frame).not.toHaveProperty('imageAlt');
    expect(frame).not.toHaveProperty('correctIndex');
    expect(frame).not.toHaveProperty('authorNickname');
    expect(frame).not.toHaveProperty('counts');
    expect(JSON.stringify(frame)).not.toContain(IMAGE_URL);
    expect(JSON.stringify(frame)).not.toContain('example.invalid');
    expect(JSON.stringify(frame)).not.toContain(IMAGE_ALT);
  }
}

describe('fibbage image question over WebSocket (S20, D042)', () => {
  it('runs lie -> vote -> fibreveal with TV-only image fields and no phone leak', async () => {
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

      tv.send({ type: 'startGame', mode: 'fibbage' });

      // The TV lie frame waits for the image and carries the TV-only image fields.
      const tvLie = (await tv.next('lie')) as LieMessage;
      expect(tvLie).toEqual({
        type: 'lie',
        index: 0,
        total: 1,
        prompt: PROMPT,
        endsAt: null,
        imageUrl: IMAGE_URL,
        imageAlt: IMAGE_ALT,
      });
      // The phones get the prompt, endsAt null and the image hint, never the image fields.
      for (const phone of [playerA.phone, playerB.phone]) {
        const phoneLie = (await phone.next('lie')) as LieMessage;
        expect(phoneLie).toEqual({
          type: 'lie',
          index: 0,
          total: 1,
          prompt: PROMPT,
          endsAt: null,
          hasImage: true,
        });
        expect(phoneLie).not.toHaveProperty('imageUrl');
        expect(phoneLie).not.toHaveProperty('imageAlt');
      }

      // A lie before questionReady is ignored silently: no error, no vote.
      playerA.phone.send({ type: 'lie', index: 0, text: 'Kaunas' });
      await expect(tv.next('vote', 150)).rejects.toThrow();
      await expect(playerA.phone.next('error', 100)).rejects.toThrow();

      // A phone socket can never start the timer; a wrong TV index is ignored too.
      playerA.phone.send({ type: 'imageReady', index: 0 });
      tv.send({ type: 'imageReady', index: 1 });
      await expect(tv.next('questionReady', 150)).rejects.toThrow();
      await expect(playerA.phone.next('questionReady', 150)).rejects.toThrow();
      await expect(playerB.phone.next('questionReady', 150)).rejects.toThrow();

      // The TV reports the image painted: the lie timer starts for the TV and the phones.
      const beforeReady = Date.now();
      tv.send({ type: 'imageReady', index: 0 });
      const tvReady = (await tv.next('questionReady')) as QuestionReadyMessage;
      const readyA = (await playerA.phone.next('questionReady')) as QuestionReadyMessage;
      const readyB = (await playerB.phone.next('questionReady')) as QuestionReadyMessage;
      expect(tvReady).toEqual({
        type: 'questionReady',
        index: 0,
        endsAt: expect.any(Number),
      });
      expect(tvReady.endsAt).toBeGreaterThan(beforeReady);
      expect(readyA).toEqual(tvReady);
      expect(readyB).toEqual(tvReady);

      // Both players write different lies; the vote phase opens early.
      playerA.phone.send({ type: 'lie', index: 0, text: 'Kaunas' });
      playerB.phone.send({ type: 'lie', index: 0, text: 'Klaipėda' });
      const tvVote = (await tv.next('vote')) as VoteMessage;
      const voteA = (await playerA.phone.next('vote')) as VoteMessage;
      const voteB = (await playerB.phone.next('vote')) as VoteMessage;
      expect(tvVote.index).toBe(0);
      expect(tvVote.prompt).toBe(PROMPT);
      expect(tvVote.imageUrl).toBe(IMAGE_URL);
      expect(tvVote.imageAlt).toBe(IMAGE_ALT);
      expect([...tvVote.options].sort()).toEqual([TRUTH, 'Kaunas', 'Klaipėda'].sort());
      expect(voteA).toEqual({
        type: 'vote',
        index: 0,
        total: 1,
        prompt: PROMPT,
        options: tvVote.options,
        endsAt: tvVote.endsAt,
        hasImage: true,
      });
      expect(voteB).toEqual(voteA);
      expect(voteA).not.toHaveProperty('imageUrl');
      expect(voteA).not.toHaveProperty('imageAlt');

      // Player A finds the truth; player B votes for Aistė's lie.
      const truthIndex = tvVote.options.indexOf(TRUTH);
      const kaunasIndex = tvVote.options.indexOf('Kaunas');
      playerA.phone.send({ type: 'vote', index: 0, optionId: truthIndex });
      playerB.phone.send({ type: 'vote', index: 0, optionId: kaunasIndex });

      // Fibreveal: the TV keeps the image and gets authors, votes and points.
      const tvReveal = (await tv.next('fibreveal')) as FibRevealMessage;
      expect(tvReveal.index).toBe(0);
      expect(tvReveal.prompt).toBe(PROMPT);
      expect(tvReveal.imageUrl).toBe(IMAGE_URL);
      expect(tvReveal.imageAlt).toBe(IMAGE_ALT);
      expect(tvReveal.points).toEqual({
        [playerA.joined.playerId]: 1500,
        [playerB.joined.playerId]: 0,
      });
      expect(tvReveal.options.find((option) => option.isTruth)).toEqual({
        text: TRUTH,
        votes: 1,
        isTruth: true,
        authorNickname: null,
      });

      // Each phone gets only its own result: no image fields, authors or TV points map.
      const phoneRevealA = (await playerA.phone.next('fibreveal')) as PhoneFibRevealMessage;
      const phoneRevealB = (await playerB.phone.next('fibreveal')) as PhoneFibRevealMessage;
      expect(phoneRevealA).toEqual({
        type: 'fibreveal',
        index: 0,
        correct: true,
        points: 1500,
        truthText: TRUTH,
      });
      expect(phoneRevealB).toEqual({
        type: 'fibreveal',
        index: 0,
        correct: false,
        points: 0,
        truthText: TRUTH,
      });

      // Every frame on both phones across lie, vote and fibreveal stayed image-free.
      expectNoImageLeak(playerA.phone);
      expectNoImageLeak(playerB.phone);
      expect(playerA.phone.received.some((frame) => frame.type === 'lie')).toBe(true);
      expect(playerA.phone.received.some((frame) => frame.type === 'vote')).toBe(true);
      expect(playerA.phone.received.some((frame) => frame.type === 'fibreveal')).toBe(true);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('starts the lie timer for imageReady { failed: true } (TV shows the fallback label)', async () => {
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
      tv.send({ type: 'startGame', mode: 'fibbage' });
      expect(((await tv.next('lie')) as LieMessage).endsAt).toBeNull();
      await playerA.phone.next('lie');
      await playerB.phone.next('lie');

      // B041: `failed` is an optional boolean; a string value drops the whole frame.
      tv.send({ type: 'imageReady', index: 0, failed: 'yes' });
      await expect(tv.next('questionReady', 150)).rejects.toThrow();

      const beforeReady = Date.now();
      tv.send({ type: 'imageReady', index: 0, failed: true });
      const tvReady = (await tv.next('questionReady')) as QuestionReadyMessage;
      const readyA = (await playerA.phone.next('questionReady')) as QuestionReadyMessage;
      const readyB = (await playerB.phone.next('questionReady')) as QuestionReadyMessage;
      expect(tvReady.type).toBe('questionReady');
      expect(tvReady.index).toBe(0);
      expect(tvReady.endsAt).toBeGreaterThan(beforeReady);
      expect(readyA).toEqual(tvReady);
      expect(readyB).toEqual(tvReady);

      // The lie timer really runs: both lies open the vote.
      playerA.phone.send({ type: 'lie', index: 0, text: 'Kaunas' });
      playerB.phone.send({ type: 'lie', index: 0, text: 'Klaipėda' });
      const tvVote = (await tv.next('vote')) as VoteMessage;
      expect(tvVote.imageUrl).toBe(IMAGE_URL);
      expectNoImageLeak(playerA.phone);
      expectNoImageLeak(playerB.phone);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('starts the lie timer from the server fallback when the TV never reports the image', async () => {
    const server = await startServer({ imageReadyTimeoutMs: 150 });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const player = await joinPhone(server.port, clients, code, 'Aistė');
      await tv.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.filter((candidate) => candidate.connected)
            .length === 1,
      );
      tv.send({ type: 'startGame', mode: 'fibbage' });
      expect(((await tv.next('lie')) as LieMessage).endsAt).toBeNull();
      await player.phone.next('lie');

      // No imageReady arrives; the shortened fallback starts the lie timer and tells both.
      const tvReady = (await tv.next('questionReady', 2000)) as QuestionReadyMessage;
      const phoneReady = (await player.phone.next('questionReady')) as QuestionReadyMessage;
      expect(tvReady).toEqual({ type: 'questionReady', index: 0, endsAt: expect.any(Number) });
      expect(phoneReady).toEqual(tvReady);

      // A late imageReady changes nothing: no second questionReady.
      tv.send({ type: 'imageReady', index: 0 });
      await expect(tv.next('questionReady', 100)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

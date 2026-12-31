import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type {
  JoinedMessage,
  PhoneQuestionMessage,
  PlayerView,
  ProgressMessage,
  QuestionMessage,
  QuestionReadyMessage,
  RevealMessage,
  ServerMessage,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const IMAGE_URL =
  'https://upload.wikimedia.org/wikipedia/commons/1/11/Curonian_Spit_%2854%29.jpg';
const IMAGE_ALT = 'Kuršių nerijos smėlio kopos';
const PROMPT = 'Kuris kraštovaizdis matomas nuotraukoje?';
const CORRECT = 'Kuršių nerija';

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

/** A one-question pack with an image question in a throwaway directory. */
function writeImagePack(): { dir: string; remove(): void } {
  const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-image-'));
  const pack = {
    schemaVersion: 1,
    pack: 'nuotraukos',
    categories: { geografija: 'Geografija' },
    questions: [
      {
        id: 'geografija-601',
        category: 'geografija',
        difficulty: 'easy',
        type: 'image',
        prompt: PROMPT,
        answers: [CORRECT],
        choices: [CORRECT, 'Žemaitijos nacionalinis parkas', 'Aukštaitijos nacionalinis parkas', 'Dzūkijos nacionalinis parkas'],
        media: { image: IMAGE_URL, alt: IMAGE_ALT },
        source: { text: 'Test fixture' },
      },
    ],
  };
  writeFileSync(path.join(dir, 'nuotraukos.json'), JSON.stringify(pack));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

async function startServer(
  questionsDir: string,
  timings: {
    questionDurationMs?: number;
    revealDurationMs?: number;
    scoreboardDurationMs?: number;
    imageReadyTimeoutMs?: number;
  } = {},
): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir,
    fallbackPort: 0,
    // The round window is long; the reveal and scoreboard stay short for the test.
    questionDurationMs: timings.questionDurationMs ?? 30_000,
    revealDurationMs: timings.revealDurationMs ?? 60,
    scoreboardDurationMs: timings.scoreboardDurationMs ?? 60,
    ...(timings.imageReadyTimeoutMs === undefined
      ? {}
      : { imageReadyTimeoutMs: timings.imageReadyTimeoutMs }),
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

describe('image question over WebSocket (S13)', () => {
  it('waits for imageReady, hides the URL from phones and scores after the timer starts', async () => {
    const fixture = writeImagePack();
    const server = await startServer(fixture.dir);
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

      tv.send({ type: 'startGame' });

      // The TV gets the question with the image URL and no timer yet.
      const tvQuestion = (await tv.next('question')) as QuestionMessage;
      expect(tvQuestion.index).toBe(0);
      expect(tvQuestion.total).toBe(1);
      expect(tvQuestion.questionType).toBe('image');
      expect(tvQuestion.prompt).toBe(PROMPT);
      expect(tvQuestion.endsAt).toBeNull();
      expect(tvQuestion.imageUrl).toBe(IMAGE_URL);
      expect(tvQuestion.imageAlt).toBe(IMAGE_ALT);
      expect(tvQuestion).not.toHaveProperty('correctIndex');
      await tv.next('progress');

      // Phones get the prompt and the image flag only, never the URL or the alt text (S19).
      for (const phone of [playerA.phone, playerB.phone]) {
        const phoneQuestion = (await phone.next('question')) as PhoneQuestionMessage;
        expect(phoneQuestion.index).toBe(0);
        expect(phoneQuestion.endsAt).toBeNull();
        expect(phoneQuestion.questionType).toBe('image');
        expect(phoneQuestion.prompt).toBe(PROMPT);
        expect(phoneQuestion.hasImage).toBe(true);
        expect(phoneQuestion).not.toHaveProperty('imageUrl');
        expect(phoneQuestion).not.toHaveProperty('imageAlt');
        expect(phoneQuestion).not.toHaveProperty('correctIndex');
        expect(JSON.stringify(phoneQuestion)).not.toContain('upload.wikimedia.org');
        expect(JSON.stringify(phoneQuestion)).not.toContain(IMAGE_ALT);
      }

      // No frame of any phone ever carries the image URL, alt text or TV-only reveal data.
      for (const frame of [...playerA.phone.received, ...playerB.phone.received]) {
        expect(frame).not.toHaveProperty('imageUrl');
        expect(frame).not.toHaveProperty('imageAlt');
        expect(frame).not.toHaveProperty('correctIndex');
        expect(frame).not.toHaveProperty('counts');
        expect(JSON.stringify(frame)).not.toContain('upload.wikimedia.org');
      }

      const correctIndex = tvQuestion.choices.indexOf(CORRECT);

      // An answer before `imageReady` is ignored: no progress, no score, no reveal.
      playerA.phone.send({ type: 'answer', index: 0, choice: correctIndex });
      await expect(
        tv.waitMatching(
          (message) => message.type === 'progress' && (message as ProgressMessage).answered > 0,
          150,
        ),
      ).rejects.toThrow();
      await expect(tv.next('reveal', 120)).rejects.toThrow();

      // A phone socket cannot start the timer, and a wrong index from the TV is ignored.
      playerA.phone.send({ type: 'imageReady', index: 0 });
      tv.send({ type: 'imageReady', index: 1 });
      await expect(tv.next('questionReady', 150)).rejects.toThrow();
      await expect(playerA.phone.next('questionReady', 150)).rejects.toThrow();

      // The TV reports the image painted: the timer starts for the TV and the phones.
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
      expect(tvReady.endsAt - beforeReady).toBeLessThanOrEqual(30_050);
      expect(readyA).toEqual(tvReady);
      expect(readyB).toEqual(tvReady);

      // The timer is running now: a normal answer scores and the round closes on the reveal.
      playerA.phone.send({ type: 'answer', index: 0, choice: correctIndex });
      const progress = (await tv.waitMatching(
        (message) => message.type === 'progress' && (message as ProgressMessage).answered === 1,
      )) as ProgressMessage;
      expect(progress).toEqual({
        type: 'progress',
        answered: 1,
        total: 2,
        answeredIds: [playerA.joined.playerId],
      });

      playerB.phone.send({ type: 'answer', index: 0, choice: correctIndex });
      const reveal = (await tv.next('reveal')) as RevealMessage;
      expect(reveal.index).toBe(0);
      expect(reveal.correctIndex).toBe(correctIndex);
      expect(reveal.choices[reveal.correctIndex]).toBe(CORRECT);
      expect(reveal.counts[correctIndex]).toBe(2);
      // The TV reveal keeps the image; the phone frames never carry it.
      expect(reveal.imageUrl).toBe(IMAGE_URL);
      expect(reveal.imageAlt).toBe(IMAGE_ALT);
      const pointsA = reveal.points[playerA.joined.playerId] ?? 0;
      const pointsB = reveal.points[playerB.joined.playerId] ?? 0;
      expect(pointsA).toBeGreaterThan(0);
      expect(pointsB).toBeGreaterThan(0);

      const phoneRevealA = await playerA.phone.next('reveal');
      const phoneRevealB = await playerB.phone.next('reveal');
      expect(phoneRevealA).toEqual({
        type: 'reveal',
        index: 0,
        correct: true,
        points: pointsA,
        correctText: CORRECT,
      });
      expect(phoneRevealB).toEqual({
        type: 'reveal',
        index: 0,
        correct: true,
        points: pointsB,
        correctText: CORRECT,
      });
      for (const frame of [...playerA.phone.received, ...playerB.phone.received]) {
        expect(JSON.stringify(frame)).not.toContain('upload.wikimedia.org');
        expect(frame).not.toHaveProperty('imageUrl');
        expect(frame).not.toHaveProperty('imageAlt');
        expect(frame).not.toHaveProperty('correctIndex');
        expect(frame).not.toHaveProperty('counts');
      }

      // The game finishes normally afterwards.
      const finished = await tv.waitMatching(
        (message) =>
          message.type === 'room' && (message as unknown as RoomMessage).phase === 'finished',
        3000,
      );
      expect(finished.type).toBe('room');
    } finally {
      for (const client of clients) client.close();
      await server.close();
      fixture.remove();
    }
  }, 15_000);

  it('starts the timer for imageReady { failed: true } and drops a non-boolean failed (B037, B041)', async () => {
    const fixture = writeImagePack();
    const server = await startServer(fixture.dir);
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
      tv.send({ type: 'startGame' });
      const tvQuestion = (await tv.next('question')) as QuestionMessage;
      expect(tvQuestion.endsAt).toBeNull();
      await tv.next('progress');
      await player.phone.next('question');

      // B041: `failed` is an optional boolean; a string value drops the whole frame.
      tv.send({ type: 'imageReady', index: 0, failed: 'yes' });
      await expect(tv.next('questionReady', 150)).rejects.toThrow();
      await expect(player.phone.next('questionReady', 150)).rejects.toThrow();

      // B037: a valid `failed: true` starts the timer just like a loaded image.
      const beforeReady = Date.now();
      tv.send({ type: 'imageReady', index: 0, failed: true });
      const tvReady = (await tv.next('questionReady')) as QuestionReadyMessage;
      const phoneReady = (await player.phone.next('questionReady')) as QuestionReadyMessage;
      expect(tvReady.index).toBe(0);
      expect(tvReady.endsAt).toBeGreaterThan(beforeReady);
      expect(phoneReady).toEqual(tvReady);

      // The timer really runs: an answer now scores and moves the progress count.
      const correctIndex = tvQuestion.choices.indexOf(CORRECT);
      player.phone.send({ type: 'answer', index: 0, choice: correctIndex });
      const progress = (await tv.waitMatching(
        (message) => message.type === 'progress' && (message as ProgressMessage).answered === 1,
      )) as ProgressMessage;
      expect(progress.total).toBe(1);
      expect(progress.answeredIds).toEqual([player.joined.playerId]);
    } finally {
      for (const client of clients) client.close();
      await server.close();
      fixture.remove();
    }
  }, 15_000);

  it('starts the timer from the server fallback when the TV never reports the image (B037)', async () => {
    const fixture = writeImagePack();
    const server = await startServer(fixture.dir, { imageReadyTimeoutMs: 120 });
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
      tv.send({ type: 'startGame' });
      const tvQuestion = (await tv.next('question')) as QuestionMessage;
      expect(tvQuestion.endsAt).toBeNull();
      await tv.next('progress');
      await player.phone.next('question');

      // No imageReady arrives; the shortened fallback starts the timer and tells both.
      const tvReady = (await tv.next('questionReady', 2000)) as QuestionReadyMessage;
      const phoneReady = (await player.phone.next('questionReady')) as QuestionReadyMessage;
      expect(tvReady).toEqual({ type: 'questionReady', index: 0, endsAt: expect.any(Number) });
      expect(phoneReady).toEqual(tvReady);

      // A late imageReady then changes nothing: no second questionReady.
      tv.send({ type: 'imageReady', index: 0 });
      await expect(tv.next('questionReady', 100)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
      fixture.remove();
    }
  }, 15_000);
});

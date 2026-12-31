import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type { GameClock } from '../src/server/game.js';
import type {
  JoinedMessage,
  LobbyOptionsMessage,
  PlayerView,
  QuestionMessage,
  ServerMessage,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface RoomMessage {
  type: 'room';
  phase: string;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
  youAreCohost?: boolean;
}

/** Deterministic clock for the return-to-lobby reset test. */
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

  /** Drops the frames already received, so the next wait only sees fresh frames. */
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

async function startServer(
  timings: {
    clock?: ManualClock;
    questionDurationMs?: number;
    revealDurationMs?: number;
    scoreboardDurationMs?: number;
  } = {},
): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'questions'),
    fallbackPort: 0,
    ...(timings.clock === undefined ? {} : { clock: timings.clock }),
    questionDurationMs: timings.questionDurationMs ?? 20_000,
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

function phoneRoomWhere(phone: Client, match: (room: RoomMessage) => boolean): Promise<RoomMessage> {
  return phone.waitMatching(
    (message) => message.type === 'room' && match(message as unknown as RoomMessage),
  ) as unknown as Promise<RoomMessage>;
}

function tvRoomWhere(tv: Client, match: (room: RoomMessage) => boolean): Promise<RoomMessage> {
  return tv.waitMatching(
    (message) => message.type === 'room' && match(message as unknown as RoomMessage),
  ) as unknown as Promise<RoomMessage>;
}

const DEFAULT_SELECTION = {
  mode: 'classic',
  durationMs: 20_000,
  difficulty: 'mixed',
  questionCount: 10,
  categories: ['geografija', 'istorija'],
} as const;

/** TV + co-host phone (Aistė) + plain phone (Bronius) all in the lobby, drained. */
async function setupCohostLobby(
  server: TestServer,
  clients: Client[],
  existing?: { tv: Client; code: string },
): Promise<{
  tv: Client;
  code: string;
  cohost: Client;
  plain: Client;
  cohostId: string;
}> {
  const { tv, code } = existing ?? (await hostRoom(server.port, clients));
  const aiste = await joinPhone(server.port, clients, code, 'Aistė');
  const bronius = await joinPhone(server.port, clients, code, 'Bronius');
  await tvRoomWhere(tv, (room) => room.players.filter((player) => player.connected).length === 2);
  tv.drain();
  aiste.phone.drain();
  bronius.phone.drain();

  tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
  await tvRoomWhere(tv, (room) =>
    room.players.some((player) => player.playerId === aiste.joined.playerId && player.cohost),
  );
  await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);
  // The broadcast after promotion also carries `lobbyOptions`; drop it before the test acts.
  tv.drain();
  aiste.phone.drain();
  bronius.phone.drain();
  return {
    tv,
    code,
    cohost: aiste.phone,
    plain: bronius.phone,
    cohostId: aiste.joined.playerId,
  };
}

describe('lobby options sync over WebSocket (S31, D049)', () => {
  it('sends the default selection to the TV and broadcasts a TV change to the co-host only', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);

      // The room starts with the shared defaults: classic, 20 s, mixed, 10, all categories.
      const initial = (await tv.next('lobbyOptions')) as LobbyOptionsMessage;
      expect(initial).toEqual({
        type: 'lobbyOptions',
        ...DEFAULT_SELECTION,
        categories: [...DEFAULT_SELECTION.categories],
      });

      const { cohost, plain } = await setupCohostLobby(server, clients, { tv, code });

      tv.send({
        type: 'setLobbyOptions',
        mode: 'fibbage',
        durationMs: 30_000,
        difficulty: 'hard',
        questionCount: 15,
        categories: ['istorija'],
      });
      const expected: LobbyOptionsMessage = {
        type: 'lobbyOptions',
        mode: 'fibbage',
        durationMs: 30_000,
        difficulty: 'hard',
        questionCount: 15,
        categories: ['istorija'],
      };
      const tvFrame = (await tv.next('lobbyOptions')) as LobbyOptionsMessage;
      const cohostFrame = (await cohost.next('lobbyOptions')) as LobbyOptionsMessage;
      expect(tvFrame).toEqual(expected);
      expect(cohostFrame).toEqual(expected);

      // A non-co-host phone never receives a `lobbyOptions` frame at all.
      expect(plain.received.some((frame) => frame.type === 'lobbyOptions')).toBe(false);
      await expect(plain.next('lobbyOptions', 150)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('broadcasts a co-host change to the TV and the co-host phone only', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, cohost, plain } = await setupCohostLobby(server, clients);

      cohost.send({
        type: 'setLobbyOptions',
        mode: 'classic',
        durationMs: 45_000,
        difficulty: 'medium',
        questionCount: 5,
        categories: ['geografija'],
      });
      const expected: LobbyOptionsMessage = {
        type: 'lobbyOptions',
        mode: 'classic',
        durationMs: 45_000,
        difficulty: 'medium',
        questionCount: 5,
        categories: ['geografija'],
      };
      expect(await tv.next('lobbyOptions')).toEqual(expected);
      expect(await cohost.next('lobbyOptions')).toEqual(expected);
      expect(plain.received.some((frame) => frame.type === 'lobbyOptions')).toBe(false);
      await expect(plain.next('lobbyOptions', 150)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('drops invalid selections and keeps the previous one', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, cohost } = await setupCohostLobby(server, clients);

      const chosen = {
        mode: 'classic',
        durationMs: 30_000,
        difficulty: 'easy',
        questionCount: 5,
        categories: ['istorija'],
      } as const;
      tv.send({ type: 'setLobbyOptions', ...chosen, categories: [...chosen.categories] });
      expect(await tv.next('lobbyOptions')).toEqual({
        type: 'lobbyOptions',
        ...chosen,
        categories: [...chosen.categories],
      });
      await cohost.next('lobbyOptions');
      tv.drain();
      cohost.drain();

      const invalid: Array<Record<string, unknown>> = [
        { ...chosen, mode: 'other' },
        { ...chosen, durationMs: 12_345 },
        { ...chosen, durationMs: '30000' },
        { ...chosen, difficulty: 'extreme' },
        { ...chosen, questionCount: 7 },
        { ...chosen, questionCount: '10' },
        { ...chosen, categories: ['nezinoma'] },
        { ...chosen, categories: ['istorija', 'nezinoma'] },
        { ...chosen, categories: ['istorija', 5] },
        { ...chosen, categories: 'istorija' },
        // Every field of a `setLobbyOptions` frame is required.
        { mode: 'classic', durationMs: 30_000, difficulty: 'easy', questionCount: 5 },
      ];
      for (const frame of invalid) {
        tv.send({ type: 'setLobbyOptions', ...frame });
        await expect(tv.next('lobbyOptions', 120)).rejects.toThrow();
      }

      // The stored selection is still the last valid one: a roster broadcast repeats it.
      cohost.drain();
      tv.drain();
      cohost.send({ type: 'updateNickname', nickname: 'Aistė K.' });
      const repeated = (await tv.next('lobbyOptions')) as LobbyOptionsMessage;
      expect(repeated).toEqual({
        type: 'lobbyOptions',
        ...chosen,
        categories: [...chosen.categories],
      });

      // And an optionless `startGame` uses that selection: easy istorija has one question,
      // and its round lasts the lobby's 30 s.
      tv.send({ type: 'startGame' });
      const question = (await tv.next('question')) as QuestionMessage;
      expect(question.total).toBe(1);
      expect(question.prompt).toBe('Vilnius buvo Lietuvos Didžiosios Kunigaikštystės sostinė.');
      expect(question.endsAt! - Date.now()).toBeGreaterThan(20_000);
      expect(question.endsAt! - Date.now()).toBeLessThanOrEqual(30_000);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('accepts a category list in any order and stores it once in pack order', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, cohost } = await setupCohostLobby(server, clients);
      tv.send({
        type: 'setLobbyOptions',
        mode: 'classic',
        durationMs: 20_000,
        difficulty: 'mixed',
        questionCount: 10,
        categories: ['istorija', 'geografija', 'istorija'],
      });
      const expected: LobbyOptionsMessage = {
        type: 'lobbyOptions',
        mode: 'classic',
        durationMs: 20_000,
        difficulty: 'mixed',
        questionCount: 10,
        categories: ['geografija', 'istorija'],
      };
      expect(await tv.next('lobbyOptions')).toEqual(expected);
      expect(await cohost.next('lobbyOptions')).toEqual(expected);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('ignores setLobbyOptions from a plain phone or an unbound socket', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, cohost, plain } = await setupCohostLobby(server, clients);

      const change = {
        type: 'setLobbyOptions',
        mode: 'fibbage',
        durationMs: 10_000,
        difficulty: 'hard',
        questionCount: 20,
        categories: [],
      };
      plain.send(change);
      await expect(tv.next('lobbyOptions', 150)).rejects.toThrow();
      await expect(cohost.next('lobbyOptions', 150)).rejects.toThrow();
      await expect(plain.next('lobbyOptions', 150)).rejects.toThrow();
      expect(plain.received.some((frame) => frame.type === 'lobbyOptions')).toBe(false);

      // A socket that is neither a host nor a player of any room is ignored as well.
      const stranger = await Client.connect(server.port);
      clients.push(stranger);
      stranger.send(change);
      await expect(tv.next('lobbyOptions', 150)).rejects.toThrow();
      await expect(cohost.next('lobbyOptions', 150)).rejects.toThrow();
      expect(stranger.received).toEqual([]);

      // The selection is still the room default: a roster broadcast repeats it.
      cohost.drain();
      tv.drain();
      plain.send({ type: 'updateNickname', nickname: 'Bronius K.' });
      expect(await tv.next('lobbyOptions')).toEqual({
        type: 'lobbyOptions',
        ...DEFAULT_SELECTION,
        categories: [...DEFAULT_SELECTION.categories],
      });
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('ignores setLobbyOptions outside the lobby', async () => {
    const clock = new ManualClock();
    const server = await startServer({ clock });
    const clients: Client[] = [];
    try {
      const { tv, cohost } = await setupCohostLobby(server, clients);
      tv.send({ type: 'startGame' });
      await tv.next('question');
      tv.drain();
      cohost.drain();

      tv.send({
        type: 'setLobbyOptions',
        mode: 'fibbage',
        durationMs: 10_000,
        difficulty: 'hard',
        questionCount: 20,
        categories: ['istorija'],
      });
      await expect(tv.next('lobbyOptions', 150)).rejects.toThrow();
      await expect(cohost.next('lobbyOptions', 150)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('resets the selection to the defaults when the room returns to the lobby', async () => {
    const clock = new ManualClock();
    const server = await startServer({ clock });
    const clients: Client[] = [];
    try {
      const { tv, cohost } = await setupCohostLobby(server, clients);

      tv.send({
        type: 'setLobbyOptions',
        mode: 'classic',
        durationMs: 10_000,
        difficulty: 'easy',
        questionCount: 5,
        categories: ['istorija'],
      });
      expect(await tv.next('lobbyOptions')).toEqual({
        type: 'lobbyOptions',
        mode: 'classic',
        durationMs: 10_000,
        difficulty: 'easy',
        questionCount: 5,
        categories: ['istorija'],
      });
      await cohost.next('lobbyOptions');
      tv.drain();
      cohost.drain();

      // The optionless start uses the lobby selection: one easy istorija question, 10 s.
      tv.send({ type: 'startGame' });
      const question = (await tv.next('question')) as QuestionMessage;
      expect(question.total).toBe(1);
      expect(question.endsAt).toBe(clock.now() + 10_000);
      await cohost.next('question');
      await tv.next('progress');

      clock.advance(10_000);
      await tv.next('reveal');
      clock.advance(60);
      await tvRoomWhere(tv, (room) => room.phase === 'finished');
      await phoneRoomWhere(cohost, (room) => room.phase === 'finished');
      tv.drain();
      cohost.drain();

      cohost.send({ type: 'playAgain' });
      await tvRoomWhere(tv, (room) => room.phase === 'lobby');
      await phoneRoomWhere(cohost, (room) => room.phase === 'lobby');
      const reset: LobbyOptionsMessage = {
        type: 'lobbyOptions',
        ...DEFAULT_SELECTION,
        categories: [...DEFAULT_SELECTION.categories],
      };
      expect(await tv.next('lobbyOptions')).toEqual(reset);
      expect(await cohost.next('lobbyOptions')).toEqual(reset);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

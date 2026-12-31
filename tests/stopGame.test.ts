import type { AddressInfo } from 'node:net';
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
import type {
  CategoryOption,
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
  categories?: CategoryOption[];
  youAreCohost?: boolean;
}

/** Deterministic clock: `advance` fires due timers in order without real delays. */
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
  token?: string,
): Promise<{ phone: Client; joined: JoinedMessage }> {
  const phone = await Client.connect(port);
  clients.push(phone);
  phone.send({ type: 'join', code, nickname, ...(token === undefined ? {} : { token }) });
  const joined = (await phone.next('joined')) as JoinedMessage;
  return { phone, joined };
}

function phoneRoomWhere(phone: Client, match: (room: RoomMessage) => boolean, timeoutMs = 3000): Promise<RoomMessage> {
  return phone.waitMatching(
    (message) => message.type === 'room' && match(message as unknown as RoomMessage),
    timeoutMs,
  ) as unknown as Promise<RoomMessage>;
}

function tvRoomWhere(tv: Client, match: (room: RoomMessage) => boolean, timeoutMs = 3000): Promise<RoomMessage> {
  return tv.waitMatching(
    (message) => message.type === 'room' && match(message as unknown as RoomMessage),
    timeoutMs,
  ) as unknown as Promise<RoomMessage>;
}

const DEFAULT_SELECTION = {
  mode: 'classic',
  durationMs: 20_000,
  difficulty: 'mixed',
  questionCount: 10,
  categories: ['geografija', 'istorija'],
} as const;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** TV + co-host phone (Aistė) + plain phone (Bronius), all drained. */
async function setupCohostLobby(
  server: TestServer,
  clients: Client[],
): Promise<{ tv: Client; code: string; cohost: Client; plain: Client; cohostId: string }> {
  const { tv, code } = await hostRoom(server.port, clients);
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
  tv.drain();
  aiste.phone.drain();
  bronius.phone.drain();
  return { tv, code, cohost: aiste.phone, plain: bronius.phone, cohostId: aiste.joined.playerId };
}

describe('stopGame over WebSocket (S32, D050)', () => {
  it('host stopGame mid-question returns the room to the lobby with the same players', async () => {
    const clock = new ManualClock();
    const server = await startServer({ clock });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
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

      // A non-default lobby selection: classic geografija, 30 s.
      tv.send({
        type: 'setLobbyOptions',
        mode: 'classic',
        durationMs: 30_000,
        difficulty: 'mixed',
        questionCount: 5,
        categories: ['geografija'],
      });
      await tv.next('lobbyOptions');
      await aiste.phone.next('lobbyOptions');
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();

      tv.send({ type: 'startGame' });
      expect(((await tv.next('question')) as QuestionMessage).total).toBe(2);
      await aiste.phone.next('question');
      await bronius.phone.next('question');
      await tvRoomWhere(tv, (room) => room.phase === 'question');
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();

      // A late joiner during the game is a spectator of the running game.
      const ceslovas = await joinPhone(server.port, clients, code, 'Česlovas');
      await tvRoomWhere(tv, (room) => room.players.filter((player) => player.connected).length === 3);
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();
      ceslovas.phone.drain();

      const playerIds = [aiste.joined.playerId, bronius.joined.playerId, ceslovas.joined.playerId];
      tv.send({ type: 'stopGame' });

      const tvLobby = await tvRoomWhere(tv, (room) => room.phase === 'lobby');
      expect(tvLobby.code).toBe(code);
      expect(tvLobby.players.map((player) => player.playerId).sort()).toEqual([...playerIds].sort());
      expect(tvLobby.players.every((player) => player.connected)).toBe(true);
      expect(tvLobby.players.every((player) => player.score === 0)).toBe(true);
      expect(
        tvLobby.players.find((player) => player.playerId === aiste.joined.playerId)?.cohost,
      ).toBe(true);

      const aisteLobby = await phoneRoomWhere(aiste.phone, (room) => room.phase === 'lobby');
      expect(aisteLobby.youAreCohost).toBe(true);
      const broniusLobby = await phoneRoomWhere(bronius.phone, (room) => room.phase === 'lobby');
      expect(broniusLobby.youAreCohost).toBe(false);
      const ceslovasLobby = await phoneRoomWhere(ceslovas.phone, (room) => room.phase === 'lobby');
      expect(ceslovasLobby.phase).toBe('lobby');

      // Lobby options reset to the defaults for the TV and the co-host phone only (D049).
      const reset: LobbyOptionsMessage = {
        type: 'lobbyOptions',
        ...DEFAULT_SELECTION,
        categories: [...DEFAULT_SELECTION.categories],
      };
      expect(await tv.next('lobbyOptions')).toEqual(reset);
      expect(await aiste.phone.next('lobbyOptions')).toEqual(reset);
      expect(bronius.phone.received.some((frame) => frame.type === 'lobbyOptions')).toBe(false);
      expect(ceslovas.phone.received.some((frame) => frame.type === 'lobbyOptions')).toBe(false);

      // No stale question/reveal/scoreboard frames arrive after the stop.
      const tvSeen = tv.received.length;
      const phoneSeen = aiste.phone.received.length;
      clock.advance(120_000);
      await wait(120);
      const stale = (frames: ServerMessage[], from: number): string[] =>
        frames
          .slice(from)
          .map((frame) => frame.type)
          .filter((type) =>
            ['question', 'questionReady', 'progress', 'reveal', 'lie', 'vote', 'fibreveal', 'scoreboard'].includes(
              type,
            ),
          );
      expect(stale(tv.received, tvSeen)).toEqual([]);
      expect(stale(aiste.phone.received, phoneSeen)).toEqual([]);

      // The next startGame works with the reset defaults: all 4 classic questions, 20 s.
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();
      ceslovas.phone.drain();
      tv.send({ type: 'startGame' });
      const nextQuestion = (await tv.next('question')) as QuestionMessage;
      expect(nextQuestion.total).toBe(4);
      expect(nextQuestion.endsAt).toBe(clock.now() + 20_000);
      // The spectator of the stopped game plays again in the next game.
      expect(await ceslovas.phone.next('question')).toMatchObject({ type: 'question', index: 0 });
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('co-host stopGame works and keeps the co-host flag and its reconnection token', async () => {
    const clock = new ManualClock();
    const server = await startServer({ clock });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      const bronius = await joinPhone(server.port, clients, code, 'Bronius');
      await tvRoomWhere(tv, (room) => room.players.filter((player) => player.connected).length === 2);

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWhere(tv, (room) =>
        room.players.some((player) => player.playerId === aiste.joined.playerId && player.cohost),
      );
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);

      aiste.phone.send({ type: 'startGame' });
      await tv.next('question');
      await tvRoomWhere(tv, (room) => room.phase === 'question');
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();

      aiste.phone.send({ type: 'stopGame' });
      const tvLobby = await tvRoomWhere(tv, (room) => room.phase === 'lobby');
      expect(tvLobby.code).toBe(code);
      expect(tvLobby.players).toHaveLength(2);
      await phoneRoomWhere(aiste.phone, (room) => room.phase === 'lobby' && room.youAreCohost === true);
      await phoneRoomWhere(bronius.phone, (room) => room.phase === 'lobby' && room.youAreCohost === false);
      expect(await tv.next('lobbyOptions')).toEqual({
        type: 'lobbyOptions',
        ...DEFAULT_SELECTION,
        categories: [...DEFAULT_SELECTION.categories],
      });

      // The player slot and its token survive the stop: a token rejoin is the same player.
      aiste.phone.close();
      tv.drain();
      const again = await joinPhone(server.port, clients, code, 'Aistė', aiste.joined.token);
      expect(again.joined.playerId).toBe(aiste.joined.playerId);
      const reconnected = await phoneRoomWhere(
        again.phone,
        (room) => room.phase === 'lobby' && room.youAreCohost === true,
      );
      expect(reconnected.categories).toHaveLength(2);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('ignores stopGame from a plain phone and from an unbound socket', async () => {
    const clock = new ManualClock();
    const server = await startServer({ clock });
    const clients: Client[] = [];
    try {
      const { tv, plain } = await setupCohostLobby(server, clients);
      tv.send({ type: 'startGame' });
      await tv.next('question');
      await tvRoomWhere(tv, (room) => room.phase === 'question');
      tv.drain();

      plain.send({ type: 'stopGame' });
      await expect(tvRoomWhere(tv, (room) => room.phase === 'lobby', 150)).rejects.toThrow();

      const stranger = await Client.connect(server.port);
      clients.push(stranger);
      stranger.send({ type: 'stopGame' });
      await expect(tvRoomWhere(tv, (room) => room.phase === 'lobby', 150)).rejects.toThrow();
      expect(stranger.received).toEqual([]);

      // The game is still running: a roster change still reports the question phase.
      plain.send({ type: 'updateNickname', nickname: 'Bronius K.' });
      const stillPlaying = await tvRoomWhere(tv, (room) =>
        room.players.some((player) => player.nickname === 'Bronius K.'),
      );
      expect(stillPlaying.phase).toBe('question');
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('is a no-op in the lobby', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv } = await setupCohostLobby(server, clients);
      const tvSeen = tv.received.length;
      tv.send({ type: 'stopGame' });
      await wait(150);
      // No broadcast at all: no room frame, no lobbyOptions, no error.
      expect(tv.received.length).toBe(tvSeen);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('returns to the lobby cleanly from finished', async () => {
    const clock = new ManualClock();
    const server = await startServer({ clock });
    const clients: Client[] = [];
    try {
      const { tv, cohost, plain } = await setupCohostLobby(server, clients);
      tv.send({
        type: 'setLobbyOptions',
        mode: 'classic',
        durationMs: 10_000,
        difficulty: 'easy',
        questionCount: 5,
        categories: ['istorija'],
      });
      await tv.next('lobbyOptions');
      await cohost.next('lobbyOptions');

      // One easy istorija question: the room reaches `finished` in two clock steps.
      tv.send({ type: 'startGame' });
      expect(((await tv.next('question')) as QuestionMessage).total).toBe(1);
      clock.advance(10_000);
      await tv.next('reveal');
      clock.advance(60);
      await tvRoomWhere(tv, (room) => room.phase === 'finished');
      await phoneRoomWhere(cohost, (room) => room.phase === 'finished');
      await phoneRoomWhere(plain, (room) => room.phase === 'finished');
      tv.drain();
      cohost.drain();
      plain.drain();

      tv.send({ type: 'stopGame' });
      const lobby = await tvRoomWhere(tv, (room) => room.phase === 'lobby');
      expect(lobby.players).toHaveLength(2);
      await phoneRoomWhere(cohost, (room) => room.phase === 'lobby' && room.youAreCohost === true);
      await phoneRoomWhere(plain, (room) => room.phase === 'lobby' && room.youAreCohost === false);
      const reset: LobbyOptionsMessage = {
        type: 'lobbyOptions',
        ...DEFAULT_SELECTION,
        categories: [...DEFAULT_SELECTION.categories],
      };
      expect(await tv.next('lobbyOptions')).toEqual(reset);
      expect(await cohost.next('lobbyOptions')).toEqual(reset);

      // No stale finish/scoreboard frames after the lobby frame.
      const tvSeen = tv.received.length;
      await wait(120);
      expect(tv.received.slice(tvSeen).map((frame) => frame.type)).not.toContain('scoreboard');

      // The next game starts with the reset defaults.
      tv.send({ type: 'startGame' });
      expect(((await tv.next('question')) as QuestionMessage).total).toBe(4);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

function classicQuestion(number: number): ClassicQuestion {
  return {
    id: `c${number}`,
    category: 'geografija',
    categoryLabel: 'Geografija',
    difficulty: 'easy',
    type: 'multiple_choice',
    prompt: `Klausimas numeris ${number}`,
    answers: ['Taip'],
    choices: ['Taip', 'Ne', 'Gal', 'Nežinau'],
  };
}

function fibbageQuestion(number: number): FibbageQuestion {
  return {
    id: `f${number}`,
    category: 'geografija',
    categoryLabel: 'Geografija',
    difficulty: 'easy',
    type: 'fibbage',
    prompt: `Fibbage klausimas ${number} ___`,
    answers: [`Tiesa ${number}`],
  };
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Game.stop (S32)', () => {
  it('returns to the lobby without events and keeps the recent-questions memory', () => {
    const clock = new ManualClock();
    const events: GameEvent[] = [];
    const game = new Game({
      questions: [1, 2, 3, 4, 5, 6, 7].map(classicQuestion),
      clock,
      random: seededRandom(7),
      questionDurationMs: 20_000,
      revealDurationMs: 5_000,
      scoreboardDurationMs: 6_000,
      onEvent: (event) => events.push(event),
    });
    game.syncPlayers([{ playerId: 'p1', connected: true, number: 1, nickname: 'P1' }]);

    expect(game.stop()).toBe(false);
    expect(game.start({ mode: 'classic', questionCount: 5 })).toBe(true);
    const shown = events.find((event) => event.type === 'question');
    const shownPrompt = shown?.type === 'question' ? shown.message.prompt : '';
    expect(shownPrompt).not.toBe('');
    const shownId = game.recentQuestionIds[0];
    expect(shownId).toBeDefined();
    const before = events.length;

    expect(game.stop()).toBe(true);
    expect(game.phase).toBe('lobby');
    expect(events.slice(before).map((event) => event.type)).toEqual(['phase']);
    expect(game.recentQuestionIds).toEqual([shownId]);
    expect(game.scoreOf('p1')).toBe(0);

    // No timer survives the stop: advancing time emits nothing.
    clock.advance(60_000);
    expect(events.slice(before).map((event) => event.type)).toEqual(['phase']);

    // The next game skips the question shown before the stop (D039).
    expect(game.start({ mode: 'classic', questionCount: 5 })).toBe(true);
    const nextQuestion = events.filter((event) => event.type === 'question').at(-1);
    expect(nextQuestion?.type).toBe('question');
    if (nextQuestion?.type === 'question') {
      expect(nextQuestion.message.prompt).not.toBe(shownPrompt);
    }
  });

  it('stops a fibbage lie phase without unlocking vote or reveal frames', () => {
    const clock = new ManualClock();
    const events: GameEvent[] = [];
    const game = new Game({
      questions: [classicQuestion(1)],
      fibbageQuestions: [fibbageQuestion(1), fibbageQuestion(2)],
      clock,
      random: seededRandom(3),
      questionDurationMs: 20_000,
      fibRevealDurationMs: 8_000,
      scoreboardDurationMs: 6_000,
      onEvent: (event) => events.push(event),
    });
    game.syncPlayers([{ playerId: 'p1', connected: true, number: 1, nickname: 'P1' }]);

    expect(game.start({ mode: 'fibbage', questionCount: 5 })).toBe(true);
    expect(game.phase).toBe('lie');
    const before = events.length;
    expect(game.stop()).toBe(true);
    expect(game.phase).toBe('lobby');

    clock.advance(60_000);
    expect(events.slice(before).map((event) => event.type)).toEqual(['phase']);
  });
});

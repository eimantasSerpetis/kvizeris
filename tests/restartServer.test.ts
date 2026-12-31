import { spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it, vi } from 'vitest';
import { createKvizerisServer, restartProcess } from '../src/server/app.js';
import type { RoomRegistry } from '../src/server/rooms.js';
import type {
  JoinedMessage,
  PlayerView,
  ServerMessage,
} from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface RoomMessage {
  type: 'room';
  phase: string;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
}

interface InfoBody {
  roomCode: string | null;
  lanUrl: string;
  questionCount: number;
}

type Waiter = { match: (message: ServerMessage) => boolean; resolve: (message: ServerMessage) => void };

class Client {
  private readonly queue: ServerMessage[] = [];
  private readonly waiters: Waiter[] = [];
  readonly received: ServerMessage[] = [];
  readonly closed: Promise<void>;

  private constructor(private readonly socket: WebSocket) {
    this.closed = new Promise((resolve) => socket.once('close', () => resolve()));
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
    try {
      this.socket.terminate();
    } catch {
      // Already closed.
    }
  }
}

interface TestServer {
  port: number;
  registry: RoomRegistry;
  restarts: number;
  close(): Promise<void>;
}

async function startServer(restart?: () => void | Promise<void>): Promise<TestServer> {
  const state = { restarts: 0 };
  const { server, registry } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'questions'),
    fallbackPort: 0,
    questionDurationMs: 20_000,
    revealDurationMs: 60,
    scoreboardDurationMs: 60,
    restart:
      restart ??
      (() => {
        state.restarts += 1;
      }),
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    registry,
    get restarts() {
      return state.restarts;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function getInfo(port: number): Promise<InfoBody> {
  const response = await fetch(`http://127.0.0.1:${port}/api/info`);
  expect(response.status).toBe(200);
  return (await response.json()) as InfoBody;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// restartProcess unit tests (S33, D051)
// ---------------------------------------------------------------------------

interface FakeChild {
  once(event: string, listener: (arg?: unknown) => void): FakeChild;
  emit(event: string, arg?: unknown): void;
  unref: ReturnType<typeof vi.fn>;
}

function createFakeChild(): FakeChild {
  const listeners = new Map<string, Array<(arg?: unknown) => void>>();
  const child: FakeChild = {
    once(event, listener) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
      return child;
    },
    emit(event, arg) {
      for (const listener of listeners.get(event) ?? []) listener(arg);
      listeners.delete(event);
    },
    unref: vi.fn(),
  };
  return child;
}

function fakeSpawn(create: () => FakeChild): {
  spawnMock: ReturnType<typeof vi.fn>;
  child: FakeChild;
} {
  const child = create();
  const spawnMock = vi.fn(() => child);
  return { spawnMock, child };
}

describe('restartProcess (S33, D051)', () => {
  it('spawns a detached copy of this process with the same argv and env, then exits', async () => {
    const { spawnMock, child } = fakeSpawn(createFakeChild);
    const exit = vi.fn();
    const result = restartProcess({
      spawn: spawnMock as unknown as typeof spawn,
      exit,
      execPath: '/usr/bin/node',
      argv: ['dist/server/main.js'],
      env: { PORT: '3000' },
    });

    expect(spawnMock).toHaveBeenCalledTimes(1);
    expect(spawnMock).toHaveBeenCalledWith('/usr/bin/node', ['dist/server/main.js'], {
      detached: true,
      stdio: 'inherit',
      env: { PORT: '3000' },
    });
    expect(exit).not.toHaveBeenCalled();

    child.emit('spawn');
    await expect(result).resolves.toBe(true);
    expect(child.unref).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('defaults to the current Node binary, script arguments and environment', async () => {
    const { spawnMock, child } = fakeSpawn(createFakeChild);
    const exit = vi.fn();
    const result = restartProcess({
      spawn: spawnMock as unknown as typeof spawn,
      exit,
    });

    expect(spawnMock).toHaveBeenCalledWith(process.execPath, process.argv.slice(1), {
      detached: true,
      stdio: 'inherit',
      env: process.env,
    });
    child.emit('spawn');
    await expect(result).resolves.toBe(true);
  });

  it('logs the error and keeps the current process running when the spawn emits error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { spawnMock, child } = fakeSpawn(createFakeChild);
      const exit = vi.fn();
      const result = restartProcess({
        spawn: spawnMock as unknown as typeof spawn,
        exit,
      });

      child.emit('error', new Error('spawn ENOENT'));
      await expect(result).resolves.toBe(false);
      expect(exit).not.toHaveBeenCalled();
      expect(child.unref).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('logs the error and keeps the current process running when spawn throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const spawnMock = vi.fn(() => {
        throw new Error('spawn exploded');
      });
      const exit = vi.fn();
      const result = restartProcess({
        spawn: spawnMock as unknown as typeof spawn,
        exit,
      });

      await expect(result).resolves.toBe(false);
      expect(exit).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// WebSocket integration (S33, D051)
// ---------------------------------------------------------------------------

async function hostRoom(port: number, clients: Client[]): Promise<{ tv: Client; code: string }> {
  const tv = await Client.connect(port);
  clients.push(tv);
  tv.send({ type: 'host' });
  const room = (await tv.next('room')) as unknown as RoomMessage;
  return { tv, code: room.code };
}

describe('restartServer over WebSocket (S33, D051)', () => {
  it('clears every room and triggers the respawn when the TV sends restartServer', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const phone = await Client.connect(server.port);
      clients.push(phone);
      phone.send({ type: 'join', code, nickname: 'Aistė' });
      const joined = (await phone.next('joined')) as JoinedMessage;
      expect(joined.type).toBe('joined');
      expect((await getInfo(server.port)).roomCode).toBe(code);
      expect(server.registry.activeRoomCode()).toBe(code);

      tv.send({ type: 'restartServer' });
      await Promise.all([tv.closed, phone.closed]);

      expect(server.restarts).toBe(1);
      // Cleared rooms: this is the state a freshly spawned process serves, with no room.
      expect((await getInfo(server.port)).roomCode).toBeNull();
      expect(server.registry.activeRoomCode()).toBeNull();

      // The TV reconnects to the restarted server and hosts a fresh room (new code).
      const reconnected = await Client.connect(server.port);
      clients.push(reconnected);
      reconnected.send({ type: 'host' });
      const fresh = (await reconnected.next('room')) as unknown as RoomMessage;
      expect(fresh.phase).toBe('lobby');
      expect(fresh.players).toEqual([]);
      expect(fresh.code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
      expect((await getInfo(server.port)).roomCode).toBe(fresh.code);

      // The old room code is gone: the fresh code has no persistence from the old room.
      const stale = await Client.connect(server.port);
      clients.push(stale);
      stale.send({ type: 'join', code, nickname: 'Bronius' });
      expect(await stale.next('error')).toEqual({ type: 'error', code: 'room_not_found' });
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('ignores restartServer from a phone, a co-host phone and an unbound socket', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const cohost = await Client.connect(server.port);
      const plain = await Client.connect(server.port);
      clients.push(cohost, plain);
      cohost.send({ type: 'join', code, nickname: 'Vedėjas' });
      const cohostJoined = (await cohost.next('joined')) as JoinedMessage;
      plain.send({ type: 'join', code, nickname: 'Bronius' });
      await plain.next('joined');

      tv.send({ type: 'setCohost', playerId: cohostJoined.playerId });
      await cohost.waitMatching(
        (message) =>
          message.type === 'room' &&
          'youAreCohost' in message &&
          (message as unknown as { youAreCohost: boolean }).youAreCohost,
      );

      const stranger = await Client.connect(server.port);
      clients.push(stranger);

      const tvSeen = tv.received.length;
      cohost.send({ type: 'restartServer' });
      plain.send({ type: 'restartServer' });
      stranger.send({ type: 'restartServer' });
      await wait(150);

      expect(server.restarts).toBe(0);
      expect(server.registry.activeRoomCode()).toBe(code);
      expect((await getInfo(server.port)).roomCode).toBe(code);
      expect(tv.received.length).toBe(tvSeen);
      expect(stranger.received).toEqual([]);

      // The rooms and sockets are untouched: a roster change still reaches the TV.
      plain.send({ type: 'updateNickname', nickname: 'Bronius K.' });
      const room = (await tv.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.some(
            (player) => player.nickname === 'Bronius K.',
          ),
      )) as unknown as RoomMessage;
      expect(room.phase).toBe('lobby');
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('keeps the server running when the respawn fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.fn();
    const fakeSpawn = vi.fn(() => {
      const child = createFakeChild();
      // The spawn error arrives asynchronously, before the replacement is up.
      queueMicrotask(() => child.emit('error', new Error('spawn ENOENT')));
      return child;
    });
    const server = await startServer(async () => {
      await restartProcess({
        spawn: fakeSpawn as unknown as typeof spawn,
        exit,
      });
    });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      expect((await getInfo(server.port)).roomCode).toBe(code);

      tv.send({ type: 'restartServer' });
      await tv.closed;
      await wait(50);

      // The failed spawn logs the error and never exits: the process stays alive.
      expect(fakeSpawn).toHaveBeenCalledTimes(1);
      expect(exit).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);

      // The server still answers HTTP and accepts a reconnecting TV into a fresh room.
      expect((await getInfo(server.port)).roomCode).toBeNull();
      const reconnected = await Client.connect(server.port);
      clients.push(reconnected);
      reconnected.send({ type: 'host' });
      const room = (await reconnected.next('room')) as unknown as RoomMessage;
      expect(room.phase).toBe('lobby');
      expect(room.players).toEqual([]);
      expect((await getInfo(server.port)).roomCode).toBe(room.code);
    } finally {
      errorSpy.mockRestore();
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

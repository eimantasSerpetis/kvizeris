import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it, vi } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type {
  ErrorMessage,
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
  hostConnected?: boolean;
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

  next(type: string, timeoutMs = 2000): Promise<ServerMessage> {
    return this.waitMatching((message) => message.type === type, timeoutMs);
  }

  waitMatching(match: (message: ServerMessage) => boolean, timeoutMs = 2000): Promise<ServerMessage> {
    const index = this.queue.findIndex(match);
    if (index >= 0) {
      return Promise.resolve(this.queue.splice(index, 1)[0]);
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
        reject(new Error(`Timed out waiting for a ${match.toString()} message`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  close(): void {
    this.socket.close();
  }
}

async function startServer(): Promise<{ port: number; close(): Promise<void> }> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'questions'),
    fallbackPort: 0,
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function withServer(body: (port: number, clients: Client[]) => Promise<void>): Promise<void> {
  const server = await startServer();
  const clients: Client[] = [];
  try {
    await body(server.port, clients);
  } finally {
    for (const client of clients) client.close();
    await server.close();
  }
}

async function hostRoom(port: number, clients: Client[]): Promise<{ tv: Client; code: string }> {
  const tv = await Client.connect(port);
  clients.push(tv);
  tv.send({ type: 'host' });
  const room = (await tv.next('room')) as unknown as RoomMessage;
  return { tv, code: room.code };
}

async function join(
  port: number,
  clients: Client[],
  code: string,
  nickname: string,
  token?: string,
): Promise<{ phone: Client; reply: ServerMessage }> {
  const phone = await Client.connect(port);
  clients.push(phone);
  phone.send({ type: 'join', code, nickname, ...(token === undefined ? {} : { token }) });
  const reply = await phone.next('joined');
  return { phone, reply };
}

describe('TV lobby and phone join', () => {
  it('gives the TV a room with a 4-character code and an empty player list', async () => {
    await withServer(async (port, clients) => {
      const tv = await Client.connect(port);
      clients.push(tv);
      tv.send({ type: 'host' });
      const room = (await tv.next('room')) as unknown as RoomMessage;

      expect(room.type).toBe('room');
      expect(room.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
      expect(room.players).toEqual([]);
      expect(room.maxPlayers).toBe(15);
    });
  });

  it('joins a phone, gives the first player number 1 and shows the name on the TV', async () => {
    await withServer(async (port, clients) => {
      const { tv, code } = await hostRoom(port, clients);
      const { phone, reply } = await join(port, clients, code, '  Jonas  ');

      const joined = reply as JoinedMessage;
      expect(joined.type).toBe('joined');
      expect(joined.number).toBe(1);
      expect(joined.playerId).toMatch(/[0-9a-f-]{36}/);
      expect(joined.token).toMatch(/^[0-9a-f]{32}$/);
      expect(joined.color).toMatch(/^#[0-9A-F]{6}$/i);
      expect(['circle', 'square', 'triangle']).toContain(joined.shape);

      const tvRoom = (await tv.waitMatching(
        (message) => message.type === 'room' && (message as unknown as RoomMessage).players.length === 1,
      )) as unknown as RoomMessage;
      expect(tvRoom.phase).toBe('lobby');
      expect(tvRoom.players[0]).toEqual({
        playerId: joined.playerId,
        number: 1,
        nickname: 'Jonas',
        color: joined.color,
        shape: joined.shape,
        score: 0,
        connected: true,
        cohost: false,
      });
      // Tokens never appear in the TV message.
      expect(JSON.stringify(tvRoom)).not.toContain(joined.token);

      const phoneRoom = (await phone.next('room')) as unknown as RoomMessage;
      expect(phoneRoom.code).toBe(code);
      expect(phoneRoom.hostConnected).toBe(true);
      expect(phoneRoom.players).toHaveLength(1);
    });
  });

  it('rejects a duplicate nickname in different case with name_taken', async () => {
    await withServer(async (port, clients) => {
      const { code } = await hostRoom(port, clients);
      await join(port, clients, code, 'Jonas');

      const phone = await Client.connect(port);
      clients.push(phone);
      phone.send({ type: 'join', code, nickname: 'jOnAs' });
      const error = (await phone.next('error')) as ErrorMessage;
      expect(error.code).toBe('name_taken');
    });
  });

  it('rejects the 16th player with room_full', async () => {
    await withServer(async (port, clients) => {
      const { code } = await hostRoom(port, clients);
      for (let index = 1; index <= 15; index += 1) {
        await join(port, clients, code, `Žaidėjas ${index}`);
      }

      const extra = await Client.connect(port);
      clients.push(extra);
      extra.send({ type: 'join', code, nickname: 'Šešioliktas' });
      const error = (await extra.next('error')) as ErrorMessage;
      expect(error.code).toBe('room_full');
    });
  });

  it('answers an unknown room code with room_not_found and an empty code with bad_code', async () => {
    await withServer(async (port, clients) => {
      await hostRoom(port, clients);

      const unknown = await Client.connect(port);
      clients.push(unknown);
      unknown.send({ type: 'join', code: 'ZZZZ', nickname: 'Jonas' });
      expect(((await unknown.next('error')) as ErrorMessage).code).toBe('room_not_found');

      const empty = await Client.connect(port);
      clients.push(empty);
      empty.send({ type: 'join', code: '', nickname: 'Jonas' });
      expect(((await empty.next('error')) as ErrorMessage).code).toBe('bad_code');
    });
  });

  it('rejects a nickname with control characters with bad_nickname', async () => {
    await withServer(async (port, clients) => {
      const { code } = await hostRoom(port, clients);

      const phone = await Client.connect(port);
      clients.push(phone);
      phone.send({ type: 'join', code, nickname: 'Jonas\u0007' });
      expect(((await phone.next('error')) as ErrorMessage).code).toBe('bad_nickname');

      phone.send({ type: 'join', code, nickname: 'a'.repeat(21) });
      expect(((await phone.next('error')) as ErrorMessage).code).toBe('bad_nickname');
    });
  });

  it('re-attaches a rejoin with the saved token to the same player and number', async () => {
    await withServer(async (port, clients) => {
      const { code } = await hostRoom(port, clients);
      const first = await join(port, clients, code, 'Jonas');
      const joined = first.reply as JoinedMessage;
      first.phone.close();

      const again = await join(port, clients, code, 'Jonas', joined.token);
      const rejoined = again.reply as JoinedMessage;
      expect(rejoined.playerId).toBe(joined.playerId);
      expect(rejoined.number).toBe(joined.number);
      expect(rejoined.token).toBe(joined.token);
    });
  });

  it('keeps the identity for a rejoin after the phone was gone for more than 30 seconds', async () => {
    // Fake only the timers the server uses for its grace period: no real waiting.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await withServer(async (port, clients) => {
        const { tv, code } = await hostRoom(port, clients);
        const first = await join(port, clients, code, 'Jonas');
        const joined = first.reply as JoinedMessage;

        first.phone.close();
        // The TV sees the disconnect; the record stays listed as disconnected.
        const disconnected = (await tv.waitMatching(
          (message) =>
            message.type === 'room' &&
            (message as unknown as RoomMessage).players[0]?.connected === false,
        )) as unknown as RoomMessage;
        expect(disconnected.players).toHaveLength(1);
        vi.advanceTimersByTime(31_000);

        const again = await join(port, clients, code, 'Jonas', joined.token);
        const rejoined = again.reply as JoinedMessage;
        expect(rejoined.playerId).toBe(joined.playerId);
        expect(rejoined.number).toBe(joined.number);
        expect(rejoined.color).toBe(joined.color);
        expect(rejoined.shape).toBe(joined.shape);
        expect(rejoined.token).toBe(joined.token);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts only connected players for the cap and reuses the oldest disconnected slot', async () => {
    await withServer(async (port, clients) => {
      const { tv, code } = await hostRoom(port, clients);

      // Five players take the first five identities and then drop their phones; their
      // records wait for a token rejoin instead of holding a slot.
      const ghosts: JoinedMessage[] = [];
      for (let index = 1; index <= 5; index += 1) {
        const { phone, reply } = await join(port, clients, code, `Svečias ${index}`);
        ghosts.push(reply as JoinedMessage);
        phone.close();
        await tv.waitMatching((message) => {
          if (message.type !== 'room') return false;
          const room = message as unknown as RoomMessage;
          return room.players.length === index && room.players.every((player) => !player.connected);
        });
      }

      const live: JoinedMessage[] = [];
      for (let index = 1; index <= 10; index += 1) {
        const { reply } = await join(port, clients, code, `Žaidėjas ${index}`);
        live.push(reply as JoinedMessage);
      }
      const tenConnected = (await tv.waitMatching((message) => {
        if (message.type !== 'room') return false;
        const room = message as unknown as RoomMessage;
        return room.players.filter((player) => player.connected).length === 10;
      })) as unknown as RoomMessage;
      expect(
        tenConnected.players.filter((player) => player.connected).map((player) => player.number),
      ).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

      // All 15 identities are held by records, but only 10 players are connected, so a
      // newcomer joins on the oldest disconnected player's slot.
      const newcomer = await join(port, clients, code, 'Naujokas');
      const joinedNewcomer = newcomer.reply as JoinedMessage;
      expect(joinedNewcomer.number).toBe(ghosts[0].number);

      const elevenConnected = (await tv.waitMatching((message) => {
        if (message.type !== 'room') return false;
        const room = message as unknown as RoomMessage;
        return room.players.filter((player) => player.connected).length === 11;
      })) as unknown as RoomMessage;
      const numbers = elevenConnected.players
        .filter((player) => player.connected)
        .map((player) => player.number);
      expect(new Set(numbers).size).toBe(11);
      expect(numbers).toContain(joinedNewcomer.number);
      for (const player of live) expect(numbers).toContain(player.number);

      // The other ghosts still own their identity for a token rejoin.
      const returning = await join(port, clients, code, 'Svečias 5', ghosts[4].token);
      const rejoined = returning.reply as JoinedMessage;
      expect(rejoined.playerId).toBe(ghosts[4].playerId);
      expect(rejoined.number).toBe(ghosts[4].number);
    });
  });

  it('answers an unknown message type with an error and keeps the socket open', async () => {
    await withServer(async (port, clients) => {
      const { code } = await hostRoom(port, clients);
      const phone = await Client.connect(port);
      clients.push(phone);

      phone.send({ type: 'dance' });
      expect(((await phone.next('error')) as ErrorMessage).code).toBe('bad_message');

      phone.send('not json at all');
      expect(((await phone.next('error')) as ErrorMessage).code).toBe('bad_message');

      phone.send({ type: 'join', code, nickname: 'Jonas' });
      const joined = (await phone.next('joined')) as JoinedMessage;
      expect(joined.number).toBe(1);
    });
  });

  it('renames a player with updateNickname and drops them on leave', async () => {
    await withServer(async (port, clients) => {
      const { tv, code } = await hostRoom(port, clients);
      const { phone } = await join(port, clients, code, 'Jonas');

      phone.send({ type: 'updateNickname', nickname: '  Jonas   K. ' });
      const renamed = (await tv.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players[0]?.nickname === 'Jonas K.',
      )) as unknown as RoomMessage;
      expect(renamed.players[0].nickname).toBe('Jonas K.');

      phone.send({ type: 'leave' });
      const emptied = (await tv.waitMatching(
        (message) => message.type === 'room' && (message as unknown as RoomMessage).players.length === 0,
      )) as unknown as RoomMessage;
      expect(emptied.players).toEqual([]);
      expect(emptied.phase).toBe('lobby');
    });
  });

  it('keeps the same room code when the TV reconnects while the room is alive', async () => {
    await withServer(async (port, clients) => {
      const { tv, code } = await hostRoom(port, clients);
      await join(port, clients, code, 'Jonas');
      tv.close();

      const secondTv = await Client.connect(port);
      clients.push(secondTv);
      secondTv.send({ type: 'host' });
      const room = (await secondTv.waitMatching(
        (message) => message.type === 'room' && (message as unknown as RoomMessage).players.length === 1,
      )) as unknown as RoomMessage;
      expect(room.code).toBe(code);
      expect(room.players[0].nickname).toBe('Jonas');
    });
  });
});

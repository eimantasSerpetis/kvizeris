import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type {
  CategoryOption,
  ErrorMessage,
  JoinedMessage,
  LobbyOptions,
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
  hostConnected?: boolean;
  youAreCohost?: boolean;
  lobbyDefaults?: LobbyOptions;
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

  /** Drops the frames already received, so the next wait sees only fresh frames. */
  drain(): void {
    this.queue.length = 0;
  }
}

interface TestServer {
  port: number;
  close(): Promise<void>;
}

async function startServer(
  timings: { questionDurationMs?: number; revealDurationMs?: number; scoreboardDurationMs?: number } = {},
  questionsDir: string = path.join(projectRoot, 'tests', 'fixtures', 'questions'),
): Promise<TestServer> {
  const { server } = createKvizerisServer({
    webRoot: path.join(projectRoot, 'dist', 'web'),
    questionsDir,
    fallbackPort: 0,
    questionDurationMs: timings.questionDurationMs ?? 30_000,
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

/** B065: a one-question image pack in a throwaway directory, so `imageReady` has an effect. */
function writeImagePack(): { dir: string; remove(): void } {
  const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-cohost-image-'));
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
        prompt: 'Kuris kraštovaizdis matomas nuotraukoje?',
        answers: ['Kuršių nerija'],
        choices: [
          'Kuršių nerija',
          'Žemaitijos nacionalinis parkas',
          'Aukštaitijos nacionalinis parkas',
          'Dzūkijos nacionalinis parkas',
        ],
        media: {
          image:
            'https://upload.wikimedia.org/wikipedia/commons/1/11/Curonian_Spit_%2854%29.jpg',
          alt: 'Kuršių nerijos smėlio kopos',
        },
        source: { text: 'Test fixture' },
      },
    ],
  };
  writeFileSync(path.join(dir, 'nuotraukos.json'), JSON.stringify(pack));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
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

function connectedPlayers(room: RoomMessage): PlayerView[] {
  return room.players.filter((player) => player.connected);
}

function tvRoomWithPlayers(tv: Client, count: number): Promise<RoomMessage> {
  return tv.waitMatching((message) => {
    if (message.type !== 'room') return false;
    return connectedPlayers(message as unknown as RoomMessage).length === count;
  }) as unknown as Promise<RoomMessage>;
}

function tvRoomWithCohost(tv: Client, playerId: string | null): Promise<RoomMessage> {
  return tv.waitMatching((message) => {
    if (message.type !== 'room') return false;
    const room = message as unknown as RoomMessage;
    const cohosts = room.players.filter((player) => player.cohost).map((player) => player.playerId);
    if (playerId === null) return cohosts.length === 0;
    return cohosts.length === 1 && cohosts[0] === playerId;
  }) as unknown as Promise<RoomMessage>;
}

function tvRoomWhere(
  tv: Client,
  match: (room: RoomMessage) => boolean,
  timeoutMs = 3000,
): Promise<RoomMessage> {
  return tv.waitMatching(
    (message) => message.type === 'room' && match(message as unknown as RoomMessage),
    timeoutMs,
  ) as unknown as Promise<RoomMessage>;
}

function phoneRoomWhere(phone: Client, match: (room: RoomMessage) => boolean): Promise<RoomMessage> {
  return phone.waitMatching(
    (message) => message.type === 'room' && match(message as unknown as RoomMessage),
  ) as unknown as Promise<RoomMessage>;
}

describe('co-host promotion (S18)', () => {
  it('promotes a player: the TV frame flags the row and the co-host phone gets the lobby options', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      const bronius = await joinPhone(server.port, clients, code, 'Bronius');
      await tvRoomWithPlayers(tv, 2);
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      const promoted = await tvRoomWithCohost(tv, aiste.joined.playerId);
      const cohostRow = promoted.players.find((player) => player.playerId === aiste.joined.playerId);
      const otherRow = promoted.players.find((player) => player.playerId === bronius.joined.playerId);
      expect(cohostRow?.cohost).toBe(true);
      expect(otherRow?.cohost).toBe(false);

      const cohostFrame = await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);
      expect(cohostFrame.youAreCohost).toBe(true);
      expect(cohostFrame.categories).toEqual([
        { slug: 'geografija', label: 'Geografija' },
        { slug: 'istorija', label: 'Istorija' },
      ]);
      expect(cohostFrame.lobbyDefaults).toEqual({
        mode: 'classic',
        durationMs: 20_000,
        difficulty: 'mixed',
        questionCount: 10,
      });

      // A phone that is not co-host keeps the plain room frame: no options, no flag.
      const plainFrame = await phoneRoomWhere(bronius.phone, (room) => room.youAreCohost === false);
      expect(plainFrame).not.toHaveProperty('categories');
      expect(plainFrame).not.toHaveProperty('lobbyDefaults');
      for (const frame of bronius.phone.received) {
        if (frame.type !== 'room') continue;
        expect((frame as unknown as RoomMessage).youAreCohost).toBe(false);
        expect(frame).not.toHaveProperty('categories');
        expect(frame).not.toHaveProperty('lobbyDefaults');
      }
      // Frames a phone got before the promotion never carried the options either.
      for (const frame of aiste.phone.received) {
        if (frame.type !== 'room') continue;
        const room = frame as unknown as RoomMessage;
        if (room.youAreCohost === true) continue;
        expect(frame).not.toHaveProperty('categories');
        expect(frame).not.toHaveProperty('lobbyDefaults');
      }

      // `null` clears the co-host again.
      tv.send({ type: 'setCohost', playerId: null });
      const cleared = await tvRoomWithCohost(tv, null);
      expect(cleared.players.every((player) => !player.cohost)).toBe(true);
      const clearedPhone = await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === false);
      expect(clearedPhone).not.toHaveProperty('categories');
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('promoting a second player replaces the first', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      const bronius = await joinPhone(server.port, clients, code, 'Bronius');
      await tvRoomWithPlayers(tv, 2);

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();

      tv.send({ type: 'setCohost', playerId: bronius.joined.playerId });
      const replaced = await tvRoomWithCohost(tv, bronius.joined.playerId);
      const aisteRow = replaced.players.find((player) => player.playerId === aiste.joined.playerId);
      const broniusRow = replaced.players.find(
        (player) => player.playerId === bronius.joined.playerId,
      );
      expect(aisteRow?.cohost).toBe(false);
      expect(broniusRow?.cohost).toBe(true);

      const demoted = await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === false);
      expect(demoted).not.toHaveProperty('categories');
      const promoted = await phoneRoomWhere(bronius.phone, (room) => room.youAreCohost === true);
      expect(promoted.categories).toHaveLength(2);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('clears the co-host flag when the co-host leaves the room', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      const bronius = await joinPhone(server.port, clients, code, 'Bronius');
      await tvRoomWithPlayers(tv, 2);

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      tv.drain();

      aiste.phone.send({ type: 'leave' });
      const afterLeave = await tvRoomWithCohost(tv, null);
      expect(afterLeave.players.map((player) => player.playerId)).toEqual([
        bronius.joined.playerId,
      ]);
      expect(afterLeave.players.every((player) => !player.cohost)).toBe(true);

      // With the co-host gone, Bronius is a plain phone again and cannot start the game.
      bronius.phone.send({ type: 'startGame' });
      await expect(tv.next('question', 150)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('ignores setCohost from any socket that is not a host of the room', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      const bronius = await joinPhone(server.port, clients, code, 'Bronius');
      await tvRoomWithPlayers(tv, 2);
      tv.drain();

      // A plain phone cannot promote itself.
      aiste.phone.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await expect(
        tvRoomWhere(tv, (room) => room.players.some((player) => player.cohost), 150),
      ).rejects.toThrow();

      // The host promotes Aistė; as co-host she is still not a host socket.
      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);
      tv.drain();
      aiste.phone.send({ type: 'setCohost', playerId: bronius.joined.playerId });
      // A roster broadcast triggered afterwards shows the co-host frame, not Bronius.
      bronius.phone.send({ type: 'updateNickname', nickname: 'Bronius K.' });
      const afterAttempt = await tvRoomWhere(tv, (room) =>
        room.players.some((player) => player.nickname === 'Bronius K.'),
      );
      expect(afterAttempt.players.find((p) => p.playerId === aiste.joined.playerId)?.cohost).toBe(
        true,
      );
      expect(
        afterAttempt.players.find((p) => p.playerId === bronius.joined.playerId)?.cohost,
      ).toBe(false);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('keeps the co-host flag across a reconnect with the saved token', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      await tvRoomWithPlayers(tv, 1);
      tv.drain();
      aiste.phone.drain();

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);

      aiste.phone.close();
      tv.drain();
      const disconnected = await tvRoomWhere(tv, (room) =>
        room.players.some(
          (player) => player.playerId === aiste.joined.playerId && !player.connected,
        ),
      );
      // The flag stays on the player slot while the phone is away.
      expect(
        disconnected.players.find((p) => p.playerId === aiste.joined.playerId)?.cohost,
      ).toBe(true);
      tv.drain();

      const again = await joinPhone(server.port, clients, code, 'Aistė', aiste.joined.token);
      expect(again.joined.playerId).toBe(aiste.joined.playerId);
      const reconnected = await phoneRoomWhere(again.phone, (room) => room.youAreCohost === true);
      expect(reconnected.categories).toHaveLength(2);
      expect(reconnected.lobbyDefaults?.mode).toBe('classic');
      const tvAfter = await tvRoomWhere(tv, (room) =>
        room.players.some(
          (player) => player.playerId === aiste.joined.playerId && player.connected,
        ),
      );
      expect(tvAfter.players.find((p) => p.playerId === aiste.joined.playerId)?.cohost).toBe(true);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

describe('co-host permissions (S18)', () => {
  it('lets the co-host socket start a game with its options and ignores a plain phone', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      const bronius = await joinPhone(server.port, clients, code, 'Bronius');
      await tvRoomWithPlayers(tv, 2);

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();

      // A phone that is not co-host cannot start the game.
      bronius.phone.send({ type: 'startGame' });
      await expect(tv.next('question', 150)).rejects.toThrow();
      // An invalid option from the co-host is still dropped, like from the TV.
      aiste.phone.send({ type: 'startGame', durationMs: 12_345 });
      await expect(tv.next('question', 150)).rejects.toThrow();

      // The co-host's own options drive the same startGame payload as the TV's.
      aiste.phone.send({
        type: 'startGame',
        mode: 'classic',
        durationMs: 10_000,
        difficulty: 'easy',
        questionCount: 5,
        categories: ['geografija'],
      });
      const tvQuestion = (await tv.next('question')) as QuestionMessage;
      const phoneQuestion = (await aiste.phone.next('question')) as QuestionMessage;
      expect(phoneQuestion.index).toBe(tvQuestion.index);
      // Only the two easy geografija questions remain in the filtered pool.
      expect(tvQuestion.total).toBe(2);
      expect(tvQuestion.endsAt! - Date.now()).toBeLessThanOrEqual(10_000);
      expect(['Kuri yra Lietuvos sostinė?', 'Kuri upė teka pro Kauną?']).toContain(
        tvQuestion.prompt,
      );

      // During a running round setCohost is ignored: the host cannot swap the co-host.
      tv.send({ type: 'setCohost', playerId: bronius.joined.playerId });
      bronius.phone.send({ type: 'updateNickname', nickname: 'Bronius K.' });
      const duringRound = await tvRoomWhere(tv, (room) =>
        room.players.some((player) => player.nickname === 'Bronius K.'),
      );
      expect(duringRound.phase).toBe('question');
      expect(
        duringRound.players.find((p) => p.playerId === aiste.joined.playerId)?.cohost,
      ).toBe(true);
      expect(
        duringRound.players.find((p) => p.playerId === bronius.joined.playerId)?.cohost,
      ).toBe(false);
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);

  it('lets the co-host socket send playAgain, while a plain phone is ignored', async () => {
    const server = await startServer({
      questionDurationMs: 60,
      revealDurationMs: 40,
      scoreboardDurationMs: 40,
    });
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      const bronius = await joinPhone(server.port, clients, code, 'Bronius');
      await tvRoomWithPlayers(tv, 2);

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);

      aiste.phone.send({ type: 'startGame' });
      await tv.next('question');
      const finished = await tvRoomWhere(tv, (room) => room.phase === 'finished');
      expect(finished.phase).toBe('finished');
      tv.drain();
      aiste.phone.drain();
      bronius.phone.drain();

      // setCohost still works in `finished`.
      tv.send({ type: 'setCohost', playerId: null });
      await tvRoomWhere(
        tv,
        (room) => room.phase === 'finished' && room.players.every((player) => !player.cohost),
      );
      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWhere(
        tv,
        (room) =>
          room.phase === 'finished' &&
          room.players.find((player) => player.playerId === aiste.joined.playerId)?.cohost ===
            true,
      );

      // A plain phone cannot restart the room.
      bronius.phone.send({ type: 'playAgain' });
      await expect(
        tvRoomWhere(tv, (room) => room.phase === 'lobby' && room.players.length === 2, 150),
      ).rejects.toThrow();

      // The co-host can, and the flag stays on the player slot in the next lobby.
      aiste.phone.send({ type: 'playAgain' });
      const lobby = await tvRoomWhere(
        tv,
        (room) => room.phase === 'lobby' && room.players.length === 2,
      );
      expect(lobby.phase).toBe('lobby');
      expect(lobby.players.find((p) => p.playerId === aiste.joined.playerId)?.cohost).toBe(true);
      const cohostLobby = await phoneRoomWhere(
        aiste.phone,
        (room) => room.phase === 'lobby' && room.youAreCohost === true,
      );
      expect(cohostLobby.categories).toHaveLength(2);
      const plainLobby = await phoneRoomWhere(
        bronius.phone,
        (room) => room.phase === 'lobby' && room.youAreCohost === false,
      );
      expect(plainLobby).not.toHaveProperty('categories');
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 20_000);

  it('answers the co-host with no_questions when its category filter is empty', async () => {
    const server = await startServer();
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      await tvRoomWithPlayers(tv, 1);

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);
      tv.drain();

      aiste.phone.send({ type: 'startGame', categories: ['nezinoma'] });
      const error = (await aiste.phone.next('error')) as ErrorMessage;
      expect(error.code).toBe('no_questions');
      await expect(tv.next('question', 150)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
    }
  }, 15_000);
});

describe('co-host stays out of the other host-only paths (B065)', () => {
  it('ignores a co-host phone\'s imageReady and host frames', async () => {
    const fixture = writeImagePack();
    const server = await startServer({}, fixture.dir);
    const clients: Client[] = [];
    try {
      const { tv, code } = await hostRoom(server.port, clients);
      const aiste = await joinPhone(server.port, clients, code, 'Aistė');
      await tvRoomWithPlayers(tv, 1);

      tv.send({ type: 'setCohost', playerId: aiste.joined.playerId });
      await tvRoomWithCohost(tv, aiste.joined.playerId);
      await phoneRoomWhere(aiste.phone, (room) => room.youAreCohost === true);
      tv.drain();
      aiste.phone.drain();

      // The co-host starts the image question; its timer is still the TV's to start.
      aiste.phone.send({ type: 'startGame' });
      const tvQuestion = (await tv.next('question')) as QuestionMessage;
      expect(tvQuestion.endsAt).toBeNull();
      await tv.next('progress');
      await aiste.phone.next('question');
      tv.drain();
      aiste.phone.drain();

      // `imageReady` is host-only: the co-host's frame starts neither timer.
      aiste.phone.send({ type: 'imageReady', index: 0 });
      await expect(tv.next('questionReady', 150)).rejects.toThrow();
      await expect(aiste.phone.next('questionReady', 150)).rejects.toThrow();

      // `host` is host-only too: the phone stays a phone and is never sent a TV frame.
      aiste.phone.send({ type: 'host' });
      await expect(aiste.phone.next('room', 150)).rejects.toThrow();
    } finally {
      for (const client of clients) client.close();
      await server.close();
      fixture.remove();
    }
  }, 15_000);
});

describe('co-host view wiring (S18)', () => {
  const tvSource = readFileSync(path.join(projectRoot, 'src', 'web', 'tv', 'tv.ts'), 'utf8');
  const phoneSource = readFileSync(path.join(projectRoot, 'src', 'web', 'phone', 'phone.ts'), 'utf8');

  it('sends setCohost from the TV player row and marks the co-host in Lithuanian', () => {
    expect(tvSource).toContain("socket?.send({ type: 'setCohost', playerId: player.cohost ? null : player.playerId });");
    expect(tvSource).toContain("tag.textContent = 'Vedantysis';");
    expect(tvSource).toContain("cohostButton.textContent = player.cohost ? 'Nuimti' : 'Vedantysis';");
  });

  it('shows the co-host lobby controls only while the co-host is in the lobby (B066)', () => {
    expect(phoneSource).toContain("const showCohostControls = youAreCohost && phase === 'lobby';");
    expect(phoneSource).toContain('cohostPanel.hidden = !showCohostControls;');
  });

  it('keeps the no_questions branch on the co-host phone only (B067)', () => {
    expect(phoneSource).toContain("if (message.code === 'no_questions' && youAreCohost) {");
  });

  it('renders the lobby controls from the server selection on the TV and co-host phone (S31)', () => {
    // D049/S31 supersede the B069 local reset: both views send `setLobbyOptions` and
    // paint every control (including duration and category ticks) from `lobbyOptions`.
    expect(tvSource).toContain("case 'lobbyOptions':");
    expect(tvSource).toContain(
      "type: 'setLobbyOptions', ...next, categories: [...next.categories]",
    );
    expect(tvSource).not.toContain("setSelectedMode('classic');");
    expect(phoneSource).toContain("case 'lobbyOptions':");
    expect(phoneSource).toContain(
      "type: 'setLobbyOptions', ...next, categories: [...next.categories]",
    );
    expect(phoneSource).toContain('entry.box.checked = selection.categories.includes(entry.slug);');
    expect(phoneSource).not.toContain('applyCohostDefaults');
  });

  it('drives startGame and playAgain from the co-host phone with the TV lobby strings', () => {
    expect(phoneSource).toContain("type: 'startGame',");
    expect(phoneSource).toContain('categories: selectedCohostCategories(),');
    expect(phoneSource).toContain("socket?.send({ type: 'playAgain' });");
    expect(phoneSource).toContain("cohostNote.textContent = 'Tu esi vedantysis';");
    expect(phoneSource).toContain("finishedCohostNote.textContent = 'Tu esi vedantysis';");
    expect(phoneSource).toContain("playAgainButton.textContent = 'Žaisti dar kartą';");
    expect(phoneSource).toContain("cohostStartButton.textContent = 'Pradėti žaidimą';");
    for (const label of [
      'Žaidimo režimas',
      'Trukmė',
      'Sudėtingumas',
      'Klausimų skaičius',
      'Kategorijos',
      'Klasika',
      'Fibbage',
      'Visa',
      'Lengva',
      'Vidutinė',
      'Sunki',
    ]) {
      expect(phoneSource).toContain(`'${label}'`);
    }
  });
});

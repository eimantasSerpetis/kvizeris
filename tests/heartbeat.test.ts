import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import type { JoinedMessage, PlayerView, ServerMessage } from '../src/shared/protocol.js';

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

class Collector {
  private readonly queue: ServerMessage[] = [];
  private readonly waiters: Waiter[] = [];

  constructor(socket: WebSocket) {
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

  waitMatching(match: (message: ServerMessage) => boolean, timeoutMs = 2000): Promise<ServerMessage> {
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
}

function onceOpen(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
}

describe('websocket heartbeat (S10, B016)', () => {
  it('drops a socket that never pongs and keeps one that pongs', async () => {
    const { server } = createKvizerisServer({
      webRoot: path.join(projectRoot, 'dist', 'web'),
      questionsDir: path.join(projectRoot, 'tests', 'fixtures', 'questions'),
      fallbackPort: 0,
      // Short test pair: the heartbeat pings every 100 ms and drops after 50 ms without pong.
      heartbeatIntervalMs: 100,
      heartbeatTimeoutMs: 50,
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const url = `ws://127.0.0.1:${port}/ws`;

    const started = Date.now();
    const tv = new WebSocket(url);
    // `autoPong: false` is the raw client that never answers a ping.
    const silent = new WebSocket(url, { autoPong: false });
    const alive = new WebSocket(url);
    const sockets = [tv, silent, alive];
    let pingsSeenBySilent = 0;
    silent.on('ping', () => {
      pingsSeenBySilent += 1;
    });
    // Attach the close listener before the round trip so a fast drop is never missed.
    const silentClosed = new Promise<number>((resolve) => {
      silent.once('close', (code) => resolve(code));
    });
    try {
      await Promise.all([onceOpen(tv), onceOpen(silent), onceOpen(alive)]);
      const tvFrames = new Collector(tv);
      const silentFrames = new Collector(silent);
      const aliveFrames = new Collector(alive);

      tv.send(JSON.stringify({ type: 'host' }));
      const room = (await tvFrames.waitMatching(
        (message) => message.type === 'room',
      )) as unknown as RoomMessage;
      silent.send(JSON.stringify({ type: 'join', code: room.code, nickname: 'Tyli' }));
      alive.send(JSON.stringify({ type: 'join', code: room.code, nickname: 'Gyva' }));
      const silentJoined = (await silentFrames.waitMatching(
        (message) => message.type === 'joined',
      )) as JoinedMessage;
      const aliveJoined = (await aliveFrames.waitMatching(
        (message) => message.type === 'joined',
      )) as JoinedMessage;
      await tvFrames.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.filter((player) => player.connected)
            .length === 2,
      );

      // The silent socket is pinged, never pongs and is terminated by the server.
      const closeCode = await silentClosed;
      const elapsedMs = Date.now() - started;
      expect(closeCode).toBe(1006);
      expect(pingsSeenBySilent).toBeGreaterThanOrEqual(1);
      expect(elapsedMs).toBeLessThan(2000);

      // The TV learns that the silent player dropped; the ponging phone stays connected.
      const afterDrop = (await tvFrames.waitMatching(
        (message) =>
          message.type === 'room' &&
          (message as unknown as RoomMessage).players.some(
            (player) => player.playerId === silentJoined.playerId && !player.connected,
          ),
      )) as unknown as RoomMessage;
      const alivePlayer = afterDrop.players.find(
        (player) => player.playerId === aliveJoined.playerId,
      );
      expect(alivePlayer?.connected).toBe(true);

      // Give the surviving socket a few more ping cycles: it keeps ponging, so it stays open.
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(alive.readyState).toBe(WebSocket.OPEN);
    } finally {
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN) socket.terminate();
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 5000);
});

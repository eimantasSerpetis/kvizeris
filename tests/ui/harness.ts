import { fileURLToPath } from 'node:url';
import { test as base, expect, type Page } from '@playwright/test';
import { WebSocket, type RawData } from 'ws';
import type { GameClock } from '../../src/server/game.js';

type ServerModule = typeof import('../../src/server/app.js');

let serverModule: Promise<ServerModule> | null = null;

/**
 * S25: loads the BUILT server (`dist/server/app.js`, emitted by `npm run build` which
 * `pretest:ui` runs) instead of relying on the test runner's TypeScript transform for
 * the NodeNext server sources. Types still come from `src/server/app.ts`.
 */
export function loadServerModule(): Promise<ServerModule> {
  if (serverModule === null) {
    const url = new URL('../../dist/server/app.js', import.meta.url).href;
    serverModule = import(url) as Promise<ServerModule>;
  }
  return serverModule;
}

/** Deterministic clock: `advance` moves time and fires due timers in order. */
export class FakeClock implements GameClock {
  private time: number;
  private nextId = 1;
  private readonly timers = new Map<number, { at: number; callback: () => void }>();

  constructor(startTime = Date.now()) {
    // Start at wall-clock time so the TV's display-only countdown (`endsAt - Date.now()`)
    // reads a real remainder; the server's deadlines still move only when a test advances.
    this.time = startTime;
  }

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

/** Same LCG as tests/game.test.ts, so the S16 shuffle is deterministic in the browser. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export interface JoinedPlayer {
  nickname: string;
  playerId: string;
  ws: WebSocket;
  send(frame: Record<string, unknown>): void;
  close(): void;
}

export interface Fixture {
  clock: FakeClock;
  url: string;
  port: number;
  joinPlayers(code: string, nicknames: readonly string[]): Promise<JoinedPlayer[]>;
}

export interface FixtureServer extends Fixture {
  close(): Promise<void>;
}

/** Round durations the UI tests advance by hand (20 s question/lie/vote). */
export const QUESTION_MS = 20_000;
export const REVEAL_MS = 5_000;
export const FIB_REVEAL_MS = 8_000;
export const SCOREBOARD_MS = 6_000;

export interface FixtureServerOptions {
  /** Defaults to the S25 pack; the S26 audit uses the long-text pack. */
  questionsDir?: string;
  /**
   * S33/D051: the UI suite must never spawn a process or exit the runner, so the server's
   * restart seam is a no-op unless a test supplies its own recorder.
   */
  restart?: () => void | Promise<void>;
}

/** S26: a pack with a 39-character category name, a long classic prompt and a long fibbage prompt. */
export const LONG_QUESTIONS_DIR = fileURLToPath(new URL('../fixtures/long', import.meta.url));

/** S19: a pack with one long-prompt image question for the phone prompt/hint guard. */
export const PHONE_IMAGE_QUESTIONS_DIR = fileURLToPath(
  new URL('../fixtures/phone-image', import.meta.url),
);

export async function startFixtureServer(options: FixtureServerOptions = {}): Promise<FixtureServer> {
  const { createKvizerisServer } = await loadServerModule();
  const clock = new FakeClock();
  const { server } = createKvizerisServer({
    webRoot: fileURLToPath(new URL('../../dist/web', import.meta.url)),
    questionsDir: options.questionsDir ?? fileURLToPath(new URL('../fixtures/questions', import.meta.url)),
    fallbackPort: 0,
    clock,
    random: seededRandom(12345),
    questionDurationMs: QUESTION_MS,
    revealDurationMs: REVEAL_MS,
    fibRevealDurationMs: FIB_REVEAL_MS,
    scoreboardDurationMs: SCOREBOARD_MS,
    heartbeatIntervalMs: 60_000,
    heartbeatTimeoutMs: 60_000,
    restart: options.restart ?? (() => {}),
  });
  // Track raw TCP connections so teardown can close upgraded WebSocket sockets too;
  // `server.close()` alone waits on them until the browser page fixture closes.
  const connections = new Set<import('node:net').Socket>();
  server.on('connection', (socket) => {
    connections.add(socket);
    socket.on('close', () => connections.delete(socket));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const sockets: JoinedPlayer[] = [];

  async function joinPlayers(code: string, nicknames: readonly string[]): Promise<JoinedPlayer[]> {
    const players: JoinedPlayer[] = [];
    for (const nickname of nicknames) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });
      const playerId = await new Promise<string>((resolve, reject) => {
        const onMessage = (data: RawData): void => {
          const message = JSON.parse(String(data)) as {
            type?: string;
            code?: string;
            playerId?: string;
          };
          if (message.type === 'joined' && typeof message.playerId === 'string') {
            ws.off('message', onMessage);
            resolve(message.playerId);
          } else if (message.type === 'error') {
            ws.off('message', onMessage);
            reject(new Error(`join failed for "${nickname}": ${message.code ?? 'unknown'}`));
          }
        };
        ws.on('message', onMessage);
        ws.send(JSON.stringify({ type: 'join', code, nickname }));
      });
      const player: JoinedPlayer = {
        nickname,
        playerId,
        ws,
        send: (frame) => ws.send(JSON.stringify(frame)),
        close: () => ws.close(),
      };
      sockets.push(player);
      players.push(player);
    }
    return players;
  }

  return {
    clock,
    port,
    url: `http://127.0.0.1:${port}`,
    joinPlayers,
    close: async () => {
      for (const player of sockets) {
        try {
          player.ws.terminate();
        } catch {
          // Already closed.
        }
      }
      for (const socket of connections) socket.destroy();
      connections.clear();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** Opens the TV view and returns the room code once the server's room frame lands. */
export async function openTv(page: Page, baseUrl: string): Promise<string> {
  await page.goto(`${baseUrl}/`);
  await waitForScreen(page, 'lobby');
  await page.waitForFunction(() => {
    const text = document.querySelector('.room-code')?.textContent?.trim() ?? '';
    return text.length === 4 && text !== '----';
  });
  return (await page.locator('.room-code').textContent())?.trim() ?? '';
}

export async function waitForScreen(page: Page, screen: string): Promise<void> {
  await page.waitForSelector(`[data-screen="${screen}"]:not([hidden])`);
}

/** 15 realistic Lithuanian nicknames, each within the 20-character server limit. */
export const ROOM_NICKNAMES: readonly string[] = [
  'Jonas Jonaitis',
  'Gabija Kazlauskaitė',
  'Dominykas Petrauskas',
  'Aleksandra Stankutė',
  'Mindaugas Žilinskas',
  'Žygimantas Vaitkus',
  'Bartolomeušas Ilgas',
  'Kotryna Jankauskaitė',
  'Tomas Rimkus',
  'Austėja Butkutė',
  'Rokas Morkūnas',
  'Emilija Navickaitė',
  'Lukas Žemaitis',
  'Agnietė Paulauskė',
  'Vytautas Kazlauskas',
];

function toFixture(server: FixtureServer): Fixture {
  return {
    clock: server.clock,
    url: server.url,
    port: server.port,
    joinPlayers: server.joinPlayers,
  };
}

export const test = base.extend<{ fixture: Fixture; longFixture: Fixture; imageFixture: Fixture }>({
  // eslint-disable-next-line no-empty-pattern
  fixture: async ({}, use) => {
    const server = await startFixtureServer();
    try {
      await use(toFixture(server));
    } finally {
      await server.close();
    }
  },
  // eslint-disable-next-line no-empty-pattern
  longFixture: async ({}, use) => {
    const server = await startFixtureServer({ questionsDir: LONG_QUESTIONS_DIR });
    try {
      await use(toFixture(server));
    } finally {
      await server.close();
    }
  },
  // eslint-disable-next-line no-empty-pattern
  imageFixture: async ({}, use) => {
    const server = await startFixtureServer({ questionsDir: PHONE_IMAGE_QUESTIONS_DIR });
    try {
      await use(toFixture(server));
    } finally {
      await server.close();
    }
  },
});

export { expect };

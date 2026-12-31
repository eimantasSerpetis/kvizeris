import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import http, { type ServerResponse } from 'node:http';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import type { GameClock } from './game.js';
import { pickBestLanAddress } from './lan.js';
import { loadQuestions } from './questions.js';
import { RoomRegistry } from './rooms.js';
import { handleSocket } from './socketHub.js';

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

// The phone view is served for /j/<CODE>, the TV view for /.
const PHONE_PATH = /^\/j\/[^/]+\/?$/;

// S10 heartbeat: a locked phone that stops answering pings is dropped from the room.
const HEARTBEAT_INTERVAL_MS = 10_000;
const HEARTBEAT_TIMEOUT_MS = 5_000;

export interface KvizerisServerOptions {
  webRoot: string;
  questionsDir: string;
  fallbackPort: number;
  /** Test hooks for the round timings; defaults 20000, 5000, 8000 and 6000 ms. */
  questionDurationMs?: number;
  revealDurationMs?: number;
  fibRevealDurationMs?: number;
  scoreboardDurationMs?: number;
  /** Test hook for the image question fallback (B037); defaults to 12000 ms. */
  imageReadyTimeoutMs?: number;
  /** Test hooks for the ws heartbeat (B016); defaults to 10000 ms interval and 5000 ms timeout. */
  heartbeatIntervalMs?: number;
  heartbeatTimeoutMs?: number;
  /** Test hook: the clock the games run on (B010); defaults to the real clock. */
  clock?: GameClock;
  /** Test hook: the random source the games shuffle with (S16, S25); defaults to Math.random. */
  random?: () => number;
  /**
   * S33/D051: the restart action triggered by the TV's `restartServer`. Defaults to a hard
   * restart (`restartProcess`). Tests inject a seam so they never spawn or exit.
   */
  restart?: () => void | Promise<void>;
}

export interface RestartProcessDeps {
  /** Defaults to `child_process.spawn`. */
  spawn?: typeof spawn;
  /** Defaults to `process.exit`. */
  exit?: (code: number) => void;
  execPath?: string;
  argv?: readonly string[];
  env?: NodeJS.ProcessEnv;
}

/**
 * S33/D051: hard server restart. Spawns a detached copy of this process with the same
 * Node binary, script arguments, environment and inherited stdio, so the replacement
 * reads `PORT` again and binds the same port once this process exits. A failed spawn
 * (a synchronous throw or an async `error` event) logs the error and keeps the current
 * process running. Resolves true when the replacement spawned and `exit` was called.
 */
export function restartProcess(deps: RestartProcessDeps = {}): Promise<boolean> {
  const spawnFn = deps.spawn ?? spawn;
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const execPath = deps.execPath ?? process.execPath;
  const argv = deps.argv ?? process.argv.slice(1);
  const env = deps.env ?? process.env;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      console.error(
        'Kvizeris: failed to respawn the server; keeping the current process running.',
        error,
      );
      resolve(false);
    };

    let child: ReturnType<typeof spawn>;
    try {
      child = spawnFn(execPath, [...argv], { detached: true, stdio: 'inherit', env });
    } catch (error) {
      fail(error);
      return;
    }
    child.once('error', fail);
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      // The replacement is alive: let it outlive this process and take over the port.
      child.unref();
      exit(0);
      resolve(true);
    });
  });
}

export interface KvizerisServer {
  server: http.Server;
  registry: RoomRegistry;
}

function sendBody(res: ServerResponse, status: number, body: string | Buffer, contentType: string): void {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  res.end(body);
}

function resolveStaticPath(webRoot: string, pathname: string): string | null {
  if (pathname.includes('\0')) return null;
  const resolved = path.resolve(webRoot, `.${pathname}`);
  if (resolved !== webRoot && !resolved.startsWith(webRoot + path.sep)) return null;
  return resolved;
}

export function createKvizerisServer(options: KvizerisServerOptions): KvizerisServer {
  const { webRoot } = options;
  const shellPath = path.join(webRoot, 'index.html');
  const { questionCount, classicQuestions, fibbageQuestions } = loadQuestions(options.questionsDir);
  const registry = new RoomRegistry({
    questions: classicQuestions,
    fibbageQuestions,
    questionDurationMs: options.questionDurationMs,
    revealDurationMs: options.revealDurationMs,
    fibRevealDurationMs: options.fibRevealDurationMs,
    scoreboardDurationMs: options.scoreboardDurationMs,
    imageReadyTimeoutMs: options.imageReadyTimeoutMs,
    clock: options.clock,
    random: options.random,
  });
  // S33/D051: the hard restart the TV lobby can request; a test injects its own seam.
  const restart = options.restart ?? ((): void => {
    void restartProcess();
  });
  // Resolved once: the interface of the default route, then RFC 1918, never link-local.
  const lanAddress = pickBestLanAddress();

  const server = http.createServer((request, response) => {
    const method = request.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      sendBody(response, 405, 'Metodas neleidžiamas', 'text/plain; charset=utf-8');
      return;
    }

    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    } catch {
      sendBody(response, 400, 'Bloga užklausa', 'text/plain; charset=utf-8');
      return;
    }

    if (pathname === '/' || pathname === '/index.html' || PHONE_PATH.test(pathname)) {
      try {
        sendBody(response, 200, readFileSync(shellPath, 'utf8'), 'text/html; charset=utf-8');
      } catch {
        sendBody(response, 500, 'Nerastas puslapis', 'text/plain; charset=utf-8');
      }
      return;
    }

    if (pathname === '/api/info') {
      void (async () => {
        const address = server.address();
        const port = typeof address === 'object' && address !== null ? address.port : options.fallbackPort;
        const ip = await lanAddress;
        const lanUrl = ip === null ? `http://localhost:${port}/` : `http://${ip}:${port}/`;
        sendBody(
          response,
          200,
          JSON.stringify({ roomCode: registry.activeRoomCode(), lanUrl, questionCount }),
          'application/json; charset=utf-8',
        );
      })();
      return;
    }

    const filePath = resolveStaticPath(webRoot, pathname);
    if (filePath === null) {
      sendBody(response, 404, 'Nerasta', 'text/plain; charset=utf-8');
      return;
    }

    let contents: Buffer;
    try {
      contents = readFileSync(filePath);
    } catch {
      sendBody(response, 404, 'Nerasta', 'text/plain; charset=utf-8');
      return;
    }

    const contentType = contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    sendBody(response, 200, contents, contentType);
  });

  // The lobby socket: one server, one port, path /ws (S03).
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? HEARTBEAT_INTERVAL_MS;
  const heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? HEARTBEAT_TIMEOUT_MS;
  wss.on('connection', (socket) => {
    handleSocket(socket, registry, { restartServer: restart });
    startHeartbeat(socket, heartbeatIntervalMs, heartbeatTimeoutMs);
  });
  server.on('upgrade', (request, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      pathname = '';
    }
    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }
    try {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      // A bad handshake must never take the server down mid-party.
      socket.destroy();
    }
  });

  return { server, registry };
}

/**
 * S10 heartbeat: ping every open socket each interval and terminate a socket that has
 * not ponged within the timeout, so a phone that went to sleep does not look connected.
 * The defaults are 10 s and 5 s; B016 lets a test shorten both. Both timers are cleared
 * on close and unref'd so open sockets never hold a test process alive.
 */
function startHeartbeat(socket: WebSocket, intervalMs: number, timeoutMs: number): void {
  let pongTimer: NodeJS.Timeout | null = null;

  function clearPongTimer(): void {
    if (pongTimer !== null) clearTimeout(pongTimer);
    pongTimer = null;
  }

  const interval = setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN) return;
    clearPongTimer();
    pongTimer = setTimeout(() => {
      pongTimer = null;
      if (socket.readyState === WebSocket.CLOSED) return;
      socket.terminate();
    }, timeoutMs);
    pongTimer.unref();
    try {
      socket.ping();
    } catch {
      // The socket is going away; `close` cleans the timers up.
    }
  }, intervalMs);
  interval.unref();

  socket.on('pong', clearPongTimer);
  socket.on('close', () => {
    clearInterval(interval);
    clearPongTimer();
  });
}

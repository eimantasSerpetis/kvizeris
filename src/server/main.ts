import { readFileSync } from 'node:fs';
import http, { type ServerResponse } from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { renderStarterPage } from './html.js';
import { getLanUrls } from './lan.js';
import { projectRoot } from './paths.js';
import { renderQrSvg } from './qr.js';
import { loadQuestionCount } from './questions.js';
import { generateRoomCode } from './roomCode.js';

const DEFAULT_PORT = 3000;

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function readPort(value: string | undefined): number {
  if (value === undefined || value === '') return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: ${value}`);
  }
  return port;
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

const port = readPort(process.env.PORT);
const root = projectRoot();
const webRoot = path.join(root, 'dist', 'web');
const template = readFileSync(path.join(webRoot, 'index.html'), 'utf8');
const questionCount = loadQuestionCount(path.join(root, 'data', 'questions'));
const roomCode = generateRoomCode();

const lanUrls = getLanUrls(port);
let lanUrl = lanUrls[0];
if (lanUrl === undefined) {
  lanUrl = `http://localhost:${port}/`;
}

const qrSvg = renderQrSvg(lanUrl);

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

  if (pathname === '/' || pathname === '/index.html') {
    const html = renderStarterPage(template, { roomCode, lanUrl, qrSvg, questionCount });
    sendBody(response, 200, html, 'text/html; charset=utf-8');
    return;
  }

  if (pathname === '/api/info') {
    sendBody(
      response,
      200,
      JSON.stringify({ roomCode, lanUrl, questionCount }),
      'application/json; charset=utf-8',
    );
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

// Stub upgrade handler for the next slices: close every WebSocket cleanly.
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    ws.close(1000);
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Kvizeris server listening on port ${port}`);
  if (lanUrls.length === 0) {
    console.warn('Warning: no non-internal IPv4 address found; using localhost for the join URL.');
    console.log(`Join URL: ${lanUrl}`);
  } else {
    for (const url of lanUrls) {
      console.log(`Join URL: ${url}`);
    }
  }
});

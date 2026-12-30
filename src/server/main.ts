import path from 'node:path';
import { createKvizerisServer } from './app.js';
import { getLanUrls } from './lan.js';
import { projectRoot } from './paths.js';

const DEFAULT_PORT = 3000;

function readPort(value: string | undefined): number {
  if (value === undefined || value === '') return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: ${value}`);
  }
  return port;
}

const port = readPort(process.env.PORT);
const root = projectRoot();
const { server } = createKvizerisServer({
  webRoot: path.join(root, 'dist', 'web'),
  questionsDir: path.join(root, 'data', 'questions'),
  fallbackPort: port,
});

const lanUrls = getLanUrls(port);

server.listen(port, '0.0.0.0', () => {
  console.log(`Kvizeris server listening on port ${port}`);
  if (lanUrls.length === 0) {
    console.warn('Warning: no non-internal IPv4 address found; using localhost for the join URL.');
    console.log(`Join URL: http://localhost:${port}/`);
  } else {
    for (const url of lanUrls) {
      console.log(`Join URL: ${url}`);
    }
  }
});

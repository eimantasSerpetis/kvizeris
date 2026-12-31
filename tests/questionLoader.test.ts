import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKvizerisServer } from '../src/server/app.js';
import { loadQuestions } from '../src/server/questions.js';
import type { QuestionMessage, ServerMessage } from '../src/shared/protocol.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

afterEach(() => {
  vi.restoreAllMocks();
});

interface InfoResponse {
  questionCount: number;
  roomCode: string | null;
  lanUrl: string;
}

function getInfo(port: number): Promise<InfoResponse> {
  return new Promise((resolve, reject) => {
    const request = http.get(
      { host: '127.0.0.1', port, path: '/api/info', agent: false, headers: { connection: 'close' } },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          body += chunk;
        });
        response.on('end', () => resolve(JSON.parse(body) as InfoResponse));
      },
    );
    request.on('error', reject);
  });
}

function nextMessage(
  socket: WebSocket,
  match: (message: ServerMessage) => boolean,
  timeoutMs = 2000,
): Promise<ServerMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('Timed out waiting for a matching message'));
    }, timeoutMs);
    const onMessage = (data: WebSocket.RawData): void => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      if (!match(message)) return;
      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(message);
    };
    socket.on('message', onMessage);
  });
}

/** A pack with two valid questions and one broken question per cross-field rule (B002). */
const MALFORMED_PACK = {
  schemaVersion: 1,
  pack: 'broken',
  categories: { geografija: 'Geografija', istorija: 'Istorija' },
  questions: [
    {
      id: 'geografija-001',
      category: 'geografija',
      difficulty: 'easy',
      type: 'multiple_choice',
      prompt: 'Kuri yra Lietuvos sostinė?',
      answers: ['Vilnius'],
      choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
    },
    {
      id: 'istorija-003',
      category: 'istorija',
      difficulty: 'medium',
      type: 'fibbage',
      prompt: 'Lietuvos valstybės diena minima ___ mėnesio 6 dieną.',
      answers: ['Liepos'],
    },
    // 1. category is not a key of the pack's categories map.
    {
      id: 'bad-category',
      category: 'nezinoma',
      type: 'multiple_choice',
      prompt: 'P1',
      answers: ['A'],
      choices: ['A', 'B'],
    },
    // 2. duplicate id inside the same pack.
    {
      id: 'geografija-001',
      category: 'geografija',
      type: 'multiple_choice',
      prompt: 'P2',
      answers: ['A'],
      choices: ['A', 'B'],
    },
    // 3. answers[0] is not one of the choices.
    {
      id: 'bad-answer',
      category: 'geografija',
      type: 'multiple_choice',
      prompt: 'P3',
      answers: ['Nope'],
      choices: ['A', 'B'],
    },
    // 4. fibbage prompt without the ___ blank.
    {
      id: 'bad-fib-blank',
      category: 'istorija',
      type: 'fibbage',
      prompt: 'Vilnius įsikūręs prie upės.',
      answers: ['Neries'],
    },
    // 5. fibbage question that carries choices.
    {
      id: 'bad-fib-choices',
      category: 'istorija',
      type: 'fibbage',
      prompt: 'Vilnius įsikūręs prie ___ upės.',
      answers: ['Neries'],
      choices: ['Neries', 'Nemunas'],
    },
    // 6. image question without media.image.
    {
      id: 'bad-image-media',
      category: 'geografija',
      type: 'image',
      prompt: 'P6',
      answers: ['A'],
      choices: ['A', 'B'],
      media: { alt: 'Kopos' },
      source: { text: 'Test' },
    },
    // 7. image question without a source.
    {
      id: 'bad-image-source',
      category: 'geografija',
      type: 'image',
      prompt: 'P7',
      answers: ['A'],
      choices: ['A', 'B'],
      media: { image: 'https://example.test/a.jpg', alt: 'Kopos' },
    },
    // 8. B043: no usable id, which the game parsers would drop without a warning.
    {
      category: 'geografija',
      type: 'multiple_choice',
      prompt: 'P8',
      answers: ['A'],
      choices: ['A', 'B'],
    },
  ],
};

describe('runtime pack loader (B002)', () => {
  it('boots with malformed questions, warns once per skipped question and serves the valid ones', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-loader-'));
    writeFileSync(path.join(dir, 'broken.json'), JSON.stringify(MALFORMED_PACK));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { server } = createKvizerisServer({
        webRoot: path.join(projectRoot, 'dist', 'web'),
        questionsDir: dir,
        fallbackPort: 0,
        questionDurationMs: 3000,
        revealDurationMs: 60,
        scoreboardDurationMs: 60,
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const port = (server.address() as AddressInfo).port;
      try {
        // One warning per skipped question, none for the two valid questions.
        expect(warn).toHaveBeenCalledTimes(8);
        for (const call of warn.mock.calls) {
          expect(String(call[0])).toContain('Skipping malformed question');
        }
        // B043: the question without an id is skipped with the indexed label.
        const warnings = warn.mock.calls.map((call) => String(call[0]));
        expect(warnings.some((line) => line.includes('in pack broken: question needs a non-empty id'))).toBe(
          true,
        );

        // The server boots and still reports the two valid questions.
        const info = await getInfo(port);
        expect(info.questionCount).toBe(2);

        // The valid classic question still plays with the malformed ones gone.
        const tvSocket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
        await new Promise<void>((resolve, reject) => {
          tvSocket.once('open', () => resolve());
          tvSocket.once('error', reject);
        });
        try {
          const roomPromise = nextMessage(tvSocket, (message) => message.type === 'room');
          tvSocket.send(JSON.stringify({ type: 'host' }));
          await roomPromise;
          const questionPromise = nextMessage(tvSocket, (message) => message.type === 'question');
          tvSocket.send(JSON.stringify({ type: 'startGame' }));
          const question = (await questionPromise) as QuestionMessage;
          expect(question.prompt).toBe('Kuri yra Lietuvos sostinė?');
          expect(question.total).toBe(1);
        } finally {
          tvSocket.close();
        }
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 10_000);
});

/** A pack with one valid question, used to prove one bad file does not hide the good ones. */
const VALID_PACK = {
  schemaVersion: 1,
  pack: 'good',
  categories: { geografija: 'Geografija' },
  questions: [
    {
      id: 'geografija-001',
      category: 'geografija',
      difficulty: 'easy',
      type: 'multiple_choice',
      prompt: 'Kuri yra Lietuvos sostinė?',
      answers: ['Vilnius'],
      choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
    },
  ],
};

describe('runtime pack loader with unusable pack files (B044)', () => {
  it('logs one pack-level warning for a bad categories map and skips a file that is not JSON', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-loader-'));
    // Two questions in a pack whose categories map is a string: one pack-level warning, not two.
    writeFileSync(
      path.join(dir, 'a-bad-categories.json'),
      JSON.stringify({
        schemaVersion: 1,
        pack: 'badcats',
        categories: 'geografija',
        questions: VALID_PACK.questions.map((question, index) => ({
          ...question,
          id: `badcats-${index}`,
        })),
      }),
    );
    writeFileSync(path.join(dir, 'b-broken.json'), '{ this is not json');
    writeFileSync(path.join(dir, 'c-good.json'), JSON.stringify(VALID_PACK));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const loaded = loadQuestions(dir);

      const warnings = warn.mock.calls.map((call) => String(call[0]));
      expect(warnings).toHaveLength(2);
      expect(warnings.some((line) => line.includes('Skipping pack badcats: missing categories map'))).toBe(
        true,
      );
      expect(warnings.some((line) => line.includes('Skipping pack b-broken.json'))).toBe(true);
      expect(warnings.some((line) => line.includes('Skipping malformed question'))).toBe(false);

      // The good pack still loads, so the server boots with the questions it can read.
      expect(loaded.questionCount).toBe(1);
      expect(loaded.classicQuestions.map((question) => question.id)).toEqual(['geografija-001']);
    } finally {
      warn.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
